import { EmpowSecConfigError } from './errors.js';

export const DEFAULT_BASE_URL = 'https://app.empowsec.com';
export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_RETRIES = 2;
export const DEFAULT_MAX_RETRY_DELAY_MS = 60_000;

/** Options of `PartnerClient` and `CompanyClient`. */
export interface ClientOptions {
  /**
   * API key: `rsk_...` for the Partner API, `csk_...` for the Company API.
   * Falls back to the `EMPOWSEC_API_KEY` environment variable on Node.
   */
  apiKey?: string;
  /** OAuth client ID (client credentials grant). Falls back to `EMPOWSEC_CLIENT_ID`. */
  clientId?: string;
  /** OAuth client secret. Falls back to `EMPOWSEC_CLIENT_SECRET`. */
  clientSecret?: string;
  /**
   * Scopes to request for OAuth access tokens (space-separated string or array). Leave it out to
   * get all the scopes of the OAuth client.
   */
  scopes?: string | string[];
  /** Where to send API keys: `authorization` (Bearer, default) or `x-api-key`. */
  apiKeyHeader?: 'authorization' | 'x-api-key';
  /** API origin. Default `https://app.empowsec.com`; falls back to `EMPOWSEC_BASE_URL`. */
  baseUrl?: string;
  /** Time limit for each attempt in milliseconds (default 30000). */
  timeoutMs?: number;
  /** Retries after the first attempt on 429, 5xx and network errors (default 2). */
  maxRetries?: number;
  /**
   * Longest wait before a retry in milliseconds (default 60000). A `Retry-After` longer than this
   * is not waited for: the `RateLimitError` is thrown instead.
   */
  maxRetryDelayMs?: number;
  /** Extra headers sent with every request. Authorization and X-API-Key cannot be set here. */
  headers?: Record<string, string>;
  /** A `fetch` implementation (default: the global `fetch`). */
  fetch?: typeof fetch;
  /**
   * Logs each request and response (credentials redacted). `true` writes to `console.error`;
   * a function receives each line.
   */
  debug?: boolean | ((line: string) => void);
  /**
   * Environment variables to read the fallbacks from. Default: `process.env` where it exists.
   * Pass `false` to ignore the environment.
   */
  env?: Record<string, string | undefined> | false;
}

export type Credentials =
  | { kind: 'apiKey'; apiKey: string; header: 'authorization' | 'x-api-key' }
  | { kind: 'oauth'; clientId: string; clientSecret: string; scope: string | undefined };

export interface ResolvedConfig {
  baseUrl: string;
  credentials: Credentials;
  timeoutMs: number;
  maxRetries: number;
  maxRetryDelayMs: number;
  headers: Record<string, string>;
  fetch: typeof fetch;
  debug: ((line: string) => void) | undefined;
}

export type ApiKind = 'partner' | 'company';

const keyPrefixes: Record<ApiKind, { other: string; otherName: string }> = {
  partner: { other: 'csk_', otherName: 'Company API key (csk_...); use CompanyClient' },
  company: { other: 'rsk_', otherName: 'Partner API key (rsk_...); use PartnerClient' },
};

const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const ENV_NAMES = ['EMPOWSEC_API_KEY', 'EMPOWSEC_CLIENT_ID', 'EMPOWSEC_CLIENT_SECRET', 'EMPOWSEC_BASE_URL'];

/** Reads the variables this package uses; runtimes that guard the environment may refuse (then: unset). */
function readEnv(source: Record<string, string | undefined> | undefined): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (source === undefined) return out;
  for (const name of ENV_NAMES) {
    try {
      out[name] = source[name];
    } catch {
      // No permission to read the environment.
    }
  }
  return out;
}

function processEnv(): Record<string, string | undefined> | undefined {
  try {
    return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  } catch {
    return undefined;
  }
}

function nonEmpty(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function nonNegativeInteger(name: string, value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value < 0) {
    throw new EmpowSecConfigError(`${name} must be a non-negative number.`);
  }
  return Math.floor(value);
}

/** Validates the base URL: HTTPS only, except plain HTTP to a loopback address for local testing. */
export function normalizeBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new EmpowSecConfigError('baseUrl is not a valid URL.');
  }
  const loopback = loopbackHosts.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new EmpowSecConfigError('baseUrl must use https:// (plain http is allowed only for localhost).');
  }
  if (url.username !== '' || url.password !== '') {
    throw new EmpowSecConfigError('baseUrl must not contain credentials.');
  }
  if (url.search !== '' || url.hash !== '') {
    throw new EmpowSecConfigError('baseUrl must not contain a query string or fragment.');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

function resolveCredentials(
  api: ApiKind,
  options: ClientOptions,
  env: Record<string, string | undefined>,
): Credentials {
  const header = options.apiKeyHeader ?? 'authorization';
  if (header !== 'authorization' && header !== 'x-api-key') {
    throw new EmpowSecConfigError("apiKeyHeader must be 'authorization' or 'x-api-key'.");
  }
  const scope = Array.isArray(options.scopes) ? nonEmpty(options.scopes.join(' ')) : nonEmpty(options.scopes);

  const explicitKey = nonEmpty(options.apiKey);
  const explicitId = nonEmpty(options.clientId);
  const explicitSecret = nonEmpty(options.clientSecret);

  let credentials: Credentials | undefined;
  if (explicitKey !== undefined) {
    credentials = { kind: 'apiKey', apiKey: explicitKey, header };
  } else if (explicitId !== undefined || explicitSecret !== undefined) {
    if (explicitId === undefined || explicitSecret === undefined) {
      throw new EmpowSecConfigError('OAuth needs both clientId and clientSecret.');
    }
    credentials = { kind: 'oauth', clientId: explicitId, clientSecret: explicitSecret, scope };
  } else {
    const envKey = nonEmpty(env.EMPOWSEC_API_KEY);
    const envId = nonEmpty(env.EMPOWSEC_CLIENT_ID);
    const envSecret = nonEmpty(env.EMPOWSEC_CLIENT_SECRET);
    if (envKey !== undefined) {
      credentials = { kind: 'apiKey', apiKey: envKey, header };
    } else if (envId !== undefined || envSecret !== undefined) {
      if (envId === undefined || envSecret === undefined) {
        throw new EmpowSecConfigError('OAuth needs both EMPOWSEC_CLIENT_ID and EMPOWSEC_CLIENT_SECRET.');
      }
      credentials = { kind: 'oauth', clientId: envId, clientSecret: envSecret, scope };
    }
  }

  if (credentials === undefined) {
    throw new EmpowSecConfigError(
      'No credentials: pass apiKey, or clientId and clientSecret, or set EMPOWSEC_API_KEY, or EMPOWSEC_CLIENT_ID and EMPOWSEC_CLIENT_SECRET.',
    );
  }
  if (credentials.kind === 'apiKey' && credentials.apiKey.startsWith(keyPrefixes[api].other)) {
    throw new EmpowSecConfigError(`The API key looks like a ${keyPrefixes[api].otherName}.`);
  }
  return credentials;
}

/** Headers the client sets itself from the credentials; they cannot be passed in. */
export const CREDENTIAL_HEADERS: ReadonlySet<string> = new Set(['authorization', 'x-api-key']);

/** Copies extra headers, refusing the credential headers. */
export function checkHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (CREDENTIAL_HEADERS.has(name.toLowerCase())) {
      throw new EmpowSecConfigError(`The ${name} header is set by the client from its credentials.`);
    }
    out[name] = value;
  }
  return out;
}

export function resolveConfig(api: ApiKind, options: ClientOptions = {}): ResolvedConfig {
  const env = options.env === false ? {} : readEnv(options.env ?? processEnv());
  const globalFetch = (globalThis as { fetch?: typeof fetch }).fetch;
  const fetchImpl = options.fetch ?? globalFetch;
  if (typeof fetchImpl !== 'function') {
    throw new EmpowSecConfigError('No fetch implementation: use Node 18+ or pass the fetch option.');
  }
  let debug: ((line: string) => void) | undefined;
  if (typeof options.debug === 'function') {
    debug = options.debug;
  } else if (options.debug === true) {
    debug = (line: string) => console.error(line);
  }

  return {
    baseUrl: normalizeBaseUrl(
      nonEmpty(options.baseUrl) ?? nonEmpty(env.EMPOWSEC_BASE_URL) ?? DEFAULT_BASE_URL,
    ),
    credentials: resolveCredentials(api, options, env),
    timeoutMs: nonNegativeInteger('timeoutMs', options.timeoutMs, DEFAULT_TIMEOUT_MS),
    maxRetries: nonNegativeInteger('maxRetries', options.maxRetries, DEFAULT_MAX_RETRIES),
    maxRetryDelayMs: nonNegativeInteger(
      'maxRetryDelayMs',
      options.maxRetryDelayMs,
      DEFAULT_MAX_RETRY_DELAY_MS,
    ),
    headers: checkHeaders(options.headers),
    fetch: fetchImpl,
    debug,
  };
}
