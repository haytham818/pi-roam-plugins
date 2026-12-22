# Roam Todos

A task list for every session, shown above the message box. Before starting a task of several steps, the agent writes its plan as a list of items; as it works it marks each item done, and the list above the composer follows live for everyone in the session.

## Where the list shows

The list stands in the conversation's dock, directly above the composer, as a small card the width of the composer's field. It is folded into one line: a mark of the item of the moment, that item's words (the one in progress, else the first not started, else "All done"), how many are done (`1/3`) and a chevron. A press opens the card to its title and one row per item — a ring for one not started, a ring with a dot for the one in progress, a filled ring with a check for a done one, whose words step back struck through — and another press folds it again. With no items (or in a session's start screen, before the session exists) nothing shows and the dock keeps its usual room. On a narrow viewport the open card takes less room (`30vh` at most).

The plugin replaces the transcript's `TranscriptDock` with the same column and dock plus one empty element above the composer, and adds a composer part (`below` slot) that draws nothing in its own place: it puts the session's list into that element through a portal. The list itself is served on the server (`Todos`), kept per session in a persisted document (`TodoDoc`), so it outlives pages and workers and survives a restart; a person let in on the session's agent thing reads it, the session's own worker writes it.

## Tool

Agents keep the list from code mode under the namespace `roam__todos__todo`:

- `roam__todos__todo__write({ items: [{ text, status }] })` — writes the **whole** list, in order; `text` is a line, `status` is `pending`, `in_progress` (one at a time) or `done`; `{ items: [] }` clears it. Answers `{ items }`, the list as it now stands.

The plugin tells the model, in a prompt section, to write the list before starting a task of several steps and again as each step starts and finishes.

## Install

From a checkout of this repository, install only this plugin:

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-todos
```

From GitHub, either clone the repository and run that command, or install the whole repository source and turn off the other plugins:

```sh
pi-roam plugin install git:github.com/haytham818/pi-roam-plugins
pi-roam plugin off roam.quota roam.secrets roam.websearch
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
