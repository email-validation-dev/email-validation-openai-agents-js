import { tool } from '@openai/agents';
import { Checker } from './checker.js';
import { ARGS_SCHEMA, DESCRIPTION, INVALID_ARGUMENTS, NOT_CONFIGURED, TOOL_NAME, } from './messages.js';
export { DEFAULT_BASE_URL, EU_BASE_URL, STATUSES } from '@email-validation/sdk';
export { DEFAULT_CHECK_TIMEOUT, DEFAULT_TIMEOUT, USER_AGENT } from './checker.js';
export { ARGS_SCHEMA, DESCRIPTION, TOOL_NAME } from './messages.js';
export { VERSION } from './version.js';
/** Whether an output is an error result (the check did not finish) rather than the API's result. */
export function isErrorResult(output) {
    return (typeof output === 'object' &&
        output !== null &&
        'error' in output &&
        !('status' in output) &&
        typeof output.error === 'object' &&
        output.error !== null);
}
function build(checker, description, needsApproval) {
    return tool({
        name: TOOL_NAME,
        description,
        // a JSON Schema in strict mode: the model is held to it, and the Agents SDK parses the arguments as JSON without
        // validating them, so `execute` checks them (a schema library's error would quote the arguments, an address)
        parameters: structuredClone(ARGS_SCHEMA),
        strict: true,
        ...(needsApproval === undefined ? {} : { needsApproval }),
        async execute(input, _runContext, details) {
            const email = input?.email;
            // error results are fresh copies, so an app that edits one in place never changes the next
            if (typeof email !== 'string')
                return structuredClone(INVALID_ARGUMENTS);
            const configured = checker();
            if (configured === null)
                return structuredClone(NOT_CONFIGURED);
            const outcome = await configured.check(email, details?.signal);
            return outcome.ok ? outcome.result : structuredClone(outcome.error);
        },
    });
}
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
export function emailValidationTool(options = {}) {
    const { description, needsApproval, ...checkerOptions } = options;
    // the key lives only inside this checker (a private field), never on the tool object
    const checker = new Checker(checkerOptions);
    return build(() => checker, description ?? DESCRIPTION, needsApproval);
}
let shared = null;
/**
 * The tool ready-made, for `tools: [validateEmailTool]`: {@link emailValidationTool} with its defaults, reading
 * `EV_API_KEY` and `EV_BASE_URL` at its first call (not at import, so an app may load its environment after the
 * import) and keeping that configuration from then on. Called with no usable key or endpoint, it sends nothing and
 * returns an error result with the code `not_configured`, which the model reads as a failed check. So a missing key
 * shows only at the first call, after the run has already sent the prompt to the model (and traced it); build the
 * tool with {@link emailValidationTool} at startup to be refused before any model call.
 */
export const validateEmailTool = build(() => {
    if (shared === null) {
        try {
            shared = new Checker();
        }
        catch {
            return null;
        }
    }
    return shared;
}, DESCRIPTION, undefined);
