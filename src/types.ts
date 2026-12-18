import type { operations } from './generated/schema.js';
import type { OperationId } from './generated/operations.js';
import type { PaginationMeta } from './generated/models.js';

export type { PaginationMeta };

/** The query parameters of an operation (an empty object type when it has none). */
export type OperationQuery<K extends OperationId> = operations[K]['parameters'] extends {
  query?: infer Q;
}
  ? [Q] extends [undefined]
    ? Record<string, never>
    : NonNullable<Q>
  : Record<string, never>;

/** The JSON request body of an operation (never when it takes none). */
export type OperationBody<K extends OperationId> = operations[K] extends {
  requestBody?: infer B;
}
  ? NonNullable<B> extends { content: { 'application/json': infer J } }
    ? J
    : never
  : never;

type SuccessStatus = 200 | 201 | 202 | 204;

/** The JSON body of an operation's success response (`undefined` for a response without a body). */
export type OperationResponse<K extends OperationId> = {
  [S in SuccessStatus & keyof operations[K]['responses']]: operations[K]['responses'][S] extends {
    content: { 'application/json': infer J };
  }
    ? J
    : undefined;
}[SuccessStatus & keyof operations[K]['responses']];

/** Options accepted by every method, applied to that one request. */
export interface RequestOptions {
  /** Cancels the request (and any retry wait) when aborted. */
  signal?: AbortSignal;
  /** Time limit for each attempt in milliseconds. Overrides the client's `timeoutMs`. */
  timeoutMs?: number;
  /** Retries after the first attempt. Overrides the client's `maxRetries`. */
  maxRetries?: number;
  /** Extra request headers. Authorization and X-API-Key cannot be set here. */
  headers?: Record<string, string>;
}

/** A page of a list endpoint. */
export interface Page<T> {
  data: T[];
  meta: PaginationMeta;
}

/** Date range filter of the report endpoints (YYYY-MM-DD, end inclusive). */
export interface DateRangeQuery {
  start_date?: string;
  end_date?: string;
}
