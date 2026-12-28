/**
 * An OpenAI Agents SDK (TypeScript) tool that validates email addresses with the email-validation.org API.
 *
 *   import { Agent, run } from '@openai/agents';
 *   import { emailValidationTool } from '@email-validation/openai-agents';
 *
 *   const validateEmail = emailValidationTool(); // reads EV_API_KEY now: without it, a TypeError before any model call
 *   const agent = new Agent({ name: 'Signup assistant', tools: [validateEmail] });
 *   const result = await run(agent, 'Is accepted@sandbox.email-validation.org a real address?');
 *
 * The tool is a plain function tool (`tool()` from `@openai/agents`, a peer dependency), so it works wherever the
 * Agents SDK's function tools do: an `Agent`'s `tools`, a `Runner`, handoffs, or `invoke` from your own code.
 */
import type { ValidationResult } from '@email-validation/sdk';
import { type FunctionTool, type RunContext } from '@openai/agents';
import { type CheckerOptions } from './checker.ts';
import { ARGS_SCHEMA, type ToolErrorResult } from './messages.ts';
export { DEFAULT_BASE_URL, EU_BASE_URL, STATUSES, type ValidationResult } from '@email-validation/sdk';
export { DEFAULT_CHECK_TIMEOUT, DEFAULT_TIMEOUT, USER_AGENT, type ValidatingClient } from './checker.ts';
export { ARGS_SCHEMA, DESCRIPTION, TOOL_NAME, type ToolErrorDetail, type ToolErrorResult } from './messages.ts';
export { VERSION } from './version.ts';
/** Whether a call needs a person's approval first: `true`, or a function of the run, the input and the call's id. */
export type EmailValidationApproval = boolean | ((runContext: RunContext<unknown>, input: unknown, callId?: string) => Promise<boolean>);
export interface EmailValidationToolOptions extends CheckerOptions {
    /** The tool's description for the model (default: when to call it and what each status means). */
    description?: string | undefined;
    /**
     * The Agents SDK's human-in-the-loop approval (`needsApproval` of `tool()`; default `false`): when it says yes, the
     * run stops with an interruption before anything is sent, until your code approves or rejects the call.
     */
    needsApproval?: EmailValidationApproval | undefined;
}
/** The tool's argument: the one address to check. */
export interface ValidateEmailInput {
    email: string;
}
/** What the tool returns: the API's result, or an error result (an `error` object and no status). */
export type EmailValidationOutput = ValidationResult | ToolErrorResult;
/**
 * The tool's type: an Agents SDK function tool named `validate_email`. Its `invoke` returns the tool's output, or, if
 * something other than an API answer throws inside the tool, the Agents SDK's own fixed error text (a string).
 */
export type EmailValidationTool = FunctionTool<unknown, typeof ARGS_SCHEMA, EmailValidationOutput>;
/** Whether an output is an error result (the check did not finish) rather than the API's result. */
export declare function isErrorResult(output: unknown): output is ToolErrorResult;
/**
 * Validates one email address with the email-validation.org API: an Agents SDK function tool named `validate_email`
 * ({@link TOOL_NAME}) for an `Agent`'s `tools`.
 *
 * The API key comes from `apiKey` or the `EV_API_KEY` environment variable, the endpoint from `baseUrl` or
 * `EV_BASE_URL` (default the US endpoint; `EU_BASE_URL` for EU data residency, the same key works); or pass `client`,
 * an `EmailValidation` client of `@email-validation/sdk`, used with its own settings. Without a usable key or endpoint
 * it throws a `TypeError` at once. `checkTimeout` (5 to 15 seconds, default 10) is the time the service may spend on a
 * check; `timeout` (default 15) is how long the tool waits for the whole answer, also with a client of your own. With
 * the tool's own client each call is one attempt: nothing is retried (a client of your own retries as it is
 * configured, within `timeout`).
 *
 * The tool returns the API's result (the model gets it as JSON), or, when the check does not finish, an error result
 * `{ error: { code, message, … } }` with no status. It is returned, not thrown, so the run goes on and the model can
 * tell the user. An abort through the run's signal is not a result: the call rejects with the signal's reason.
 */
export declare function emailValidationTool(options?: EmailValidationToolOptions): EmailValidationTool;
/**
 * The tool ready-made, for `tools: [validateEmailTool]`: {@link emailValidationTool} with its defaults, reading
 * `EV_API_KEY` and `EV_BASE_URL` at its first call (not at import, so an app may load its environment after the
 * import) and keeping that configuration from then on. Called with no usable key or endpoint, it sends nothing and
 * returns an error result with the code `not_configured`, which the model reads as a failed check. So a missing key
 * shows only at the first call, after the run has already sent the prompt to the model (and traced it); build the
 * tool with {@link emailValidationTool} at startup to be refused before any model call.
 */
export declare const validateEmailTool: EmailValidationTool;
