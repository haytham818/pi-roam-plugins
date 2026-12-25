## [0.1.0]

### Added

- First version: connects Pi Roam sessions with Artideck.
- Agent bash commands mentioning `adeck`, `artideck` or `ryugi` carry `ARTIDECK_CHAT_ID` and `ARTIDECK_TURN_ID`, tying artifacts to the session.
- Prompt section telling the agent how to start and check Artideck artifacts.
- Artideck integration (`adeck integration add`) forwarding `feedback`, `waiting`, `settled` and `checked` events to Pi Roam's `/x/roam.artideck/integration` route; feedback is delivered to the session's agent as an Artideck plugin message.
- Session header link, per-session waiting/recent artifact state (`ArtideckSession`, persisted `SessionDoc`), and the Artideck panel embedded in the session's side pane.
- The proxied WebSocket sends Artideck's listener host (`127.0.0.1`) in `Origin`; live updates connect and the panel no longer reconnects repeatedly.
- An **Artideck Library** entry in the coding rail (below AI 余额) opening the library app (`roam.artideck.library`) in Pi Roam's main area; the library page is proxied at `/index.html`.
- Fix the Artideck side pane collapsing to a short strip instead of filling the side area.
- Fix Artideck artifacts that rendered blank or warned about failed runtime loads through Pi Roam: sandboxed artifact iframes now stay same-origin, `/c/<contentToken>/...` content is public, JSON responses drop the loopback board port, and proxied bytes are inline instead of attachments.
- Same-origin reverse proxy for Artideck's viewer, static assets, API, artifact content and WebSocket (`/embed/...`, artifact pages, `/api/*`, `/c/*`, `/_ryugi/*`, `/ws/*`, `/x/roam.artideck/proxy/*`): HTML/CSS/CSP rewriting, HttpOnly cookie authentication from the Pi sign-in token, and an offline page while Artideck's server is stopped. The panel now works from other devices through Pi Roam instead of opening a `localhost` link.
- Owner-only Artideck Settings part showing CLI and integration status and installing the integration.
- English and Simplified Chinese texts.
