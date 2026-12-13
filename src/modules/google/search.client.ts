import { isValidExaApiKey, useExaStore } from '~/modules/exa/store-module-exa';

import { hasServerConf } from '~/common/app.serverconf';
import { apiAsync } from '~/common/util/trpc.client';

import { Search } from './search.types';
import { useGoogleSearchStore } from './store-module-google';


export const isValidGoogleCloudApiKey = (apiKey?: string) => !!apiKey && apiKey.trim()?.length >= 39;
export const isValidGoogleCseId = (cseId?: string) => !!cseId && cseId.trim()?.length >= 17;


/** Either half of a Google configuration can come from the server. */
export function mayHaveWebSearch(): boolean {
  const { googleCloudApiKey, googleCSEId } = useGoogleSearchStore.getState();
  return hasServerConf('hasGoogleCustomSearch') || hasServerConf('hasExaSearch')
    || !!googleCloudApiKey.trim() || !!googleCSEId.trim() || isValidExaApiKey(useExaStore.getState().exaApiKey);
}


/**
 * This function either returns the Search JSON response, or throws a descriptive error string
 */
export async function callApiSearchGoogle(query: string, items: number, restrictToDomain?: string): Promise<{ pages: Search.API.BriefResult[] }> {

  // get the keys (empty if they're on server)
  const { googleCloudApiKey, googleCSEId, restrictToDomain: defaultRestrictToDomain } = useGoogleSearchStore.getState();
  const { exaApiKey } = useExaStore.getState();

  // A complete client configuration takes priority. The server can fill missing Google credentials or use Exa.
  const hasGoogle = isValidGoogleCloudApiKey(googleCloudApiKey) && isValidGoogleCseId(googleCSEId);
  const useExa = !hasGoogle && isValidExaApiKey(exaApiKey);

  try {
    return await apiAsync.googleSearch.search.query({
      query,
      items,
      ...(useExa
        ? { provider: 'exa' as const, exaKey: exaApiKey.trim() }
        : { key: googleCloudApiKey, cx: googleCSEId }),
      restrictToDomain: restrictToDomain || defaultRestrictToDomain || null,
    });
  } catch (error: any) {
    const errorMessage = error?.message || error?.toString() || 'Unknown error';
    console.error(`callApiSearchGoogle: ${errorMessage}`);
    throw new Error(errorMessage);
  }
}