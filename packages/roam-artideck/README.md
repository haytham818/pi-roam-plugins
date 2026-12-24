# Roam Artideck

Connect Pi Roam with [Artideck](https://github.com/Innei/artideck): agents draw artboards, documents, slides and other artifacts with the `adeck` CLI, comments and answers come back to the session that made them, and waiting artifacts show in the session.

## What it does

- **Session identity for Artideck**: the agent's `bash` commands that mention `adeck`, `artideck` or `ryugi` run with `ARTIDECK_CHAT_ID` (the session) and `ARTIDECK_TURN_ID` exported, so Artideck ties the artifacts they start to this Pi Roam session. Other commands are unchanged.
- **A prompt section** telling the agent Artideck is available, how to start and check an artifact with `adeck`, and that comments, picks and answers arrive as messages.
- **The Pi Roam integration for Artideck**: `adeck integration add` installs a small integration folder whose command posts Artideck events to this Pi. `feedback` is delivered to the session's agent as a message from `Artideck` (`followUp`, so a busy agent is not interrupted); `waiting` and `settled` keep what waits for the person in view; `checked` adds the checked artifact's link to the session. If Pi Roam is unreachable the command exits `75`, so Artideck retries later.
- **Artideck panel in the side pane**: the header item opens the embedded Artideck viewer in the session's side area (`ArtideckPane`), with a tab per waiting or checked artifact. The viewer is served through Pi Roam's own origin (the plugin's reverse proxy), so it works from any device that can reach the Pi, instead of a `localhost` link that only works on the Pi's computer.
- **Library entry**: an **Artideck Library** entry in the coding rail, directly below AI 余额, opens Artideck's library app (`roam.artideck.library`) in Pi Roam's main area. The library is served at `/index.html` through the same proxy and opens artifacts in place.
- **Side pane sizing**: the Artideck pane fills its side area (`flex: 1` with `contain: size`), so the embedded viewer gets the full pane height instead of the iframe's default height.
- **Artifact iframes**: sandboxed previews are served same-origin (the proxy adds `allow-same-origin` to their sandbox attributes and CSP) so their runtime scripts load through Pi Roam; `/c/<contentToken>/...` content routes are public capability URLs, and JSON responses drop Artideck's loopback board port so artboards use the proxied content base.
- **Same-origin proxy**: Artideck's viewer expects root-relative assets, API calls and WebSocket; the plugin proxies `/embed/...`, the artifact page paths, `/api/*`, `/c/*`, `/_ryugi/*` and `/ws/*` on Pi Roam's origin, rewrites the viewer HTML and CSS to load its assets from `/x/roam.artideck/proxy/`, and rewrites Artideck's CSP `frame-ancestors` so Pi Roam may frame it. Native iframe requests authenticate with a short-lived HttpOnly cookie minted from the person's Pi sign-in token; WebSocket upgrades check the same cookie.
- **Settings**: the owner sees whether `adeck` is on `PATH` and whether the Pi Roam integration is installed, gets the install command when `adeck` is missing, and can install or reinstall the integration there.

## Setup

1. Install Artideck's command and agent skills on this machine (Artideck 2.3.6 or newer is needed for integrations):

   ```sh
   npx artideck install --mode artifacts --harness agents --yes
   ```

   The `agents` target puts Artideck's skills in `~/.agents/skills`, which Pi Roam's Skills plugin reads automatically. Use `--mode full` for Artideck's full workflow skills instead.

2. Open Pi Settings under **Artideck** and choose **Install integration** (or run `adeck integration add` on a folder with the generated `integration.json` and `main.mjs`). The plugin writes its connection file under this Pi's state directory; the integration command reads it and posts events to `/x/roam.artideck/integration`.

3. Start a new session. Ask the agent for an artboard, document or other artifact, or let it reach for Artideck when a picture would decide faster than prose.

## How the pieces fit

- `plugin.json` declares `roam.artideck`; `server.ts` serves the per-session state, the owner settings board and the integration route.
- `worker.ts` contributes the prompt section and the `beforeTool` hook on `bash`/`powershell`.
- `web.tsx` adds the session header item, the embedded Artideck panel, the Artideck Library app and rail entry, and the Artideck Settings part.
- `artideck-proxy.ts` serves the embedded Artideck viewer, assets, API and WebSocket through Pi Roam's origin, with HTML/CSS/CSP rewriting and cookie authentication from the person's Pi sign-in.
- `integration-template.ts` holds the integration manifest and command installed into Artideck; `artideck-cli.ts` finds `adeck`, reads its version, checks the integration and runs `adeck integration add`.
- Per-session waiting and recent artifacts live in a persisted keyed document (`SessionDoc`) and are read through `ArtideckSession`; a person let in on the session's agent reads them.

## Install

From a checkout of this repository, install only this plugin:

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-artideck
```

From GitHub, either clone the repository and run that command, or install the whole repository source and turn off the other plugins:

```sh
pi-roam plugin install git:github.com/haytham818/pi-roam-plugins
pi-roam plugin off roam.quota roam.secrets roam.websearch roam.todos roam.autoname roam.ask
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
