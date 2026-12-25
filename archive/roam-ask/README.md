# Roam Ask

Ask people in a session one or more questions at once, and get their answers back in the agent's tool call. It extends the built-in `ask` tool (one question, one answer, a receipt returned at once) with a questionnaire: several questions in one request, multi-select choices, and written answers — for a single choice, for several, or as the answer itself. The tool waits for the answers instead of starting another turn for them.

> **Archived**: Roam Ask is no longer an active plugin; pi-continuo now provides a better version of its questionnaire features. This copy is kept under `archive/roam-ask` for reference only, and it is not part of this repository's npm workspaces, typecheck, tests, releases or plugin loading.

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

This plugin is archived and is not installed as an active plugin. Its former install path was `packages/roam-ask`; the archived copy is at `archive/roam-ask`. Use pi-continuo for the current version of this functionality.

## Develop

The archived plugin is kept for reference only and is no longer part of the repository's active workspaces, typecheck, tests or releases.
