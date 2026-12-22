# Roam Web Search

Web search for agents through [Exa](https://exa.ai) or [Tavily](https://tavily.com). The Pi's owner picks the provider and saves its API key; the key is stored encrypted in Pi's vault (`pi.secrets`) and used only on the server, never sent to a page, a worker, a transcript or a model.

## Page

The **Web Search / 网络搜索** page is a listed app and sits in the coding sidebar directly below **Saved secrets**. Only the Pi's owner can open it. There the owner:

- chooses the provider (Exa or Tavily), and
- enters that provider's API key (or leaves it blank to keep a saved one, or removes it).

A saved key can be replaced at any time; the previous vaulted key and its hidden thing are removed on the server. The page only ever reads whether a key is saved (`hasKey`), never the key itself.

## Tool

Agents search the web from code mode under the namespace `roam__websearch__search`:

- `roam__websearch__search__search({ query, count? })` — `query` is what to find; `count` (1 to 20, default 5) is the most results. Answers `{ provider, query, results: [{ title, url, snippet, published }] }`.

The worker asks the server (`WebSearch`); the server reads the saved provider and the vaulted key for that one request and queries:

- **Exa**: `POST https://api.exa.ai/search` with `x-api-key`, `numResults`, and `contents.text.maxCharacters` for the snippet.
- **Tavily**: `POST https://api.tavily.com/search` with `Authorization: Bearer`, `max_results`, basic search depth.

A search before any key is saved fails with a message saying to ask the Pi's owner to save one on the Roam Web Search page; authentication failures name the provider and never echo the key.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```
