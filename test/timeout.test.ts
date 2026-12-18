import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmpowSecTimeoutError, PartnerClient } from '../src/index.js';
import { BASE_URL, MockApi, hang, json } from './helpers/mock-api.js';

function client(mock: MockApi, extra: Record<string, unknown> = {}): PartnerClient {
  return new PartnerClient({
    apiKey: 'rsk_timeout_key_123456',
    baseUrl: BASE_URL,
    fetch: mock.fetch,
    env: false,
    ...extra,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('timeouts and cancellation', () => {
  it('times out an attempt and retries safe requests', async () => {
    vi.useFakeTimers();
    const mock = new MockApi().enqueue(hang);
    const promise = client(mock, { timeoutMs: 1000 }).companies.list();
    await vi.advanceTimersByTimeAsync(1000);
    expect(mock.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(500);
    const result = await promise;
    expect(result.data).toHaveLength(1);
    expect(mock.calls).toHaveLength(2);
  });

  it('throws EmpowSecTimeoutError when every attempt times out', async () => {
    vi.useFakeTimers();
    const mock = new MockApi().enqueue(hang, hang);
    const promise = client(mock, { timeoutMs: 100, maxRetries: 1 })
      .companies.list()
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(2000);
    const error = await promise;
    expect(error).toBeInstanceOf(EmpowSecTimeoutError);
    expect((error as Error).message).toContain('timed out after 100 ms');
  });

  it('does not retry a timed-out POST', async () => {
    vi.useFakeTimers();
    const mock = new MockApi().enqueue(hang);
    const promise = client(mock)
      .companies.seats.sync(101, { timeoutMs: 50 })
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await promise).toBeInstanceOf(EmpowSecTimeoutError);
    expect(mock.calls).toHaveLength(1);
  });

  it('stops when the caller aborts, with the caller reason', async () => {
    const mock = new MockApi().enqueue(hang);
    const controller = new AbortController();
    const promise = client(mock).companies.list(undefined, { signal: controller.signal });
    const reason = new Error('stopped by caller');
    controller.abort(reason);
    await expect(promise).rejects.toBe(reason);
  });

  it('does not send a request with an already aborted signal', async () => {
    const mock = new MockApi();
    const controller = new AbortController();
    controller.abort();
    await expect(client(mock).companies.list(undefined, { signal: controller.signal })).rejects.toMatchObject(
      {
        name: 'AbortError',
      },
    );
    expect(mock.calls).toHaveLength(0);
  });

  it('stops waiting for a retry when the caller aborts', async () => {
    const mock = new MockApi().enqueue(() =>
      json({ error: { code: 'TOO_MANY_REQUESTS', message: 'Slow down' } }, 429, { 'Retry-After': '30' }),
    );
    const controller = new AbortController();
    const promise = client(mock).companies.list(undefined, { signal: controller.signal });
    await new Promise((r) => setTimeout(r, 20));
    controller.abort(new Error('cancelled'));
    await expect(promise).rejects.toThrow('cancelled');
    expect(mock.calls).toHaveLength(1);
  });

  it('can disable the timeout with 0', async () => {
    const mock = new MockApi();
    await expect(client(mock, { timeoutMs: 0 }).companies.list()).resolves.toBeDefined();
  });
});
