# Roam Quota

An owner-only page showing AI subscription usage and API balances. It currently supports:

- **OpenCode Go** — the 5-hour rolling, weekly and monthly usage meters from `https://opencode.ai/inference/go/v1/usage`.
- **DeepSeek API** — the account balance from `https://api.deepseek.com/user/balance`, plus the current peak/off-peak pricing period, time until the next period, and DeepSeek's published per-token rates.

> **Archived**: Roam Quota is no longer an active plugin; pi-continuo now provides a better version of its usage and balance features. This copy was restored from git history and is kept under `archive/roam-quota` for reference only; it is not part of this repository's npm workspaces, typecheck, tests, releases or plugin loading.

## Where the API key comes from

By default each service uses the first matching model provider configured in Roam's Global place (`pi.providers.opencode-go` or `pi.providers.deepseek`). The server reads the provider's key with `ModelProvider.authorize` and never sends it to the page. A specific Roam provider can be linked instead.

If no matching Roam provider is available (or the provider uses a custom configuration whose auth cannot be resolved with an empty request), configure a custom API key in the app. It is stored encrypted in Pi's vault (`pi.secrets`) and only decrypted on the server to make the quota request.

## Notes

- The app is available from the app switcher as **AI Quota / AI 余额**, and from the coding sidebar's **AI Quota / AI 余额** entry directly below **Search**. Only the Pi's owner can open it.
- Results are cached on the server for about a minute; **Refresh** forces a new query.
- The DeepSeek pricing schedule is peak hours 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday, excluding Chinese public holidays. Holiday dates for 2025–2027 are built in; years outside that range fall back to weekdays only. The published rates were last checked in December 2026.

## Install

This plugin is archived and is not installed as an active plugin. Its former install path was `packages/roam-quota`; the archived copy is at `archive/roam-quota`. Use pi-continuo for the current version of this functionality.

## Develop

The archived plugin is kept for reference only and is no longer part of the repository's active workspaces, typecheck, tests or releases.
