import { specOperations, successExample } from './spec.js';

export const BASE_URL = 'https://api.example.com';

export interface RecordedCall {
  operationId: string | undefined;
  method: string;
  url: URL;
  headers: Headers;
  body: any;
}

export type Handler = (call: RecordedCall) => Response | Promise<Response>;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

/**
 * An offline stand-in for the empowsec API: a `fetch` that routes requests by the spec's paths and
 * answers with the spec's success examples, unless a queued handler answers first.
 */
export class MockApi {
  readonly calls: RecordedCall[] = [];
  private readonly queue: Handler[] = [];
  private readonly routes = new Map<string, Handler>();

  /** Answers the next request with `handler` (one-shot, in order). */
  enqueue(...handlers: Handler[]): this {
    this.queue.push(...handlers);
    return this;
  }

  /** Answers every request of one operation with `handler` (until replaced). */
  on(operationId: string, handler: Handler): this {
    this.routes.set(operationId, handler);
    return this;
  }

  readonly fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const method = (init.method ?? 'GET').toUpperCase();
    const operation = specOperations.find((o) => o.method === method && o.pattern.test(url.pathname));
    const text = typeof init.body === 'string' ? init.body : undefined;
    const call: RecordedCall = {
      operationId: operation?.id,
      method,
      url,
      headers: new Headers(init.headers),
      body: text === undefined ? undefined : JSON.parse(text),
    };
    this.calls.push(call);

    const signal = init.signal ?? undefined;
    if (signal?.aborted) throw abortError(signal);

    const handler =
      this.queue.shift() ?? (operation ? this.routes.get(operation.id) : undefined) ?? this.defaultHandler;
    const pending = Promise.resolve(handler(call));
    if (!signal) return pending;
    return new Promise<Response>((resolve, reject) => {
      const onAbort = (): void => reject(abortError(signal));
      signal.addEventListener('abort', onAbort, { once: true });
      pending.then(
        (r) => {
          signal.removeEventListener('abort', onAbort);
          resolve(r);
        },
        (e: unknown) => {
          signal.removeEventListener('abort', onAbort);
          reject(e instanceof Error ? e : new Error(String(e)));
        },
      );
    });
  };

  private readonly defaultHandler: Handler = (call) => {
    if (!call.operationId) {
      return json({ message: 'Not found.', error: { code: 'NOT_FOUND', message: 'Not found.' } }, 404);
    }
    const example = successExample(call.operationId);
    return json(example.body, example.status);
  };

  /** Calls made to one operation. */
  callsTo(operationId: string): RecordedCall[] {
    return this.calls.filter((c) => c.operationId === operationId);
  }
}

/** A handler that never answers (until the request is aborted). */
export const hang: Handler = () => new Promise<Response>(() => undefined);
