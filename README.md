# email-validation.org tool for the OpenAI Agents SDK (TypeScript)

`@email-validation/openai-agents` is a tool for the [OpenAI Agents SDK for
TypeScript](https://openai.github.io/openai-agents-js/) (the `@openai/agents` package) that lets an agent check whether
an email address can receive mail, with the [email-validation.org](https://email-validation.org/) API. One address per
call, built with the Agents SDK's own `tool()` helper, so it works anywhere the SDK's function tools do: an `Agent`'s
`tools`, `run()` or a `Runner`, streamed runs, or `invoke` from your own code.

The tool returns the API's result: one of five statuses (`valid`, `invalid`, `catch_all`, `unknown`, `disposable`),
the `reason`, the recommended `action` and the details (`did_you_mean`, `free_email`, `role_account`, …). Its
description tells the model when to call it, what each status means and that `unknown` is not `invalid`. When a check
does not finish (a wrong key, no credits, a timeout), the tool returns an error result instead of throwing, so the run
goes on and the model can tell the user; `isErrorResult(output)` tells the two apart in your code.

The guide: https://email-validation.org/docs/guides/openai-agents-js/

## Install

```bash
npm install @email-validation/openai-agents @openai/agents zod
```

`@openai/agents` (0.23.2 or a later 0.23.x) is a peer dependency: your app brings it (and with it `zod` 4, its own peer
dependency; this tool does not use `zod`). npm installs the official JavaScript SDK (`@email-validation/sdk`) with the
tool. Node.js 24 or later; ESM only, with its TypeScript types.

Create an API key on the [API keys page](https://email-validation.org/app/api-keys/) (the default "Validate
addresses" permission is enough) and set it in the environment as `EV_API_KEY`, never in code.

## Quick start

Try the tool on its own, the way the Agents SDK calls it (`invoke` takes the run's context and the model's arguments
as JSON text):

```js
import { RunContext } from '@openai/agents';
import { emailValidationTool, isErrorResult } from '@email-validation/openai-agents';

const validateEmail = emailValidationTool(); // reads EV_API_KEY; without a usable key it throws a TypeError here
const result = await validateEmail.invoke(
  new RunContext(),
  JSON.stringify({ email: 'accepted@sandbox.email-validation.org' }),
);
if (typeof result === 'string' || isErrorResult(result)) console.log('not checked:', result);
else console.log(result.status, result.reason);
```

This prints `valid accepted`. Addresses on `sandbox.email-validation.org` are free test addresses:
`<reason>@sandbox.email-validation.org` answers that reason (for example `no_mailbox@…` is `invalid`, `timeout@…` is
`unknown`), so you can try every status without spending credits.

## With an agent

```js
import { Agent, run } from '@openai/agents';
import { emailValidationTool } from '@email-validation/openai-agents';

// built at startup: without a usable EV_API_KEY or EV_BASE_URL this throws a TypeError, before any model call
const validateEmail = emailValidationTool();
const agent = new Agent({
  name: 'Signup assistant',
  instructions: 'Before you accept an email address, check it with validate_email and tell the user what you found.',
  tools: [validateEmail],
});
const result = await run(agent, 'Is accepted@sandbox.email-validation.org a real address?');
console.log(result.finalOutput);
```

Build the tool when your app starts, as above: a missing key stops the app there, before a prompt reaches the model.
`validateEmailTool` is the same tool ready-made, for an app that loads its environment after its imports: it reads
`EV_API_KEY` at its first call instead.

## Options

`emailValidationTool(options)` takes:

| Option | Default | |
|---|---|---|
| `apiKey` | the `EV_API_KEY` environment variable | your key; missing, the tool refuses to build (`TypeError`) |
| `baseUrl` | `EV_BASE_URL`, else `https://api.email-validation.org` | `EU_BASE_URL` (`https://api-eu.email-validation.org`) for EU data residency; the same key works; set but empty or blank (`EV_BASE_URL=`), the tool refuses to build (`base_url_empty`), never the US default |
| `client` | none | an `EmailValidation` client of `@email-validation/sdk`, used as it is, instead of `apiKey`, `baseUrl` and `fetch` |
| `checkTimeout` | `10` | seconds the service may spend on a check (a whole number from 5 to 15) |
| `timeout` | `15` | seconds the tool waits for the whole answer; must be above `checkTimeout` |
| `fetch` | the global `fetch` | replaces the HTTP transport (a proxy, or a test's stub) |
| `description` | when to call it and what each status means | the tool's description for the model |
| `needsApproval` | `false` | the Agents SDK's approval before each call |

## Credits and privacy

Each completed check uses one credit of the account whose key the tool uses; `unknown` results, malformed addresses
and the sandbox test addresses are free. One attempt per call, no retries, no cache. The tool logs nothing, and the key
is never in a result, an error text or a trace. The Agents SDK's tracing records each tool call's input and output,
which here include the address: to keep them out of traces, use `new Runner({ traceIncludeSensitiveData: false })`,
or turn tracing off with `new Runner({ tracingDisabled: true })` or `setTracingDisabled(true)`.

## Licence

MIT: see [LICENSE](LICENSE) (copyright Email Validation LLC).
