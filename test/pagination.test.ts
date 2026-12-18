import { describe, expect, it } from 'vitest';
import { CompanyClient, PartnerClient, paginate } from '../src/index.js';
import { BASE_URL, MockApi, json } from './helpers/mock-api.js';

function page<T>(data: T[], current: number, last: number, perPage = 100): Response {
  return json({
    data,
    meta: { current_page: current, last_page: last, per_page: perPage, total: last * perPage },
  });
}

describe('pagination', () => {
  it('iterates every company across pages with 100 per page', async () => {
    const mock = new MockApi().on('partnerListCompanies', (call) => {
      const n = Number(call.url.searchParams.get('page'));
      return page([{ id: n * 10 + 1 }, { id: n * 10 + 2 }], n, 3);
    });
    const client = new PartnerClient({
      apiKey: 'rsk_page_key_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    });
    const ids: number[] = [];
    for await (const company of client.companies.iterate({ search: 'Example' })) ids.push(company.id);
    expect(ids).toEqual([11, 12, 21, 22, 31, 32]);
    expect(mock.calls.map((c) => Object.fromEntries(c.url.searchParams))).toEqual([
      { per_page: '100', search: 'Example', page: '1' },
      { per_page: '100', search: 'Example', page: '2' },
      { per_page: '100', search: 'Example', page: '3' },
    ]);
  });

  it('keeps a per_page given by the caller', async () => {
    const mock = new MockApi().on('companyListUsers', () => page([{ id: 1 }], 1, 1, 25));
    const client = new CompanyClient({
      apiKey: 'csk_page_key_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    });
    const users = [];
    for await (const user of client.users.iterate({ per_page: 25, active: true })) users.push(user);
    expect(users).toHaveLength(1);
    expect(mock.calls[0]!.url.searchParams.get('per_page')).toBe('25');
    expect(mock.calls[0]!.url.searchParams.get('active')).toBe('true');
  });

  it('iterates users of a company and dead accounts', async () => {
    const mock = new MockApi()
      .on('partnerListUsers', (call) => {
        expect(call.url.pathname).toBe('/api/v1/reseller/companies/101/users');
        return page([{ id: 1 }], 1, 1);
      })
      .on('partnerListDeadAccounts', () => page([{ id: 42 }], 1, 1));
    const client = new PartnerClient({
      apiKey: 'rsk_page_key_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    });
    const users = [];
    for await (const user of client.companies.users.iterate(101)) users.push(user.id);
    const lifecycles = [];
    for await (const lifecycle of client.deadAccounts.iterate({ status: 'inactive' }))
      lifecycles.push(lifecycle.id);
    expect(users).toEqual([1]);
    expect(lifecycles).toEqual([42]);
  });

  it('stops at an empty page and can stop early', async () => {
    let calls = 0;
    const items: number[] = [];
    for await (const item of paginate(async (n) => {
      calls++;
      return { data: n < 3 ? [n] : [], meta: { current_page: n, last_page: 10, per_page: 1, total: 10 } };
    })) {
      items.push(item);
    }
    expect(items).toEqual([1, 2]);
    expect(calls).toBe(3);

    calls = 0;
    for await (const item of paginate(async (n) => {
      calls++;
      return { data: [n], meta: { current_page: n, last_page: 10, per_page: 1, total: 10 } };
    })) {
      if (item === 2) break;
    }
    expect(calls).toBe(2);
  });
});
