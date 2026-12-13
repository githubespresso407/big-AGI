import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { useExaStore } from '~/modules/exa/store-module-exa';
import { useGoogleSearchStore } from '~/modules/google/store-module-google';

import { augmentTextWithWebSearch } from './autosearch';
import { useAutoSearchStore } from './store-module-autosearch';


afterEach(() => {
  useAutoSearchStore.setState(useAutoSearchStore.getInitialState());
  useExaStore.setState(useExaStore.getInitialState());
  useGoogleSearchStore.setState(useGoogleSearchStore.getInitialState());
});

test('an enabled Web button with no provider sends the original message without invoking the gate', async t => {
  useAutoSearchStore.setState({ autoSearchMode: 'always' });
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.error());
  const statuses: string[] = [];
  const result = await augmentTextWithWebSearch('weather', [], 'chat', message => statuses.push(message));
  assert.equal(result, 'weather');
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(statuses.length, 1);
  assert.match(statuses[0], /Google or Exa/);
});

test('a search without a browser uses the snippet and sends only the selected provider credentials', async t => {
  useAutoSearchStore.setState({ autoSearchMode: 'always' });
  useExaStore.setState({ exaApiKey: 'e'.repeat(32) });
  // There is no utility model in this test. Exercise the fallback query through the actual tRPC client.
  t.mock.method(console, 'warn', () => {});
  const requests: URL[] = [];
  const pages = [{ title: 'Report', link: 'https://example.org/report', snippet: 'A useful excerpt.' }];
  t.mock.method(globalThis, 'fetch', async (input: string | URL) => {
    requests.push(new URL(input));
    return Response.json({ result: { data: { json: { pages } } } });
  });

  for (const google of [false, true]) {
    const credentials = { googleCloudApiKey: 'g'.repeat(39), googleCSEId: 'c'.repeat(17) };
    if (google) useGoogleSearchStore.setState(credentials);
    const result = await augmentTextWithWebSearch('weather', [], 'chat');
    assert.match(result, /\[1\] Report\nhttps:\/\/example\.org\/report\nA useful excerpt\./);
    assert.ok(result.endsWith('\nweather'));
    assert.equal(requests.length, 1);
    const url = requests.pop()!;
    assert.equal(url.pathname, '/api/edge/googleSearch.search');
    const { json } = JSON.parse(url.searchParams.get('input')!);
    assert.equal(json.query, 'weather');
    assert.equal(json.exaKey, google ? undefined : 'e'.repeat(32));
    assert.equal(json.key, google ? credentials.googleCloudApiKey : undefined);
    assert.equal(json.cx, google ? credentials.googleCSEId : undefined);
  }
});
