## [0.1.0]

### Added

- First version: an agent web search tool (`roam__websearch__search__search`) backed by Exa or Tavily.
- Owner-only Roam Web Search page (app and coding-rail entry below Saved secrets): choose the provider (Exa or Tavily) and save, replace or remove its API key in Pi's vault. The key never reaches a page, a worker, a transcript or a model.
- The search request runs on the server: the worker asks through `WebSearch`, the server reads the vaulted key only for the request and returns the results (title, URL, snippet, published date).
- Complete Simplified Chinese texts.
