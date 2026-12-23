## [0.1.0]

### Added

- First version: connects Pi Roam sessions with Artideck.
- Agent bash commands mentioning `adeck`, `artideck` or `ryugi` carry `ARTIDECK_CHAT_ID` and `ARTIDECK_TURN_ID`, tying artifacts to the session.
- Prompt section telling the agent how to start and check Artideck artifacts.
- Artideck integration (`adeck integration add`) forwarding `feedback`, `waiting`, `settled` and `checked` events to Pi Roam's `/x/roam.artideck/integration` route; feedback is delivered to the session's agent as an Artideck plugin message.
- Session header link, Artideck session pane and per-session waiting/recent artifact state (`ArtideckSession`, persisted `SessionDoc`).
- Owner-only Artideck Settings part showing CLI and integration status and installing the integration.
- English and Simplified Chinese texts.
