## [0.2.0]

### Added

- The secret tools kind now implements the agent tools interface: seeded in Pi as "Secrets", with switches for `request`, `run`, `list` and `forget` and the kind's own make, config and switch tools.
- The tools keep their names and namespace `roam__secrets__secret`; the hidden secret value kind is unchanged.

## [0.1.0]

### Added

- First version: ask for secrets in a blocking dialog, remember them in the conversation, project or globally, with expiry and burn-after-reading, and run commands with redacted output.
- Owner-only **Saved secrets** entry in Pi's Settings (`roam.secrets.settings`, seeded in Pi): its Settings part lists remembered secret names, scopes, places and lifetimes, and removes them after confirmation, without ever showing values.
- Complete Simplified Chinese texts for the request form and the saved-secrets settings part.
