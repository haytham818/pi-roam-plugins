## [0.1.0]

### Added

- First version: the `roam__ask__question__ask` tool (`roam.ask.question`'s agent form) asks a person one or more questions at once and waits for the answers, returning `{ answers }` in the questions' order.
- Question kinds `text` (written, optionally multiline), `choice` (one option) and `multi` (several options, with `min` and `max`), each choice and multi question with an optional `allowOther` written answer, and `required: false` for optional questions.
- The questionnaire request type (`roam.ask.questions`): checked on the server, answered by a person in the session, delivered to the parked tool call; a decline, expiry or timeout fails the call with the reason.
- The form on the page (transcript card and Inbox): checkboxes, radios, written fields, the "Other" field, one submit for every answer, validation of required questions, and the person's own answers once settled.
- Simplified Chinese texts.
