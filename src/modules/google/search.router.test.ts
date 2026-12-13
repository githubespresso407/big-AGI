import assert from 'node:assert/strict';
import { test } from 'node:test';

import { env } from '~/server/env.server';

import { googleSearchRouter } from './search.router';


test('search requires a provider, falls back to server Exa, and prefers complete Google credentials', async t => {
  const { EXA_API_KEY, GOOGLE_CLOUD_API_KEY, GOOGLE_CSE_ID } = env;
  t.after(() => { Object.assign(env, { EXA_API_KEY, GOOGLE_CLOUD_API_KEY, GOOGLE_CSE_ID }); });
  Object.assign(env, { EXA_API_KEY: undefined, GOOGLE_CLOUD_API_KEY: undefined, GOOGLE_CSE_ID: undefined });

  const requests: Request[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(new Request(url, init));
    return Response.json({ results: [{ highlights: ['Exa excerpt'] }], items: [{ snippet: 'Google excerpt' }] });
  });
  const caller = googleSearchRouter.createCaller({ hostName: 'localhost', reqSignal: new AbortController().signal });
  const input = { query: 'news', items: 3, restrictToDomain: 'example.org' };
  await assert.rejects(caller.search(input), { code: 'PRECONDITION_FAILED' });
  assert.equal(requests.length, 0);

  Object.assign(env, { EXA_API_KEY: 'server-exa' });
  assert.equal((await caller.search(input)).pages[0].snippet, 'Exa excerpt');
  assert.equal(requests[0].url, 'https://api.exa.ai/search');
  assert.equal(requests[0].headers.get('x-api-key'), 'server-exa');
  assert.deepEqual((await requests[0].json()).includeDomains, ['example.org']);

  Object.assign(env, { GOOGLE_CLOUD_API_KEY: 'server-google', GOOGLE_CSE_ID: 'engine' });
  assert.equal((await caller.search(input)).pages[0].snippet, 'Google excerpt');
  const url = new URL(requests[1].url);
  assert.equal(url.hostname, 'www.googleapis.com');
  assert.equal(url.searchParams.get('siteSearch'), 'example.org');
  assert.equal(requests[1].headers.get('x-api-key'), null);

  await caller.search({ ...input, provider: 'exa', exaKey: 'client-exa' });
  assert.equal(requests[2].headers.get('x-api-key'), 'client-exa');
  assert.equal(requests.length, 3);
});
