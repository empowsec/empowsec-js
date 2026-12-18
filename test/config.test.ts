import { readFileSync } from 'node:fs';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  CompanyClient,
  DEFAULT_BASE_URL,
  EmpowSecConfigError,
  PartnerClient,
  VERSION,
  type CompanyUser,
  type PaginationMeta,
  type PartnerCompany,
  type PartnerCompanyDetail,
} from '../src/index.js';
import { BASE_URL, MockApi } from './helpers/mock-api.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

describe('configuration', () => {
  it('uses the production API by default', () => {
    expect(new PartnerClient({ apiKey: 'rsk_cfg_123456', env: false }).baseUrl).toBe(DEFAULT_BASE_URL);
    expect(DEFAULT_BASE_URL).toBe('https://app.empowsec.com');
  });

  it('accepts HTTPS and loopback HTTP only', () => {
    const make = (baseUrl: string) => new PartnerClient({ apiKey: 'rsk_cfg_123456', baseUrl, env: false });
    expect(make('https://example.com/').baseUrl).toBe('https://example.com');
    expect(make('https://example.com/prefix/').baseUrl).toBe('https://example.com/prefix');
    expect(make('http://localhost:4010').baseUrl).toBe('http://localhost:4010');
    expect(make('http://127.0.0.1:4010').baseUrl).toBe('http://127.0.0.1:4010');
    expect(() => make('http://example.com')).toThrow(EmpowSecConfigError);
    expect(() => make('ftp://example.com')).toThrow(EmpowSecConfigError);
    expect(() => make('not a url')).toThrow(EmpowSecConfigError);
    expect(() => make('https://user:pass@example.com')).toThrow(/credentials/);
    expect(() => make('https://example.com/?a=1')).toThrow(/query/);
  });

  it('validates numeric options', () => {
    expect(() => new PartnerClient({ apiKey: 'rsk_cfg_123456', timeoutMs: -1, env: false })).toThrow(
      EmpowSecConfigError,
    );
    expect(() => new PartnerClient({ apiKey: 'rsk_cfg_123456', maxRetries: Number.NaN, env: false })).toThrow(
      EmpowSecConfigError,
    );
  });

  it('sends a User-Agent with the package version on Node, and extra headers', async () => {
    const mock = new MockApi();
    const client = new PartnerClient({
      apiKey: 'rsk_cfg_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
      headers: { 'X-Integration': 'example-sync' },
    });
    await client.seats.summary({ headers: { 'X-Request-Note': 'nightly' } });
    const headers = mock.calls[0]!.headers;
    expect(headers.get('user-agent')).toBe(`empowsec-js/${VERSION}`);
    expect(headers.get('x-integration')).toBe('example-sync');
    expect(headers.get('x-request-note')).toBe('nightly');
  });

  it('keeps VERSION in step with package.json', () => {
    expect(VERSION).toBe(pkg.version);
  });

  it('writes debug lines with credentials redacted', async () => {
    const lines: string[] = [];
    const mock = new MockApi();
    const client = new CompanyClient({
      apiKey: 'csk_debug_secret_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
      debug: (line) => lines.push(line),
    });
    await client.users.list({ search: 'example' });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('GET https://api.example.com/api/v1/company/users?search=example');
    expect(lines[0]).toContain('Bearer [REDACTED]');
    expect(lines[1]).toContain('<-- 200 GET /api/v1/company/users');
    expect(lines.join('\n')).not.toContain('csk_debug_secret_123456');

    const keyLines: string[] = [];
    const xKey = new CompanyClient({
      apiKey: 'csk_debug_secret_123456',
      apiKeyHeader: 'x-api-key',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
      debug: (line) => keyLines.push(line),
    });
    await xKey.reports.riskScores();
    expect(keyLines.join('\n')).not.toContain('csk_debug_secret_123456');
  });

  it('encodes path parameters and rejects missing ones', async () => {
    const mock = new MockApi();
    const client = new PartnerClient({
      apiKey: 'rsk_cfg_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    });
    await client.companies.get('10 1/..').catch(() => undefined);
    expect(mock.calls[0]!.url.pathname).toBe('/api/v1/reseller/companies/10%201%2F..');
    await expect(client.companies.get('')).rejects.toThrow(/Missing path parameter: company/);
  });

  it('leaves out undefined query values and converts dates', async () => {
    const mock = new MockApi();
    const client = new PartnerClient({
      apiKey: 'rsk_cfg_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    });
    await client.reports.training({ start_date: '2026-09-01', end_date: undefined });
    expect(mock.calls[0]!.url.search).toBe('?start_date=2026-09-01');
    await client.reports.phishing({ start_date: new Date('2026-10-01T00:00:00Z') as unknown as string });
    expect(mock.calls[1]!.url.search).toBe('?start_date=2026-10-01');
  });

  it('has typed responses', () => {
    const client = new PartnerClient({ apiKey: 'rsk_cfg_123456', env: false });
    expectTypeOf(client.companies.list).returns.resolves.toEqualTypeOf<{
      data: PartnerCompany[];
      meta: PaginationMeta;
    }>();
    expectTypeOf(client.companies.get).returns.resolves.toEqualTypeOf<{ data: PartnerCompanyDetail }>();
    const company = new CompanyClient({ apiKey: 'csk_cfg_123456', env: false });
    expectTypeOf(company.users.iterate).returns.toEqualTypeOf<AsyncGenerator<CompanyUser, void, undefined>>();
    expectTypeOf(company.users.list).parameter(0).toEqualTypeOf<
      | {
          page?: number;
          per_page?: number;
          search?: string;
          role?: string;
          department?: string;
          active?: boolean;
        }
      | undefined
    >();
  });
});
