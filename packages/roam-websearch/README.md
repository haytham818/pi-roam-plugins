# Roam Web Search

Web search for agents through [Exa](https://exa.ai) or [Tavily](https://tavily.com). The Pi's owner picks the provider and saves its API key; the key is stored encrypted in Pi's vault (`pi.secrets`) and used only on the server, never sent to a page, a worker, a transcript or a model.

## Settings entry

The plugin seeds a **Web search / 网络搜索** entry (`roam.websearch.settings`) in Pi's Settings list, visible to people at Admin. It opens its Settings part rather than a separate app. Only the Pi's owner can use it: there the owner:

- chooses the provider (Exa or Tavily), and
- enters that provider's API key (or leaves it blank to keep a saved one, or removes it).

A saved key can be replaced at any time; the previous vaulted key and its hidden thing are removed on the server. The Settings part only ever reads whether a key is saved (`hasKey`), never the key itself.

## Agent tools entry

The plugin seeds a **Web search tools / 网络搜索工具** entry (`roam.websearch.search`) in Pi's Settings under **Agent tools**. It switches the `search` tool on or off per place (one switch, plus the kind's own `make`, `config` and `switch` tools for agents), and a place may override or hide it like any other agent tools kind. The tool keeps its name and namespace when switched.

## Tool

Agents search the web from code mode under the namespace `roam__websearch__search`:

- `roam__websearch__search__search({ query, count? })` — `query` is what to find; `count` (1 to 20, default 5) is the most results. Answers `{ provider, query, results: [{ title, url, snippet, published }] }`.

The worker asks the server (`WebSearch`); the server reads the saved provider and the vaulted key for that one request and queries:

- **Exa**: `POST https://api.exa.ai/search` with `x-api-key`, `numResults`, and `contents.text.maxCharacters` for the snippet.
- **Tavily**: `POST https://api.tavily.com/search` with `Authorization: Bearer`, `max_results`, basic search depth.

A search before any key is saved fails with a message saying to ask the Pi's owner to save one in Pi Settings under Web search; authentication failures name the provider and never echo the key.

## Install

From a checkout of this repository, install only this plugin:

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-websearch
```

From GitHub, either clone the repository and run that command, or install the whole repository source and turn off the other plugins:

```sh
pi-roam plugin install git:github.com/haytham818/pi-roam-plugins
pi-roam plugin off roam.secrets roam.autoname roam.ask
```

You can also add the source from the Plugins page (**Add plugin**) or in `pi.json`'s `plugins.sources`. After edits, click **Apply** or run `pi-roam apply`.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```
