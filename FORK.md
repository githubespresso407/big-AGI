# Fork notes

This fork adds Exa search, automatic web search in chat, and recent conversation context for `/react` to `enricoros/big-AGI`.

## Web search

Under **Settings > Tools > Custom Search**, enter an Exa API key or both Google Programmable Search credentials. A complete browser configuration takes priority over server settings. Google takes priority when both providers are configured in the browser, or when both are configured on the server and the browser supplies neither.

For server configuration, set `EXA_API_KEY` or the pair `GOOGLE_CLOUD_API_KEY` and `GOOGLE_CSE_ID`. The optional domain restriction applies to both providers.

The composer's Web button and the Auto web search setting control the same preference.

- **Off** sends the original message.
- **Auto** asks the fast utility model whether to search. The model uses up to six recent turns to rewrite follow-up questions.
- **Always** requests a search for each message and uses the same query rewrite.

If the utility model is unavailable, the app builds a query from the message and recent context. Image generation and ReAct skip automatic search.

Search works without a browser endpoint. The app uses the provider's snippets for up to five results. To load full pages, configure a Puppeteer WebSocket endpoint in Browse settings or set `PUPPETEER_WSS_ENDPOINT` on the server. Each page that fails to load keeps its snippet. If the search fails, chat sends the original message.

## Syncing upstream

Run from the repository root on a clean `main`. Replace the date in the restore tag.

```bash
git fetch origin
git fetch upstream
git tag pre-upstream-YYYY-MM-DD-restore HEAD
git push origin pre-upstream-YYYY-MM-DD-restore
git merge-tree --write-tree --name-only HEAD upstream/main
git merge --no-ff --no-commit upstream/main
```

Resolve conflicts and stage the resolutions. When upstream adopts a fork feature, keep a single implementation. Keep incidental npm lockfile rewrites out of commits.

```bash
npm ci
npm test
npm --ignore-scripts run tscheck
npm run lint
npm run build
```

Review the generated model versions after the build. Commit the merge and run `git push origin main` to trigger the production deploy.

## Reverting a change

Preserve the history of `main`. Use `git revert <commit>` for an individual change or `git revert -m 1 <merge-commit>` for a sync merge.
