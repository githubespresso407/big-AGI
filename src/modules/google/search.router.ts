import * as z from 'zod/v4';
import { TRPCError } from '@trpc/server';

import type { ExaWireResponse } from '~/modules/exa/exa-search';
import { EXA_SEARCH_ENDPOINT, exaBuildSearchRequest, exaMapSearchResponse } from '~/modules/exa/exa-search';

import { authedProcedure, createTRPCRouter, publicProcedure } from '~/server/trpc/trpc.server';
import { env } from '~/server/env.server';
import { fetchJsonOrTRPCThrow } from '~/server/trpc/trpc.router.fetchers';

import type { Search } from './search.types';
import type { VertexLinkResolution } from './vertexai.types';
import { VERTEX_GROUNDING_REDIRECT_PREFIX } from './vertexai.types';


// configuration (Vertex AI grounding links)
const GROUNDING_MAX_URLS_PER_CALL = 64;
const GROUNDING_DEFAULT_DEADLINE_MS = 4000;
const GROUNDING_MAX_DEADLINE_MS = 8000;


export const googleSearchRouter = createTRPCRouter({

  /**
   * Google Programmable Search or Exa Search.
   */
  search: publicProcedure
    .input(z.object({
      query: z.string(),
      items: z.number(),
      provider: z.enum(['google', 'exa']).optional(),
      key: z.string().optional(), // could be server-set
      cx: z.string().optional(), // could be server-set
      exaKey: z.string().optional(),
      restrictToDomain: z.string().nullable(),
    }))
    .query(async ({ input }): Promise<{ pages: Search.API.BriefResult[] }> => {

      const googleKey = input.key?.trim() || env.GOOGLE_CLOUD_API_KEY?.trim();
      const googleCx = input.cx?.trim() || env.GOOGLE_CSE_ID?.trim();
      const exaKey = input.exaKey?.trim() || env.EXA_API_KEY?.trim();
      const hasGoogle = !!googleKey && !!googleCx;

      if (input.provider === 'exa' || (!hasGoogle && exaKey)) {
        if (!exaKey)
          throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Missing Exa API Key (api.exa.ai requires one)' });

        const data = await fetchJsonOrTRPCThrow<ExaWireResponse, object>({
          url: EXA_SEARCH_ENDPOINT,
          name: 'Exa Search',
          method: 'POST',
          body: exaBuildSearchRequest(input.query, input.items, input.restrictToDomain),
          headers: {
            'Accept': 'application/json',
            'Accept-Encoding': 'gzip',
            'Content-Type': 'application/json', // required: the fetcher stringifies the body but does not set this
            'x-api-key': exaKey,
            'User-Agent': 'Big-AGI (gzip)',
          },
        });

        const pages = exaMapSearchResponse(data, input.items);
        if (!pages)
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: `Exa Search API error: ${data.error || 'unknown error'}`,
          });

        return { pages };
      }

      if (!hasGoogle)
        throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'Configure Google Programmable Search or an Exa API key to search the web.' });

      const customSearchParams: Search.Wire.RequestParams = {
        q: input.query.trim(),
        cx: googleCx,
        key: googleKey,
        num: input.items,
      };

      // add domain restriction if provided
      if (input.restrictToDomain) {
        customSearchParams.siteSearch = input.restrictToDomain.trim();
        customSearchParams.siteSearchFilter = 'i'; // 'i' to include only these results (vs 'e' to exclude)
      }

      const url = `https://www.googleapis.com/customsearch/v1?${objectToQueryString(customSearchParams)}`;
      const data: Search.Wire.SearchResponse & { error?: { message?: string } } = await fetchJsonOrTRPCThrow({
        url,
        name: 'Google Custom Search',
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip',
          'User-Agent': 'Big-AGI (gzip)',
        },
      });

      if (data.error)
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `Google Custom Search API error: ${data.error?.message}`,
        });

      return {
        pages: data.items?.map((result): Search.API.BriefResult => ({
          title: result.title,
          link: result.link,
          snippet: result.snippet,
        })) || [],
      };
    }),


  /// Vertex AI - grounding redirect links - https://github.com/enricoros/big-AGI/issues/1114 ///

  /**
   * Batch-resolves grounding redirect links: the redirect host sends no CORS headers, so only a server can read the Location.
   * One deadline per call: links without an answer by then come back 'unknown', for the client to ask again.
   */
  resolveGroundingRedirects: authedProcedure
    .input(z.object({
      urls: z.array(z.string().startsWith(VERTEX_GROUNDING_REDIRECT_PREFIX)).min(1).max(GROUNDING_MAX_URLS_PER_CALL),
      deadlineMs: z.number().int().max(GROUNDING_MAX_DEADLINE_MS).optional(),
    }))
    .mutation(async ({ input }) => {
      const startMs = Date.now();
      const signal = AbortSignal.timeout(input.deadlineMs ?? GROUNDING_DEFAULT_DEADLINE_MS);
      const resolutions = await Promise.all(input.urls.map(async (url): Promise<VertexLinkResolution> => {
        try {
          const response = await fetch(url, { method: 'HEAD', redirect: 'manual', signal });
          const location = response.headers.get('location');
          if (response.status >= 300 && response.status < 400 && location?.startsWith('http'))
            return { url, outcome: 'resolved', resolved: location };
          return { url, outcome: response.status === 404 || response.status === 410 ? 'dead' : 'unknown', reason: `HTTP ${response.status}` };
        } catch (error) {
          return { url, outcome: 'unknown', reason: signal.aborted ? 'no answer in time' : String((error instanceof Error && error.cause) || error) };
        }
      }));

      // server log: why links did not resolve, by reason
      const reasons: Record<string, number> = {};
      for (const answer of resolutions) {
        if (answer.outcome === 'resolved') continue;
        const reason = `${answer.outcome}: ${answer.reason}`;
        reasons[reason] = (reasons[reason] ?? 0) + 1;
      }
      if (Object.keys(reasons).length)
        console.log(`[Vertex AI links] unresolved in ${Date.now() - startMs}ms, of ${input.urls.length}:`, reasons);

      return { resolutions };
    }),

});


function objectToQueryString(params: Record<string, any>): string {
  return Object.entries(params)
    .map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(value))
    .join('&');
}