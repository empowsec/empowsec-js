import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmpowSecConnectionError, InternalServerError, PartnerClient, RateLimitError } from '../src/index.js';
import { backoffDelayMs } from '../src/http.js';
import { BASE_URL, MockApi, json } from './helpers/mock-api.js';
import { responseExample } from './helpers/spec.js';

function rateLimited(retryAfter?: string): Response {
  const headers: Record<string, string> = { 'X-RateLimit-Limit': '60', 'X-RateLimit-Remaining': '0' };
  if (retryAfter !== undefined) headers['Retry-After'] = retryAfter;
  return json(responseExample('partnerListCompanies', '429').body, 429, headers);
}

const serverError = (): Response => json({ message: 'Server Error' }, 500);

function client(mock: MockApi, extra: Record<string, unknown> = {}): PartnerClient {
  return new PartnerClient({
    apiKey: 'rsk_retry_key_123456',
    baseUrl: BASE_URL,
    fetch: mock.fetch,
    env: false,
    ...extra,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('retries', () => {
  it('waits for Retry-After on 429 and then succeeds', async () => {
    const mock = new MockApi().enqueue(() => rateLimited('2'));
    const promise = client(mock).companies.list();
    await vi.advanceTimersByTimeAsync(1999);
    expect(mock.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    const result = await promise;
    expect(result.meta.total).toBe(1);
    expect(mock.calls).toHaveLength(2);
  });

  it('accepts Retry-After as an HTTP date', async () => {
    vi.setSystemTime(new Date('2026-12-18T10:00:00Z'));
    const mock = new MockApi().enqueue(() => rateLimited('Fri, 18 Dec 2026 10:00:03 GMT'));
    const promise = client(mock).seats.summary();
    await vi.advanceTimersByTimeAsync(2999);
    expect(mock.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(mock.calls).toHaveLength(2);
  });

  it('retries 429 for POST requests too (the request was not processed)', async () => {
    const mock = new MockApi().enqueue(() => rateLimited('1'));
    const promise = client(mock).companies.seats.sync(101);
    await vi.advanceTimersByTimeAsync(1000);
    await promise;
    expect(mock.callsTo('partnerSyncCompanySeats')).toHaveLength(2);
  });

  it('throws RateLimitError with the details after the last retry', async () => {
    const mock = new MockApi().enqueue(
      () => rateLimited('1'),
      () => rateLimited('1'),
      () => rateLimited('7'),
    );
    const promise = client(mock)
      .companies.list()
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(2000);
    const error = (await promise) as RateLimitError;
    expect(error).toBeInstanceOf(RateLimitError);
    expect(error.code).toBe('TOO_MANY_REQUESTS');
    expect(error.status).toBe(429);
    expect(error.retryAfterSeconds).toBe(7);
    expect(error.rateLimit).toEqual({ limit: 60, remaining: 0 });
    expect(mock.calls).toHaveLength(3);
  });

  it('does not wait longer than maxRetryDelayMs', async () => {
    const mock = new MockApi().enqueue(() => rateLimited('120'));
    await expect(client(mock).companies.list()).rejects.toBeInstanceOf(RateLimitError);
    expect(mock.calls).toHaveLength(1);
  });

  it('uses exponential backoff without Retry-After', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    const mock = new MockApi().enqueue(serverError, serverError);
    const promise = client(mock).companies.list();
    await vi.advanceTimersByTimeAsync(500);
    expect(mock.calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(mock.calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(mock.calls).toHaveLength(3);
  });

  it('retries 5xx for safe methods and throws InternalServerError at the end', async () => {
    const mock = new MockApi().enqueue(serverError, serverError, serverError);
    const promise = client(mock, { maxRetries: 2 })
      .companies.get(101)
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10_000);
    const error = (await promise) as InternalServerError;
    expect(error).toBeInstanceOf(InternalServerError);
    expect(error.status).toBe(500);
    expect(error.code).toBe('SERVER_ERROR');
    expect(mock.calls).toHaveLength(3);
  });

  it('does not retry 5xx for POST and PATCH (the request may have been processed)', async () => {
    const mock = new MockApi().enqueue(serverError, serverError);
    const c = client(mock);
    await expect(
      c.companies.create({ name: 'Example Corp', contact_email: 'it@example.com', seat_limit_type: 'soft' }),
    ).rejects.toBeInstanceOf(InternalServerError);
    await expect(c.companies.patch(101, { name: 'Example' })).rejects.toBeInstanceOf(InternalServerError);
    expect(mock.calls).toHaveLength(2);
  });

  it('retries network errors for safe methods', async () => {
    const mock = new MockApi().enqueue(() => {
      throw new TypeError('fetch failed');
    });
    const promise = client(mock).reports.usage();
    await vi.advanceTimersByTimeAsync(1000);
    await promise;
    expect(mock.calls).toHaveLength(2);
  });

  it('throws EmpowSecConnectionError when the network stays down', async () => {
    const fail = (): Response => {
      throw new TypeError('fetch failed');
    };
    const mock = new MockApi().enqueue(fail);
    await expect(client(mock, { maxRetries: 0 }).reports.usage()).rejects.toBeInstanceOf(
      EmpowSecConnectionError,
    );
  });

  it('honours maxRetries per request', async () => {
    const mock = new MockApi().enqueue(serverError);
    await expect(client(mock).companies.list(undefined, { maxRetries: 0 })).rejects.toBeInstanceOf(
      InternalServerError,
    );
    expect(mock.calls).toHaveLength(1);
  });

  it('computes the backoff within its bounds', () => {
    expect(backoffDelayMs(0, () => 0)).toBe(250);
    expect(backoffDelayMs(0, () => 1)).toBe(500);
    expect(backoffDelayMs(3, () => 1)).toBe(4000);
    expect(backoffDelayMs(10, () => 1)).toBe(8000);
  });
});
