import { checkHeaders, resolveConfig } from './config.js';
import type { ApiKind, ClientOptions, ResolvedConfig } from './config.js';
import {
  EmpowSecApiError,
  EmpowSecConfigError,
  EmpowSecConnectionError,
  EmpowSecError,
  EmpowSecTimeoutError,
  createApiError,
  parseRetryAfter,
} from './errors.js';
import { operationInfo } from './generated/operations.js';
import type { OperationId, OperationInfo } from './generated/operations.js';
import type { CompanyTokenResponse, PartnerTokenResponse } from './generated/models.js';
import type { OperationResponse, RequestOptions } from './types.js';
import { VERSION } from './version.js';

/** Arguments of one operation call. */
export interface CallArgs {
  path?: Record<string, string | number>;
  query?: object | undefined;
  body?: unknown;
  options?: RequestOptions | undefined;
}

/** A successful response read as bytes (see `Transport.callRaw`). */
export interface RawResponse {
  /** The response body exactly as received (after any transfer decoding by `fetch`). */
  bytes: Uint8Array;
  /** Response headers. */
  headers: Headers;
}

/** Options of an explicit token request. */
export interface TokenRequestOptions extends RequestOptions {
  /** Scopes to request (default: the client's `scopes` option, else all scopes of the OAuth client). */
  scopes?: string | string[];
}

interface CachedToken {
  accessToken: string;
  /** Epoch milliseconds after which the token is no longer used. */
  refreshAt: number;
}

const TOKEN_REFRESH_MARGIN_MS = 60_000;
const BACKOFF_BASE_MS = 500;
const BACKOFF_CAP_MS = 8_000;
const idempotentMethods = new Set(['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS']);

const tokenOperation: Record<ApiKind, 'partnerIssueToken' | 'companyIssueToken'> = {
  partner: 'partnerIssueToken',
  company: 'companyIssueToken',
};

/** A successful attempt. */
interface SuccessOutcome {
  body: unknown;
  headers: Headers;
}

/** A failed attempt that may be retried. */
class RetryableFailure {
  constructor(
    readonly error: EmpowSecError,
    readonly retryAfterSeconds: number | undefined,
  ) {}
}

function isNode(): boolean {
  const proc = (globalThis as { process?: { versions?: { node?: string } } }).process;
  return typeof proc?.versions?.node === 'string';
}

function abortReason(signal: AbortSignal): unknown {
  const reason: unknown = signal.reason;
  if (reason !== undefined) return reason;
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  /* eslint-disable @typescript-eslint/prefer-promise-reject-errors -- rejects with the caller's own abort reason */
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortReason(signal));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortReason(signal as AbortSignal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
  /* eslint-enable @typescript-eslint/prefer-promise-reject-errors */
}

/** Exponential backoff with jitter for retry number `attempt` (0-based). */
export function backoffDelayMs(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** attempt);
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}

function serializeQuery(query: object | undefined): string {
  if (query === undefined || query === null) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query as Record<string, unknown>)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, String(item));
    } else if (value instanceof Date) {
      params.append(key, value.toISOString().slice(0, 10));
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      params.append(key, String(value));
    } else {
      throw new EmpowSecError(`Query parameter ${key} must be a string, number or boolean.`);
    }
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

function fillPath(template: string, values: Record<string, string | number> | undefined): string {
  return template.replace(/\{([^}]+)\}/g, (_match, name: string) => {
    const value = values?.[name];
    if (value === undefined || value === null || String(value) === '') {
      throw new EmpowSecError(`Missing path parameter: ${name}.`);
    }
    return encodeURIComponent(String(value));
  });
}

async function readBytes(response: Response): Promise<Uint8Array> {
  return new Uint8Array(await response.arrayBuffer());
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text.length > 2000 ? `${text.slice(0, 2000)}...` : text;
  }
}

/** Sends the requests of one client: authentication, retries, timeouts, errors. */
export class Transport {
  readonly api: ApiKind;
  private readonly config: ResolvedConfig;
  private token: CachedToken | undefined;
  private tokenPromise: Promise<CachedToken> | undefined;

  constructor(api: ApiKind, options: ClientOptions = {}) {
    this.api = api;
    this.config = resolveConfig(api, options);
  }

  /** The base URL requests are sent to. */
  get baseUrl(): string {
    return this.config.baseUrl;
  }

  /** `apiKey` or `oauth`. */
  get authMode(): 'apiKey' | 'oauth' {
    return this.config.credentials.kind;
  }

  /** Calls one operation of the spec and returns its parsed JSON response. */
  async call<K extends OperationId>(id: K, args: CallArgs = {}): Promise<OperationResponse<K>> {
    const { info, path, url } = this.target(id, args);
    const result = await this.execute(info, path, url, args.body, args.options ?? {}, info.authenticated);
    return result.body as OperationResponse<K>;
  }

  /**
   * Calls one operation and returns the success body as bytes, unparsed, with the response headers
   * (file downloads). Error responses are handled like those of `call`.
   */
  async callRaw(id: OperationId, args: CallArgs = {}): Promise<RawResponse> {
    const { info, path, url } = this.target(id, args);
    const result = await this.execute(
      info,
      path,
      url,
      args.body,
      args.options ?? {},
      info.authenticated,
      false,
      true,
    );
    return { bytes: result.body as Uint8Array, headers: result.headers };
  }

  private target(id: OperationId, args: CallArgs): { info: OperationInfo; path: string; url: string } {
    const info: OperationInfo = operationInfo[id];
    if (info.api !== this.api) {
      throw new EmpowSecConfigError(`${id} belongs to the ${info.api} API.`);
    }
    const path = fillPath(info.path, args.path);
    return { info, path, url: `${this.config.baseUrl}${path}${serializeQuery(args.query)}` };
  }

  /**
   * Requests a new OAuth access token with the configured client ID and secret and caches it for
   * the following requests.
   */
  async issueToken(options: TokenRequestOptions = {}): Promise<PartnerTokenResponse | CompanyTokenResponse> {
    const credentials = this.config.credentials;
    if (credentials.kind !== 'oauth') {
      throw new EmpowSecConfigError('issueToken needs clientId and clientSecret (OAuth client credentials).');
    }
    const scope = Array.isArray(options.scopes) ? options.scopes.join(' ') : options.scopes;
    const body: Record<string, string> = {
      grant_type: 'client_credentials',
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
    };
    const requested = scope ?? credentials.scope;
    if (requested !== undefined && requested.trim() !== '') body.scope = requested.trim();

    const info = operationInfo[tokenOperation[this.api]];
    const url = `${this.config.baseUrl}${info.path}`;
    const response = (await this.execute(info, info.path, url, body, options, false, true)).body as
      PartnerTokenResponse | CompanyTokenResponse;
    if (typeof response?.access_token !== 'string' || response.access_token === '') {
      throw new EmpowSecError('The token endpoint returned no access token.');
    }
    const lifetimeMs = (typeof response.expires_in === 'number' ? response.expires_in : 3600) * 1000;
    this.token = {
      accessToken: response.access_token,
      refreshAt: Date.now() + Math.max(0, lifetimeMs - TOKEN_REFRESH_MARGIN_MS),
    };
    return response;
  }

  private async accessToken(signal: AbortSignal | undefined): Promise<string> {
    if (this.token !== undefined && Date.now() < this.token.refreshAt) return this.token.accessToken;
    if (this.tokenPromise === undefined) {
      // One token request at a time; concurrent calls wait for the same promise.
      this.tokenPromise = this.issueToken(signal === undefined ? {} : { signal })
        .then(() => this.token as CachedToken)
        .finally(() => {
          this.tokenPromise = undefined;
        });
    }
    return (await this.tokenPromise).accessToken;
  }

  private async authHeaders(
    authenticated: boolean,
    signal: AbortSignal | undefined,
  ): Promise<Record<string, string>> {
    if (!authenticated) return {};
    const credentials = this.config.credentials;
    if (credentials.kind === 'apiKey') {
      return credentials.header === 'x-api-key'
        ? { 'X-API-Key': credentials.apiKey }
        : { Authorization: `Bearer ${credentials.apiKey}` };
    }
    return { Authorization: `Bearer ${await this.accessToken(signal)}` };
  }

  /** Replaces every configured secret in `text`. */
  redact(text: string): string {
    const secrets: string[] = [];
    const credentials = this.config.credentials;
    if (credentials.kind === 'apiKey') secrets.push(credentials.apiKey);
    else secrets.push(credentials.clientSecret);
    if (this.token !== undefined) secrets.push(this.token.accessToken);
    let out = text;
    for (const secret of secrets) {
      if (secret.length >= 6) out = out.split(secret).join('[REDACTED]');
    }
    return out;
  }

  private log(line: string): void {
    if (this.config.debug !== undefined) this.config.debug(this.redact(line));
  }

  private buildHeaders(extra: Record<string, string> | undefined, hasBody: boolean): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (hasBody) headers['Content-Type'] = 'application/json';
    if (isNode()) headers['User-Agent'] = `empowsec-js/${VERSION}`;
    return { ...headers, ...this.config.headers, ...checkHeaders(extra) };
  }

  private async execute(
    info: OperationInfo,
    path: string,
    url: string,
    body: unknown,
    options: RequestOptions,
    authenticated: boolean,
    isTokenRequest = false,
    raw = false,
  ): Promise<SuccessOutcome> {
    const maxRetries = options.maxRetries ?? this.config.maxRetries;
    const timeoutMs = options.timeoutMs ?? this.config.timeoutMs;
    const signal = options.signal;
    const retrySafe = isTokenRequest || idempotentMethods.has(info.method);
    const hasBody = body !== undefined;
    const baseHeaders = this.buildHeaders(options.headers, hasBody);
    const payload = hasBody ? JSON.stringify(body) : undefined;
    let refreshedAfter401 = false;

    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw abortReason(signal);
      const headers = { ...baseHeaders, ...(await this.authHeaders(authenticated, signal)) };
      const outcome = await this.attempt(info, path, url, headers, payload, timeoutMs, signal, attempt, raw);

      if (!(outcome instanceof RetryableFailure) && !(outcome instanceof EmpowSecApiError)) {
        return outcome;
      }

      // An expired or revoked OAuth access token: get a new one and repeat the request once.
      if (
        outcome instanceof EmpowSecApiError &&
        outcome.status === 401 &&
        authenticated &&
        this.config.credentials.kind === 'oauth' &&
        !refreshedAfter401
      ) {
        refreshedAfter401 = true;
        this.token = undefined;
        attempt--;
        continue;
      }

      if (!(outcome instanceof RetryableFailure)) throw outcome;
      const error = outcome.error;
      const retryable =
        (error instanceof EmpowSecApiError && error.status === 429) ||
        (retrySafe &&
          (error instanceof EmpowSecConnectionError ||
            (error instanceof EmpowSecApiError && (error.status === 408 || error.status >= 500))));
      if (!retryable || attempt >= maxRetries) throw error;

      const delayMs =
        outcome.retryAfterSeconds !== undefined
          ? Math.ceil(outcome.retryAfterSeconds * 1000)
          : backoffDelayMs(attempt);
      if (delayMs > this.config.maxRetryDelayMs) throw error;
      this.log(`[empowsec] retry ${attempt + 1}/${maxRetries} in ${delayMs} ms after ${error.message}`);
      await sleep(delayMs, signal);
    }
  }

  /** One attempt: the success body (parsed, or bytes when `raw`), an API error, or a retryable failure. */
  private async attempt(
    info: OperationInfo,
    path: string,
    url: string,
    headers: Record<string, string>,
    payload: string | undefined,
    timeoutMs: number,
    signal: AbortSignal | undefined,
    attempt: number,
    raw: boolean,
  ): Promise<SuccessOutcome | EmpowSecApiError | RetryableFailure> {
    const controller = new AbortController();
    let timedOut = false;
    if (signal?.aborted) throw abortReason(signal);
    const onAbort = (): void => controller.abort(signal?.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : undefined;
    const started = Date.now();
    this.log(
      `[empowsec] --> ${info.method} ${url} (attempt ${attempt + 1}) ${JSON.stringify(redactHeaders(headers))}`,
    );

    try {
      let response: Response;
      let parsed: unknown;
      try {
        // Redirects are not followed, so credentials are never sent to another address.
        const init: RequestInit = {
          method: info.method,
          headers,
          signal: controller.signal,
          redirect: 'manual',
        };
        if (payload !== undefined) init.body = payload;
        response = await this.config.fetch(url, init);
        parsed = raw && response.ok ? await readBytes(response) : await readBody(response);
      } catch (cause) {
        if (signal?.aborted) throw abortReason(signal);
        if (timedOut) {
          return new RetryableFailure(
            new EmpowSecTimeoutError(`${info.method} ${path} timed out after ${timeoutMs} ms.`),
            undefined,
          );
        }
        const detail = cause instanceof Error ? cause.message : String(cause);
        return new RetryableFailure(
          new EmpowSecConnectionError(this.redact(`${info.method} ${path} failed: ${detail}`), { cause }),
          undefined,
        );
      }
      this.log(`[empowsec] <-- ${response.status} ${info.method} ${path} (${Date.now() - started} ms)`);

      if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
        throw new EmpowSecError(
          `${info.method} ${path} answered with a redirect (HTTP ${response.status}); check baseUrl.`,
        );
      }
      if (response.ok) return { body: parsed, headers: response.headers };
      const error = createApiError({
        status: response.status,
        body: parsed,
        method: info.method,
        path,
        headers: response.headers,
        redact: (text) => this.redact(text),
      });
      if (response.status === 401) return error;
      if (response.status === 429 || response.status === 408 || response.status >= 500) {
        return new RetryableFailure(error, parseRetryAfter(response.headers.get('retry-after')));
      }
      return error;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }
}

/** Copies headers with the credential headers masked, for debug output. */
export function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    const lower = name.toLowerCase();
    if (lower === 'authorization')
      out[name] = value.startsWith('Bearer ') ? 'Bearer [REDACTED]' : '[REDACTED]';
    else if (lower === 'x-api-key') out[name] = '[REDACTED]';
    else out[name] = value;
  }
  return out;
}
