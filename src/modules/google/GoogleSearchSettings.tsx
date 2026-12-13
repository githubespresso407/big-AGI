import * as React from 'react';
import { useShallow } from 'zustand/react/shallow';

import { FormControl, FormHelperText, Input, Option, Select, Typography } from '@mui/joy';
import KeyIcon from '@mui/icons-material/Key';
import SearchIcon from '@mui/icons-material/Search';

import { useAutoSearchStore } from '~/modules/autosearch/store-module-autosearch';
import { isValidExaApiKey, useExaStore } from '~/modules/exa/store-module-exa';

import { hasServerConf } from '~/common/app.serverconf';
import { AlreadySet } from '~/common/components/AlreadySet';
import { ExternalLink } from '~/common/components/ExternalLink';
import { FormInputKey } from '~/common/components/forms/FormInputKey';
import { FormLabelStart } from '~/common/components/forms/FormLabelStart';
import { Link } from '~/common/components/Link';

import { isValidGoogleCloudApiKey, isValidGoogleCseId } from './search.client';
import { useGoogleSearchStore } from './store-module-google';


export function GoogleSearchSettings() {

  // external state
  const backendHasGoogle = hasServerConf('hasGoogleCustomSearch');
  const backendHasExa = hasServerConf('hasExaSearch');
  const { googleCloudApiKey, setGoogleCloudApiKey, googleCSEId, setGoogleCSEId, restrictToDomain, setRestrictToDomain } = useGoogleSearchStore(useShallow(state => ({
    googleCloudApiKey: state.googleCloudApiKey, setGoogleCloudApiKey: state.setGoogleCloudApiKey,
    googleCSEId: state.googleCSEId, setGoogleCSEId: state.setGoogleCSEId,
    restrictToDomain: state.restrictToDomain, setRestrictToDomain: state.setRestrictToDomain,
  })));
  const { exaApiKey, setExaApiKey } = useExaStore(useShallow(state => ({
    exaApiKey: state.exaApiKey,
    setExaApiKey: state.setExaApiKey,
  })));
  const { autoSearchMode, setAutoSearchMode } = useAutoSearchStore(useShallow(state => ({
    autoSearchMode: state.autoSearchMode,
    setAutoSearchMode: state.setAutoSearchMode,
  })));


  // derived state
  const isValidKey = googleCloudApiKey ? isValidGoogleCloudApiKey(googleCloudApiKey) : backendHasGoogle;
  const isValidId = googleCSEId ? isValidGoogleCseId(googleCSEId) : backendHasGoogle;
  const isExaValid = isValidExaApiKey(exaApiKey);
  const hasExa = isExaValid || backendHasExa;
  const googlePlaceholder = backendHasGoogle ? '...' : hasExa ? 'optional' : 'missing';


  const handleGoogleApiKeyChange = (e: React.ChangeEvent<HTMLInputElement>) => setGoogleCloudApiKey(e.target.value);

  const handleCseIdChange = (e: React.ChangeEvent<HTMLInputElement>) => setGoogleCSEId(e.target.value);

  const handleDomainChange = (e: React.ChangeEvent<HTMLInputElement>) => setRestrictToDomain(e.target.value);


  return <>

    <Typography level='body-sm'>
      Use Exa or <ExternalLink href='https://developers.google.com/custom-search/v1/overview'>Google Programmable Search</ExternalLink> for web searches. Google takes priority when you enter both Google credentials here.
    </Typography>

    <FormInputKey
      autoCompleteId='exa-key' label='Exa API Key'
      rightLabel={backendHasExa ? <AlreadySet overridden={isExaValid} /> : undefined}
      description={<>Neural web search - get one at <Link href='https://exa.ai' noLinkStyle target='_blank'>exa.ai</Link></>}
      value={exaApiKey} onChange={setExaApiKey}
      required={false} isError={!!exaApiKey && !isExaValid}
      placeholder='00000000-0000-...'
    />

    <FormControl orientation='horizontal' sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <FormLabelStart title='GCP API Key'
                      description={<>Create one <Link href='https://console.cloud.google.com/apis/credentials' noLinkStyle target='_blank'>here</Link></>}
                      tooltip='Create your Google Cloud "API Key Credential" and enter it here' />
      <Input
        variant='outlined' placeholder={googlePlaceholder} error={!hasExa && !isValidKey}
        value={googleCloudApiKey} onChange={handleGoogleApiKeyChange}
        startDecorator={<KeyIcon />}
        slotProps={{ input: { sx: { width: '100%' } } }}
        sx={{ width: '100%' }}
      />
    </FormControl>

    <FormControl orientation='horizontal' sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <FormLabelStart title='Search Engine ID'
                      description={<>Get it <Link href='https://programmablesearchengine.google.com/' noLinkStyle target='_blank'>here</Link></>}
                      tooltip='Create your Google "Programmable Search Engine" and enter its ID here' />
      <Input
        variant='outlined' placeholder={googlePlaceholder} error={!hasExa && !isValidId}
        value={googleCSEId} onChange={handleCseIdChange}
        startDecorator={<SearchIcon />}
        slotProps={{ input: { sx: { width: '100%' } } }}
        sx={{ width: '100%' }}
      />
    </FormControl>

    <FormControl orientation='horizontal' sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <FormLabelStart title='Restrict to Domain'
                      description='Optional'
                      tooltip='Limit searches to a specific domain (e.g., "wikipedia.org")' />
      <Input
        variant='outlined' placeholder='example.com'
        value={restrictToDomain} onChange={handleDomainChange}
        // startDecorator={<LanguageIcon />}
        slotProps={{ input: { sx: { width: '100%' } } }}
        sx={{ width: '100%' }}
      />
    </FormControl>

    <FormControl orientation='horizontal' sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <FormLabelStart title='Auto web search'
                      description='Same as the composer Web button'
                      tooltip='Auto: a fast model decides per message whether a web search is needed and rewrites the query with chat context. Always: search on every message.' />
      <Select
        size='sm' value={autoSearchMode}
        onChange={(_event, value) => value && setAutoSearchMode(value)}
        sx={{ minWidth: 140 }}
      >
        <Option value='off'>Off</Option>
        <Option value='auto'>Auto</Option>
        <Option value='always'>Always</Option>
      </Select>
    </FormControl>
    <FormHelperText sx={{ fontSize: 'xs' }}>
      Answers plain chat messages with fresh web results - no /react needed. Follow-ups like &quot;when will it be released?&quot; are searched with the conversation subject.
    </FormHelperText>

  </>;
}