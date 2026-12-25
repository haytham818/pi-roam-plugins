# Roam Secrets

Ask a person for a secret in a dialog without ever putting it in the conversation. The agent's request blocks until the person enters it or the timeout passes. The person chooses whether the value is remembered for this conversation (the default), this project, or globally, and for how long: once used (burn after reading, the default), 10 minutes, 1 day, 1 month, or forever. Values live in Pi's vault (`pi.secrets`) and are only exposed to the session's worker for use in a command through `run`, with the value redacted from output.

## Saved secrets settings entry

The plugin seeds a **Saved secrets / 已保存的密钥** entry (`roam.secrets.settings`) in Pi's Settings list, visible to people at Admin. It opens its Settings part rather than a separate app. Only the Pi's owner can view it: it lists every remembered secret with its name, scope (this conversation, project, or Global), place, lifetime, and expiry time, and lets the owner remove one (after a confirmation). Values are never shown: only metadata is read from the server, while the values stay encrypted in Pi's vault (`pi.secrets`).

## Agent tools entry

The plugin seeds a **Secrets / 密钥** entry (`roam.secrets.tools`) in Pi's Settings under **Agent tools**. It switches the `request`, `run`, `list` and `forget` tools on or off per place (one switch each, plus the kind's own `make`, `config` and `switch` tools for agents), and a place may override or hide it like any other agent tools kind. The tools keep their names and the `roam__secrets__secret` namespace when switched.

## Tools

- `roam__secrets__secret__request({ name, reason, timeoutSeconds? })` — asks the person and waits (5 minutes by default).
- `roam__secrets__secret__run({ name, command, timeoutSeconds? })` — runs a shell command with the secret in `$ROAM_SECRET` (and `$ROAM_SECRET_<NAME>`), redacting it from output.
- `roam__secrets__secret__list()` — lists remembered secret names and scopes without values.
- `roam__secrets__secret__forget({ name, scope? })` — removes a remembered secret.

## Install

From a checkout of this repository, install only this plugin:

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-secrets
```

From GitHub, either clone the repository and run that command, or install the whole repository source and turn off the other plugins:

```sh
pi-roam plugin install git:github.com/haytham818/pi-roam-plugins
pi-roam plugin off roam.websearch roam.autoname roam.ask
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
