## [0.1.0]

### Added

- First version: a session's task list, kept by the agent with the `roam__todos__todo__write` tool (`roam.todos.todo`'s agent form) and shown above the composer in the conversation's dock, live.
- The list is served on the server (`Todos`), kept per session in a persisted document (`TodoDoc`): items with `pending`, `in_progress` and `done` statuses, at most 50.
- The dock replacement (`TranscriptDock`) with the list's place above the composer, filled by a composer part through a portal.
- Simplified Chinese texts.
