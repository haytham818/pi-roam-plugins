# Roam Secrets

Ask a person for a secret in a dialog without ever putting it in the conversation. The agent's request blocks until the person enters it or the timeout passes. The person chooses whether the value is remembered for this conversation (the default), this project, or globally, and for how long: once used (burn after reading, the default), 10 minutes, 1 day, 1 month, or forever. Values live in Pi's vault (`pi.secrets`) and are only exposed to the session's worker for use in a command through `run`, with the value redacted from output.

## Saved secrets settings entry

The plugin seeds a **Saved secrets / 已保存的密钥** entry (`roam.secrets.settings`) in Pi's Settings list, visible to people at Admin. It opens its Settings part rather than a separate app. Only the Pi's owner can view it: it lists every remembered secret with its name, scope (this conversation, project, or Global), place, lifetime, and expiry time, and lets the owner remove one (after a confirmation). Values are never shown: only metadata is read from the server, while the values stay encrypted in Pi's vault (`pi.secrets`).

## Tools

- `roam__secrets__secret__request({ name, reason, timeoutSeconds? })` — asks the person and waits (5 minutes by default).
- `roam__secrets__secret__run({ name, command, timeoutSeconds? })` — runs a shell command with the secret in `$ROAM_SECRET` (and `$ROAM_SECRET_<NAME>`), redacting it from output.
- `roam__secrets__secret__list()` — lists remembered secret names and scopes without values.
- `roam__secrets__secret__forget({ name, scope? })` — removes a remembered secret.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```
