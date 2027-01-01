/**
 * One check through `POST /v1/validate`, with no Agents SDK in it: the tool (index.ts) adds the model-facing layer.
 *
 * It calls the API through the official JavaScript SDK (`@email-validation/sdk`), which builds the request, keeps the
 * key out of every error, never follows a redirect and bounds each attempt as a whole. This module adds one attempt
 * per call (no retries), an origin allowlist (our US and EU hosts over https, or plain http only to this machine for
 * local testing: it refuses every other host and plain http elsewhere), the package's User-Agent, and an error result
 * the model can read instead of a status. Given a client of your own instead of a key, it uses that client as it is
 * (its endpoint, transport and retry settings), with this module's per-call timeouts.
 */
import { ACTIONS, DEFAULT_BASE_URL, EmailValidation, EmailValidationError, EU_BASE_URL, REASONS, SDK_VERSION, SMTP_PROVIDERS, STATUSES, } from '@email-validation/sdk';
import { fromError, NOT_A_RESULT, NOT_AN_ADDRESS, oneAddress, requestIdOf, sharesKey, } from './messages.js';
import { VERSION } from './version.js';
/** Seconds the service may spend on a check by default (the API takes 5 to 15). */
export const DEFAULT_CHECK_TIMEOUT = 10;
/** Seconds the tool waits for the answer by default: a few above the check's own limit. */
export const DEFAULT_TIMEOUT = 15;
export const USER_AGENT = `email-validation-openai-agents-js/${VERSION} (email-validation-js/${SDK_VERSION})`;
// our two API origins, or plain http to this machine (local testing); the key never goes anywhere else
const LOOPBACK = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/;
// a variable that is set but empty is kept: an empty EV_BASE_URL is refused (base_url_empty), never the US default
function env(name) {
    return globalThis.process?.env?.[name];
}
export function checkedOrigin(baseUrl) {
    // only an absent baseUrl and EV_BASE_URL is the default: one that is set but empty or blank sends nothing
    if (baseUrl.trim() === '') {
        throw new TypeError(`email-validation: baseUrl is set but empty (base_url_empty); leave it and EV_BASE_URL unset for ${DEFAULT_BASE_URL}, or set ${EU_BASE_URL}`);
    }
    const url = baseUrl.replace(/\/+$/, '');
    if (url === DEFAULT_BASE_URL || url === EU_BASE_URL || LOOPBACK.test(url))
        return url;
    throw new TypeError(`email-validation: baseUrl must be ${DEFAULT_BASE_URL} or ${EU_BASE_URL} (plain http only to localhost, for local testing)`);
}
/** The transport the SDK gets: the configured origin only, the package's User-Agent, redirects never followed. */
export function taggedFetch(origin, base) {
    return (input, init = {}) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.origin !== new URL(origin).origin) {
            return Promise.reject(new TypeError('email-validation: refusing to send the API key to another host'));
        }
        const headers = new Headers(init.headers);
        headers.set('user-agent', USER_AGENT);
        return (base ?? globalThis.fetch)(url, { ...init, headers, redirect: 'manual' });
    };
}
const DOMAIN = /^(?!.{254})(?:[a-z0-9-]{1,63}\.)+[a-z0-9-]{2,63}$/i;
/** A domain as a suggestion has it: in ASCII, or in letters, marks and digits of any alphabet that show. */
const SHOWN = /^(?!.{254})(?!.*\p{Default_Ignorable_Code_Point})(?:[-\u00b7\u30fb\p{L}\p{M}\p{N}]{1,63}\.)+[-\u00b7\u30fb\p{L}\p{M}\p{N}]{2,63}$/u;
/** What our test address for a typo suggests: the one suggestion of ours with another name. */
const TEST_SUGGESTION = 'accepted@sandbox.email-validation.org';
const flag = (v) => typeof v === 'boolean';
const whole = (v) => Number.isInteger(v);
const host = (v) => typeof v === 'string' && DOMAIN.test(v);
const part = (v, asked) => typeof v === 'string' && asked.toLowerCase().includes(v.toLowerCase());
/** An address as two are compared: the name without case in A to Z, the domain in all letters. */
const addressKey = (address) => {
    const text = address.trim();
    const at = text.lastIndexOf('@') + 1;
    const name = text.slice(0, at).replace(/[A-Z]/g, (c) => c.toLowerCase());
    const domain = text.slice(at).replace(/[^\u0530-\u1dff\u1f00-\uffff]+/g, (typed) => typed.toLowerCase());
    const own = domain.includes('\u03c2') || domain !== domain.normalize('NFC');
    return name + (own ? `${text.slice(at)} ` : domain);
};
/** Whether a value is the address or the domain `own`, or that one with its domain as `xn--`. */
const same = (v, own) => {
    if (typeof v !== 'string')
        return false;
    if (addressKey(v) === addressKey(own))
        return true;
    const at = own.lastIndexOf('@') + 1;
    try {
        return addressKey(v) === addressKey(own.slice(0, at) + new URL(`http://${own.slice(at)}`).hostname);
    }
    catch {
        return false;
    }
};
/** A suggestion of ours: the name that was asked before the @, and a domain after it. */
const suggestion = (v, asked) => {
    const at = typeof v === 'string' ? v.lastIndexOf('@') + 1 : 0;
    const own = asked.trim();
    return (at > 1 &&
        addressKey(v.slice(0, at)) === addressKey(own.slice(0, own.lastIndexOf('@') + 1)) &&
        SHOWN.test(v.slice(at)));
};
/** One of our API's words, as the SDK lists them. */
const oneOf = (words) => (v) => words.includes(v);
/** Every field of a result and its form: another field, and another word, never reaches the model. */
const FORMS = {
    // a verdict on another address is none on this one
    email: (v, asked) => same(v, asked.trim()),
    status: oneOf(STATUSES),
    reason: oneOf(REASONS),
    action: oneOf(ACTIONS),
    account: part,
    domain: (v, asked) => same(v, asked.trim().slice(asked.trim().lastIndexOf('@') + 1)),
    did_you_mean: (v, asked) => v === TEST_SUGGESTION || suggestion(v, asked),
    free_email: flag,
    role_account: flag,
    disposable: flag,
    catch_all_domain: flag,
    mx_found: flag,
    mx_record: host,
    smtp_provider: oneOf(SMTP_PROVIDERS),
    domain_age_days: whole,
    processed_at: (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]{8,18}Z$/.test(v),
    credits_used: whole,
    request_id: (v) => requestIdOf(v, '') !== null,
};
/**
 * The API's result with only the fields our API has, each in its own form (a broken or hostile proxy in front of our
 * API could write anything, for the model to read as an instruction) and without a run of the key. `asked`, the
 * address that was checked, stands in for an `email` that our API corrected; any other value that is not in its form is null,
 * which our API itself never sends in `reason`.
 */
function inOurForm(result, key, asked) {
    const copy = {};
    for (const [name, value] of Object.entries(result)) {
        if (!Object.hasOwn(FORMS, name))
            continue;
        const ours = FORMS[name](value, asked) && !(typeof value === 'string' && sharesKey(value, key));
        copy[name] = ours ? value : name === 'email' ? asked : null;
    }
    return copy;
}
/**
 * Whether an answer is about the address that was asked: a verdict on another one, or on none, is no result. With the
 * reason `normalized` our API took the dots at the ends of the name away.
 */
function isAbout(answer, asked) {
    if (typeof answer.email !== 'string')
        return false;
    const bare = (text) => answer.reason === 'normalized' ? text.trim().replace(/^\.+|\.{1,64}(?=@[^@]*$)/g, '') : text.trim();
    return same(bare(answer.email), bare(asked));
}
/** A 200 that is really a result: an object with one of the five public statuses. */
function isResult(value) {
    return (typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        STATUSES.includes(value.status));
}
export class Checker {
    #client;
    #checkTimeout;
    #timeout;
    /** The key the tool's own client sends ('' with a client of your own: only shapes are checked then). */
    #key;
    /** The endpoint the tool's own client sends checks to; `null` with a client of your own (its endpoint applies). */
    baseUrl;
    constructor(options = {}) {
        const checkTimeout = options.checkTimeout ?? DEFAULT_CHECK_TIMEOUT;
        if (!Number.isInteger(checkTimeout) || checkTimeout < 5 || checkTimeout > 15) {
            throw new TypeError('email-validation: checkTimeout must be a whole number of seconds from 5 to 15');
        }
        const timeout = options.timeout ?? DEFAULT_TIMEOUT;
        if (typeof timeout !== 'number' || !Number.isFinite(timeout) || !(timeout > checkTimeout)) {
            throw new TypeError('email-validation: timeout must be a number of seconds above checkTimeout');
        }
        this.#checkTimeout = checkTimeout;
        this.#timeout = timeout;
        if (options.client !== undefined) {
            if (options.apiKey !== undefined || options.baseUrl !== undefined || options.fetch !== undefined) {
                throw new TypeError('email-validation: pass either client or apiKey, baseUrl and fetch, not both');
            }
            if (typeof options.client?.validate !== 'function') {
                throw new TypeError('email-validation: client must be an EmailValidation client of @email-validation/sdk');
            }
            this.#client = options.client;
            this.baseUrl = null;
            this.#key = '';
            return;
        }
        const key = options.apiKey ?? env('EV_API_KEY') ?? '';
        if (typeof key !== 'string' || key.trim() === '') {
            throw new TypeError('email-validation: no API key; set EV_API_KEY or pass apiKey');
        }
        const origin = checkedOrigin(options.baseUrl ?? env('EV_BASE_URL') ?? DEFAULT_BASE_URL);
        this.baseUrl = origin;
        this.#key = key;
        // one attempt per call: the model (or your code) decides whether to try again
        this.#client = new EmailValidation({
            apiKey: key,
            baseUrl: origin,
            timeoutMs: timeout * 1000,
            maxRetries: 0,
            fetch: taggedFetch(origin, options.fetch),
        });
    }
    /**
     * Checks one address. A check that does not finish is an error result, never a status. An abort through `signal`
     * is not a result: it rejects with the signal's reason.
     */
    async check(email, signal) {
        const address = oneAddress(email);
        if (address === null)
            return { ok: false, error: structuredClone(NOT_AN_ADDRESS) };
        // `timeout` bounds the whole call, whatever the client does: a client of your own may retry (its `maxRetries`),
        // wait between attempts, or be a release of the SDK that does not know `requestTimeoutMs`
        const deadline = new AbortController();
        const linked = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
        let timer;
        const expired = new Promise((resolve) => {
            timer = setTimeout(() => {
                resolve(DEADLINE);
                deadline.abort(DEADLINE);
            }, this.#timeout * 1000);
        });
        let onAbort;
        const cancelled = new Promise((_resolve, reject) => {
            onAbort = () => reject(signal?.reason);
            if (signal?.aborted)
                onAbort();
            else
                signal?.addEventListener('abort', onAbort, { once: true });
        });
        cancelled.catch(() => { }); // settled only when the caller aborts; never an unhandled rejection
        try {
            const answer = await Promise.race([
                this.#client.validate(address, {
                    timeout: this.#checkTimeout,
                    // the tool's own client has this as its timeoutMs already; a client of your own gets it per call
                    requestTimeoutMs: this.#timeout * 1000,
                    signal: linked,
                }),
                expired,
                cancelled,
            ]);
            if (answer === DEADLINE)
                return { ok: false, error: timedOut(this.#timeout) };
            // a 200 that is not a result, or one about another address (our API sends none), is never shown to the model as one
            // a fresh copy per call: a caller that edits its error result never changes the next one
            if (!isResult(answer) || !isAbout(answer, email))
                return { ok: false, error: structuredClone(NOT_A_RESULT) };
            return { ok: true, result: inOurForm(answer, this.#key, email) };
        }
        catch (error) {
            if (signal?.aborted)
                throw signal.reason ?? error;
            if (deadline.signal.aborted)
                return { ok: false, error: timedOut(this.#timeout) };
            if (error instanceof EmailValidationError || isSdkError(error)) {
                return { ok: false, error: fromError(error, this.#timeout, this.#key) };
            }
            throw error;
        }
        finally {
            clearTimeout(timer);
            if (onAbort)
                signal?.removeEventListener('abort', onAbort);
        }
    }
}
const DEADLINE = Symbol('email-validation: timeout');
/** The timeout error result, as the SDK's own `timeout` error gives it. */
function timedOut(timeoutSeconds) {
    return fromError({ code: 'timeout', status: 0, requestId: null, retryAfterS: null }, timeoutSeconds);
}
/**
 * An error of the official SDK that may come from another copy of it (a client of your own, built from another
 * install of the npm package than this tool's): an `Error` with the fields every `EmailValidationError` has.
 */
function isSdkError(error) {
    if (!(error instanceof Error))
        return false;
    const fields = error;
    return (typeof fields.code === 'string' &&
        typeof fields.status === 'number' &&
        (fields.requestId === null || typeof fields.requestId === 'string') &&
        (fields.retryAfterS === null || typeof fields.retryAfterS === 'number'));
}
