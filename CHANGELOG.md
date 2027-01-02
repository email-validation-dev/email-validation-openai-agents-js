# Changelog

All notable changes to the OpenAI Agents SDK tool. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package uses [Semantic Versioning](https://semver.org/).

## [1.1.10] - 2027-01-02

- Security fixes. Please update to 1.1.10.

## [1.1.9] - 2027-01-01

- An answer about another address than the one that was asked is no result: the check ends with the error
  `unexpected_response`, and nothing is remembered. Before, its verdict was told for the address that was asked. Our
  API does not send such an answer.
- A suggested address (`did_you_mean`) may have a domain in any alphabet, such as `bücher.example`. Please update to
  1.1.9.

## [1.1.8] - 2027-01-01

- The instructions in the download now install the package from npm. No change in the code. Please update to
  1.1.8.

## [1.1.7] - 2026-12-31

- Security fixes. Please update to 1.1.7.

## [1.1.6] - 2026-12-30

- A few types are written on fewer lines. The code is the same: nothing to do if you have 1.1.5.

## [1.1.5] - 2026-12-30

- Security fixes. Please update to 1.1.5.

## [1.1.4] - 2026-12-29

- Works with `@openai/agents` 0.24 and 0.25 too, as well as 0.23.2 or a later 0.23.x. Nothing else changes.

## [1.1.3] - 2026-12-26

- A check without an answer, or with one that cannot be read, has `can_retry` false: it may have used a credit.
- The message tells the model not to repeat such a check by itself.

## [1.1.2] - 2026-12-26

- Security fixes. Please update to 1.1.2.

## [1.1.1] - 2026-12-25

- Security fixes. Please update to 1.1.1.
- Any field but `email` and `status` can be null now, `reason` too: for a value that our API does not send.

## [1.1.0] - 2026-12-19

### Security

- Security fixes. Please update to 1.1.0. An `EV_BASE_URL` that is set but empty or blank is now refused: unset it or
  give an endpoint.

## [1.0.1] - 2026-12-16

### Security

- Security fixes. Now needs `@openai/agents` 0.23.2 or a later 0.23.x: `npm install @openai/agents@0.23`.

## [1.0.0] - 2026-12-05

### Added

- `emailValidationTool()`: an OpenAI Agents SDK function tool (`tool()` from `@openai/agents` 0.21.x to 0.23.x) named
  `validate_email` that checks one address with `POST /v1/validate` through the official JavaScript SDK and returns
  the API's result (five statuses, reason, action, details), which the model gets as JSON; `validateEmailTool`, the
  same tool ready-made, reading `EV_API_KEY` and `EV_BASE_URL` at its first call.
- A description and a strict one-argument JSON Schema written for the model: when to call it, what each status means,
  and that `unknown` is not `invalid` (the same words as our Vercel AI SDK and Mastra tools).
- Error results the model can read (an `error` object with no status, returned rather than thrown), also for bad
  arguments from the model and for a missing configuration (`not_configured`); one attempt per call and no retries
  with the tool's own client; `checkTimeout` (default 10 s) and `timeout` (default 15 s, bounding the whole call); the
  key from `EV_API_KEY` or `apiKey`, the endpoint from `EV_BASE_URL` or `baseUrl` (US or EU only), or a client of your
  own (`client`, which keeps its own retry setting); the Agents SDK's approval (`needsApproval`).
