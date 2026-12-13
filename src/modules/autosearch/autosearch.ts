import { isTextContentFragment } from '~/common/stores/chat/chat.fragments';
import type { DMessage } from '~/common/stores/chat/chat.message';
import { messageFragmentsReduceText } from '~/common/stores/chat/chat.message';

import { getDomainModelIdOrThrow } from '~/common/stores/llms/store-llms';

import { aixChatGenerateText_Simple } from '~/modules/aix/client/aix.client';
import { callBrowseFetchPageOrThrow } from '~/modules/browse/browse.client';
import { getBrowseCapability } from '~/modules/browse/store-module-browsing';
import { callApiSearchGoogle, mayHaveWebSearch } from '~/modules/google/search.client';

import { useAutoSearchStore } from './store-module-autosearch';
import type { SearchGateTurn } from './autosearch.query';
import { buildSearchGatePrompts, buildSearchQuery, cleanFetchedMarkdown, parseSearchGateResponse } from './autosearch.query';


// configuration
const AUTOSEARCH_RESULT_COUNT = 5;
const AUTOSEARCH_PAGE_MAX_CHARS = 3500; // generous: nav clutter is stripped first, and data often sits deep in the page
const GATE_HISTORY_TURNS = 6;
const GATE_TURN_MAX_CHARS = 400;

/** Extracts plain text from the most recent user messages of a conversation (oldest first). */
export function extractPreviousUserTexts(messages: Readonly<DMessage[]>, count: number): string[] {
  const texts: string[] = [];
  for (let i = messages.length - 1; i >= 0 && texts.length < count; i--) {
    const m = messages[i];
    if (m.role !== 'user') continue;
    const text = m.fragments
      .filter(isTextContentFragment)
      .map(f => f.part.text)
      .join('\n')
      .trim();
    if (text) texts.unshift(text);
  }
  return texts;
}

/** Extracts the most recent user+assistant turns (oldest first, each truncated) for the search gate. */
export function extractRecentGateTurns(messages: Readonly<DMessage[]>, count: number): SearchGateTurn[] {
  const turns: SearchGateTurn[] = [];
  for (let i = messages.length - 1; i >= 0 && turns.length < count; i--) {
    const m = messages[i];
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    let text = messageFragmentsReduceText(m.fragments).trim();
    if (!text) continue;
    if (text.length > GATE_TURN_MAX_CHARS)
      text = text.slice(0, GATE_TURN_MAX_CHARS) + '...';
    turns.unshift({ role: m.role, text });
  }
  return turns;
}

/**
 * An unavailable gate falls back to a heuristic query. If search fails, send the
 * original message. Each result can stand on its own without a browser.
 */
export async function augmentTextWithWebSearch(
  userText: string,
  priorMessages: Readonly<DMessage[]>,
  conversationId: string,
  onStatus?: (message: string) => void,
): Promise<string> {

  const mode = useAutoSearchStore.getState().autoSearchMode;
  if (mode === 'off' || !userText.trim())
    return userText;
  if (!mayHaveWebSearch()) {
    onStatus?.('Web search needs Google or Exa. Sending without results.');
    return userText;
  }

  const forceSearch = mode === 'always';

  // decide the query: LLM gate (decides + rewrites standalone), heuristic builder as fallback
  let query: string | null = null;
  try {
    const gateLlmId = getDomainModelIdOrThrow(['fastUtil'], false, false, 'search-gate');
    onStatus?.(forceSearch ? 'Preparing the web search...' : 'Deciding if a web search is needed...');
    const gateTurns = extractRecentGateTurns(priorMessages, GATE_HISTORY_TURNS);
    const { system, user } = buildSearchGatePrompts(gateTurns, userText, forceSearch);
    const gateOutput = await aixChatGenerateText_Simple(gateLlmId, system, user, 'chat-search-gate', conversationId);
    const decision = parseSearchGateResponse(gateOutput, forceSearch);
    if (!decision.search) {
      onStatus?.('No web search needed');
      return userText;
    }
    query = decision.query; // may be null -> heuristic below
  } catch (error) {
    console.warn('[DEV] autosearch: gate unavailable, falling back to heuristic query:', error);
    if (!forceSearch)
      onStatus?.('Search gate unavailable - searching anyway');
  }
  if (!query)
    query = buildSearchQuery(userText, extractPreviousUserTexts(priorMessages, 2));

  const queryPreview = query.length > 60 ? query.slice(0, 60) + '…' : query;

  try {
    onStatus?.(`Searching the web: "${queryPreview}"`);

    const { pages } = await callApiSearchGoogle(query, AUTOSEARCH_RESULT_COUNT + 2);
    const top = pages.filter(p => p.link?.startsWith('http')).slice(0, AUTOSEARCH_RESULT_COUNT);
    if (!top.length)
      return userText;

    const browse = getBrowseCapability().mayWork;
    const sections = await Promise.all(top.map(async (p, index) => {
      let body = p.snippet || '';
      if (browse) {
        try {
          const page = await callBrowseFetchPageOrThrow(p.link, ['markdown']);
          const markdown = page.content?.markdown || page.content?.text || '';
          body = cleanFetchedMarkdown(markdown).slice(0, AUTOSEARCH_PAGE_MAX_CHARS).trim() || body;
        } catch {
          // Keep the search snippet when a page cannot be loaded.
        }
      }
      return `[${index + 1}] ${p.title}\n${p.link}\n${body}`;
    }));

    onStatus?.(`Web results ready (${top.length} sources)`);

    return [
      `<web_search_results query="${query.replace(/"/g, '\'')}">`,
      sections.join('\n\n'),
      `</web_search_results>`,
      '',
      'Answer the following using the web search results above when relevant. Cite sources by their [number]. If the results are not relevant to the question, answer from your own knowledge.',
      '',
      userText,
    ].join('\n');

  } catch (error: any) {
    console.warn('[DEV] autosearch: failed, sending without results:', error);
    onStatus?.('Web search unavailable - sending without results');
    return userText;
  }
}
