# Roam Quota

An owner-only page showing AI subscription usage and API balances. It currently supports:

- **OpenCode Go** — the 5-hour rolling, weekly and monthly usage meters from `https://opencode.ai/inference/go/v1/usage`.
- **DeepSeek API** — the account balance from `https://api.deepseek.com/user/balance`, plus the current peak/off-peak pricing period, time until the next period, and DeepSeek's published per-token rates.

## Where the API key comes from

By default each service uses the first matching model provider configured in Roam's Global place (`pi.providers.opencode-go` or `pi.providers.deepseek`). The server reads the provider's key with `ModelProvider.authorize` and never sends it to the page. A specific Roam provider can be linked instead.

If no matching Roam provider is available (or the provider uses a custom configuration whose auth cannot be resolved with an empty request), configure a custom API key in the app. It is stored encrypted in Pi's vault (`pi.secrets`) and only decrypted on the server to make the quota request.

## Notes

- The app is available from the app switcher as **AI Quota / AI 余额**, and from the coding sidebar's **AI Quota / AI 余额** entry directly below **Search**. Only the Pi's owner can open it.
- Results are cached on the server for about a minute; **Refresh** forces a new query.
- The DeepSeek pricing schedule is peak hours 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday, excluding Chinese public holidays. Holiday dates for 2025–2027 are built in; years outside that range fall back to weekdays only. The published rates were last checked in December 2026.

## Install

From a checkout of this repository, install only this plugin:

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-quota
```

From GitHub, either clone the repository and run that command, or install the whole repository source and turn off the other plugins:

```sh
pi-roam plugin install git:github.com/haytham818/pi-roam-plugins
pi-roam plugin off roam.secrets roam.todos roam.websearch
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
