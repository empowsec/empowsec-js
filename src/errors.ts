/**
 * Machine-readable `error.code` values of the Partner and Company APIs (`EmpowSecApiError.code`).
 * The API may add codes; compare with these constants instead of matching messages.
 */
export const ErrorCode = {
  // Any endpoint
  Unauthorized: 'UNAUTHORIZED',
  Forbidden: 'FORBIDDEN',
  AccountSuspended: 'ACCOUNT_SUSPENDED',
  ApiNotIncluded: 'API_NOT_INCLUDED',
  NotFound: 'NOT_FOUND',
  ValidationError: 'VALIDATION_ERROR',
  TooManyRequests: 'TOO_MANY_REQUESTS',
  // Companies and seats (Partner API)
  CompanyLimitReached: 'COMPANY_LIMIT_REACHED',
  HasActiveUsers: 'HAS_ACTIVE_USERS',
  InsufficientSeats: 'INSUFFICIENT_SEATS',
  SuspensionNotReseller: 'SUSPENSION_NOT_RESELLER',
  // Users
  AdminProtected: 'ADMIN_PROTECTED',
  AlreadyMember: 'ALREADY_MEMBER',
  AddressOnOtherOrganizationDomain: 'ADDRESS_ON_OTHER_ORGANIZATION_DOMAIN',
  EmailAlreadyExists: 'EMAIL_ALREADY_EXISTS',
  EmailDomainNotOwned: 'EMAIL_DOMAIN_NOT_OWNED',
  EmployeeEmailLocked: 'EMPLOYEE_EMAIL_LOCKED',
  GlobalFieldsLocked: 'GLOBAL_FIELDS_LOCKED',
  InvitationSent: 'INVITATION_SENT',
  LastAdmin: 'LAST_ADMIN',
  MailboxSyncFailed: 'MAILBOX_SYNC_FAILED',
  ManagementRoleScopeRequired: 'MANAGEMENT_ROLE_SCOPE_REQUIRED',
  PartnerTeamAccount: 'PARTNER_TEAM_ACCOUNT',
  ReservedAddress: 'RESERVED_ADDRESS',
  SeatLimitReached: 'SEAT_LIMIT_REACHED',
  SsoDomainClaimed: 'SSO_DOMAIN_CLAIMED',
  UserAboveOwn: 'USER_ABOVE_OWN',
  // Dead accounts (Partner API)
  DeadAccountActionUnavailable: 'DEAD_ACCOUNT_ACTION_UNAVAILABLE',
  DeadAccountRemovalBlocked: 'DEAD_ACCOUNT_REMOVAL_BLOCKED',
  // Governance (Company API)
  SiemConnectorLimitReached: 'SIEM_CONNECTOR_LIMIT_REACHED',
  ExportNotReady: 'EXPORT_NOT_READY',
  ExportExpired: 'EXPORT_EXPIRED',
  ExportFileUnavailable: 'EXPORT_FILE_UNAVAILABLE',
} as const;

/** One of the known API error codes. */
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * `error_code` of a SIEM connector test result (`siemConnectors.test()`); `null` when the test
 * passed. These are part of the 200 response, not thrown errors.
 */
export const SiemTestErrorCode = {
  /** empowsec refused to send (address missing, not public HTTPS, private, or type not delivered). */
  NotSent: 'NOT_SENT',
  /** The endpoint could not be reached. */
  NoResponse: 'NO_RESPONSE',
  /** The endpoint answered outside 2xx; `status` is its HTTP status. */
  HttpError: 'HTTP_ERROR',
} as const;

/** One of the SIEM connector test error codes. */
export type SiemTestErrorCode = (typeof SiemTestErrorCode)[keyof typeof SiemTestErrorCode];

/** Base class of every error thrown by this package. */
export class EmpowSecError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** The client is not configured correctly (missing credentials, invalid base URL, ...). */
export class EmpowSecConfigError extends EmpowSecError {}

/** The request could not reach the API (DNS, TLS, connection reset, ...). */
export class EmpowSecConnectionError extends EmpowSecError {}

/** An attempt took longer than the configured timeout. */
export class EmpowSecTimeoutError extends EmpowSecConnectionError {}

/** Rate-limit details read from the `X-RateLimit-*` response headers. */
export interface RateLimitInfo {
  limit?: number;
  remaining?: number;
  /** Unix time (seconds) when the limit resets. */
  reset?: number;
}

export interface ApiErrorInit {
  status: number;
  code: string;
  message: string;
  method: string;
  path: string;
  details?: Record<string, unknown>;
  fieldErrors?: Record<string, string[]>;
  body?: unknown;
  headers?: Headers;
}

/**
 * The API answered with an error status. `code` is the machine-readable `error.code` of the
 * body (for example `FORBIDDEN`, `VALIDATION_ERROR`, `INSUFFICIENT_SEATS`), `details` its
 * `error.details`, and `fieldErrors` the invalid fields of a validation error in both APIs.
 */
export class EmpowSecApiError extends EmpowSecError {
  /** HTTP status code. */
  readonly status: number;
  /** Machine-readable error code from the response body. */
  readonly code: string;
  /** The server's human-readable message, without the status prefix. */
  readonly apiMessage: string;
  /** HTTP method of the failed request. */
  readonly method: string;
  /** Path of the failed request, without the query string. */
  readonly path: string;
  /** `error.details` of the response body, when present. */
  readonly details: Record<string, unknown> | undefined;
  /** Invalid fields with their messages (Company API `errors`, Partner API `error.details`). */
  readonly fieldErrors: Record<string, string[]> | undefined;
  /** The parsed response body (or its text when it was not JSON). */
  readonly body: unknown;
  /** Response headers. */
  readonly headers: Headers | undefined;

  constructor(init: ApiErrorInit) {
    super(`${init.status} ${init.code}: ${init.message} (${init.method} ${init.path})`);
    this.status = init.status;
    this.code = init.code;
    this.apiMessage = init.message;
    this.method = init.method;
    this.path = init.path;
    this.details = init.details;
    this.fieldErrors = init.fieldErrors;
    this.body = init.body;
    this.headers = init.headers;
  }
}

/** 400 Bad Request. */
export class BadRequestError extends EmpowSecApiError {}

/** 401: missing, invalid, expired or revoked credentials, or a wrong OAuth client ID/secret (`invalid_client`). */
export class AuthenticationError extends EmpowSecApiError {}

/** 403: missing scope, API access not in the plan (`API_NOT_INCLUDED`), suspended or inactive account. */
export class PermissionDeniedError extends EmpowSecApiError {}

/** 404: the resource does not exist or does not belong to your account. */
export class NotFoundError extends EmpowSecApiError {}

/** 409 Conflict, for example `EXPORT_NOT_READY` when an evidence export cannot be downloaded yet. */
export class ConflictError extends EmpowSecApiError {}

/** 410 Gone: `EXPORT_EXPIRED` or `EXPORT_FILE_UNAVAILABLE` (create a new evidence export). */
export class GoneError extends EmpowSecApiError {}

/**
 * 422: validation failed (`VALIDATION_ERROR`, see `fieldErrors`) or a business rule refused the
 * request (for example `INSUFFICIENT_SEATS`, `SEAT_LIMIT_REACHED`, `INVITATION_SENT`).
 */
export class UnprocessableEntityError extends EmpowSecApiError {}

/** 429: rate limit exceeded (`TOO_MANY_REQUESTS`) after all retries. */
export class RateLimitError extends EmpowSecApiError {
  /** Seconds to wait, from the `Retry-After` header. */
  readonly retryAfterSeconds: number | undefined;
  readonly rateLimit: RateLimitInfo;

  constructor(init: ApiErrorInit, retryAfterSeconds: number | undefined, rateLimit: RateLimitInfo) {
    super(init);
    this.retryAfterSeconds = retryAfterSeconds;
    this.rateLimit = rateLimit;
  }
}

/** 5xx: the API had a problem; safe requests were retried before this was thrown. */
export class InternalServerError extends EmpowSecApiError {}

const defaultCodes: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  410: 'GONE',
  422: 'VALIDATION_ERROR',
  429: 'TOO_MANY_REQUESTS',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asFieldErrors(value: unknown): Record<string, string[]> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, string[]> = {};
  for (const [field, messages] of Object.entries(value)) {
    if (Array.isArray(messages) && messages.every((m) => typeof m === 'string')) {
      out[field] = messages;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseNumber(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/** Reads `X-RateLimit-*` headers. */
export function readRateLimit(headers: Headers): RateLimitInfo {
  const info: RateLimitInfo = {};
  const limit = parseNumber(headers.get('x-ratelimit-limit'));
  const remaining = parseNumber(headers.get('x-ratelimit-remaining'));
  const reset = parseNumber(headers.get('x-ratelimit-reset'));
  if (limit !== undefined) info.limit = limit;
  if (remaining !== undefined) info.remaining = remaining;
  if (reset !== undefined) info.reset = reset;
  return info;
}

/** Parses `Retry-After` (seconds or an HTTP date) into seconds. */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, (date - now) / 1000);
}

/** Applies `redact` to every string inside a parsed JSON value. */
function redactDeep(value: unknown, redact: (text: string) => string): unknown {
  if (typeof value === 'string') return redact(value);
  if (Array.isArray(value)) return value.map((item) => redactDeep(item, redact));
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactDeep(v, redact)]));
  }
  return value;
}

/**
 * Builds the error for an error response. `redact` removes credentials from any text taken from
 * the response before it becomes part of an error message.
 */
export function createApiError(params: {
  status: number;
  body: unknown;
  method: string;
  path: string;
  headers: Headers;
  redact: (text: string) => string;
}): EmpowSecApiError {
  const { status, method, path, headers, redact } = params;
  const body = redactDeep(params.body, redact);
  let code: string | undefined;
  let message: string | undefined;
  let details: Record<string, unknown> | undefined;
  let fieldErrors: Record<string, string[]> | undefined;

  if (isRecord(body)) {
    const error = body.error;
    if (isRecord(error)) {
      if (typeof error.code === 'string') code = error.code;
      if (typeof error.message === 'string') message = error.message;
      if (isRecord(error.details)) details = error.details;
    } else if (typeof error === 'string') {
      // OAuth2 format of the token endpoints: {"error": "invalid_client", "error_description": "..."}
      code = error;
      if (typeof body.error_description === 'string') message = body.error_description;
    }
    if (message === undefined && typeof body.message === 'string') message = body.message;
    fieldErrors = asFieldErrors(body.errors);
    if (fieldErrors === undefined && code === 'VALIDATION_ERROR') fieldErrors = asFieldErrors(details);
  }

  const init: ApiErrorInit = {
    body,
    status,
    code: code ?? defaultCodes[status] ?? (status >= 500 ? 'SERVER_ERROR' : 'HTTP_ERROR'),
    message: message ?? `HTTP ${status}`,
    method,
    path,
    headers,
  };
  if (details !== undefined) init.details = details;
  if (fieldErrors !== undefined) init.fieldErrors = fieldErrors;

  switch (true) {
    case status === 400:
      return new BadRequestError(init);
    case status === 401:
      return new AuthenticationError(init);
    case status === 403:
      return new PermissionDeniedError(init);
    case status === 404:
      return new NotFoundError(init);
    case status === 409:
      return new ConflictError(init);
    case status === 410:
      return new GoneError(init);
    case status === 422:
      return new UnprocessableEntityError(init);
    case status === 429:
      return new RateLimitError(init, parseRetryAfter(headers.get('retry-after')), readRateLimit(headers));
    case status >= 500:
      return new InternalServerError(init);
    default:
      return new EmpowSecApiError(init);
  }
}
