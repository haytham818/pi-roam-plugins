# Roam Ask

Ask people in a session one or more questions at once, and get their answers back in the agent's tool call. It extends the built-in `ask` tool (one question, one answer, a receipt returned at once) with a questionnaire: several questions in one request, multi-select choices, and written answers — for a single choice, for several, or as the answer itself. The tool waits for the answers instead of starting another turn for them.

## Question kinds

Each question of `questions` has a `prompt` and a `kind` (without options a question is `text`, without `kind` a question with `options` is `choice`):

- `text` — a written answer in `text`; `multiline: true` for a long one;
- `choice` — one of `options`, chosen by radio, sent in `choices`;
- `multi` — any number of `options`, checked by checkbox, sent in `choices`, within `min` and `max` (by default at least 1 when required, at most every option).

`allowOther: true` on a `choice` or `multi` question adds an "Other…" answer the person writes in `text` (instead of an option, or besides the checked ones). `required: false` lets the person leave a question unanswered; an `id` on a question is echoed in its answer, and answers are always in the questions' order.

## Tool

Agents ask from code mode under the namespace `roam__ask__question`:

- `roam__ask__question__ask({ questions, why?, to?, timeoutSeconds? })` — raises a questionnaire request for the session, shows it as a card in the conversation and in the person's Inbox, and **parks the call** until a person in the session (Participant or above) submits the form, declines, or the timeout passes (`timeoutSeconds`, default 600; at least 5). It answers `{ answers: [{ id?, choices?, text? }] }`, one item per question in the questions' order. A decline, an expiry or a timeout fails the call with the reason; a timed-out request is closed.

The plugin tells the model, in a prompt section, to ask several related questions in one call, how the kinds work, and to fall back to the built-in `pi__things__workspace__ask` when it wants to keep working while the person answers. The request type is `roam.ask.questions` (`raisedBy: "agents"`, `workerRaise: true`, `notice: false`), registered on the server so Things records it and wakes the parked call with the checked answer; its form is the plugin's page component, drawn in the transcript's request card and the Inbox.

## Install

From a checkout of this repository, install only this plugin:

```sh
pi-roam plugin install /path/to/pi-roam-plugins/packages/roam-ask
```

From GitHub, either clone the repository and run that command, or install the whole repository source and turn off the other plugins:

```sh
pi-roam plugin install git:github.com/haytham818/pi-roam-plugins
pi-roam plugin off roam.quota roam.secrets roam.todos roam.websearch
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
