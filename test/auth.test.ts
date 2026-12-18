import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AuthenticationError,
  CompanyClient,
  EmpowSecConfigError,
  PartnerClient,
  PermissionDeniedError,
} from '../src/index.js';
import { BASE_URL, MockApi, json } from './helpers/mock-api.js';
import { responseExample } from './helpers/spec.js';

const CLIENT_ID = '9b3c1f52-5d0e-4c43-9a51-0c2f0e7a1d11';
const CLIENT_SECRET = 'EXAMPLE-very-secret-value-0001';

function token(value: string, expiresIn = 86400): Response {
  return json({ access_token: value, token_type: 'Bearer', expires_in: expiresIn, scope: 'companies:read' });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('API keys', () => {
  it('sends the key as a Bearer token by default', async () => {
    const mock = new MockApi();
    const client = new PartnerClient({
      apiKey: 'rsk_key_one_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    });
    await client.seats.summary();
    expect(mock.calls[0]!.headers.get('authorization')).toBe('Bearer rsk_key_one_123456');
    expect(mock.calls[0]!.headers.get('x-api-key')).toBeNull();
    expect(client.authMode).toBe('apiKey');
  });

  it('can send the key in the X-API-Key header', async () => {
    const mock = new MockApi();
    const client = new CompanyClient({
      apiKey: 'csk_key_two_123456',
      apiKeyHeader: 'x-api-key',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    });
    await client.reports.riskScores();
    expect(mock.calls[0]!.headers.get('x-api-key')).toBe('csk_key_two_123456');
    expect(mock.calls[0]!.headers.get('authorization')).toBeNull();
  });

  it('refuses a key of the other API', () => {
    expect(() => new PartnerClient({ apiKey: 'csk_abc', env: false })).toThrow(EmpowSecConfigError);
    expect(() => new CompanyClient({ apiKey: 'rsk_abc', env: false })).toThrow(/Partner API key/);
  });

  it('does not repeat a request after a 401 with an API key', async () => {
    const mock = new MockApi().enqueue(() => {
      const example = responseExample('partnerListCompanies', '401');
      return json(example.body, 401);
    });
    const client = new PartnerClient({
      apiKey: 'rsk_revoked_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    });
    await expect(client.companies.list()).rejects.toBeInstanceOf(AuthenticationError);
    expect(mock.calls).toHaveLength(1);
  });

  it('refuses to override the credential headers', async () => {
    const mock = new MockApi();
    expect(
      () =>
        new PartnerClient({
          apiKey: 'rsk_key_123456',
          headers: { Authorization: 'Bearer other' },
          env: false,
        }),
    ).toThrow(EmpowSecConfigError);
    expect(
      () => new PartnerClient({ apiKey: 'rsk_key_123456', headers: { 'X-Api-Key': 'other' }, env: false }),
    ).toThrow(EmpowSecConfigError);
    const client = new PartnerClient({
      apiKey: 'rsk_key_123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    });
    await expect(client.seats.summary({ headers: { authorization: 'Bearer other' } })).rejects.toBeInstanceOf(
      EmpowSecConfigError,
    );
    expect(mock.calls).toHaveLength(0);
  });
});

describe('OAuth client credentials', () => {
  function oauthClient(mock: MockApi, extra: Record<string, unknown> = {}): PartnerClient {
    return new PartnerClient({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
      ...extra,
    });
  }

  it('gets a token first and uses it for the request', async () => {
    const mock = new MockApi().on('partnerIssueToken', () => token('rst_first'));
    const client = oauthClient(mock);
    expect(client.authMode).toBe('oauth');
    await client.companies.list();
    expect(mock.calls.map((c) => c.operationId)).toEqual(['partnerIssueToken', 'partnerListCompanies']);
    expect(mock.calls[0]!.body).toEqual({
      grant_type: 'client_credentials',
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    });
    expect(mock.calls[1]!.headers.get('authorization')).toBe('Bearer rst_first');
  });

  it('requests the configured scopes', async () => {
    const mock = new MockApi().on('partnerIssueToken', () => token('rst_scoped'));
    await oauthClient(mock, { scopes: ['companies:read', 'seats:read'] }).seats.summary();
    expect(mock.calls[0]!.body.scope).toBe('companies:read seats:read');
  });

  it('reuses the token until shortly before it expires', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-18T10:00:00Z') });
    let n = 0;
    const mock = new MockApi().on('partnerIssueToken', () => token(`rst_${++n}`, 3600));
    const client = oauthClient(mock);
    await client.companies.list();
    await client.companies.list();
    expect(mock.callsTo('partnerIssueToken')).toHaveLength(1);

    vi.setSystemTime(new Date('2026-12-18T10:59:30Z')); // within the last minute of the token
    await client.companies.list();
    expect(mock.callsTo('partnerIssueToken')).toHaveLength(2);
    expect(mock.calls.at(-1)!.headers.get('authorization')).toBe('Bearer rst_2');
  });

  it('shares one token request between concurrent calls', async () => {
    const mock = new MockApi().on('partnerIssueToken', async () => {
      await new Promise((r) => setTimeout(r, 10));
      return token('rst_shared');
    });
    const client = oauthClient(mock);
    await Promise.all([client.companies.list(), client.seats.summary(), client.reports.usage()]);
    expect(mock.callsTo('partnerIssueToken')).toHaveLength(1);
  });

  it('gets a new token and repeats the request once after a 401', async () => {
    let n = 0;
    const mock = new MockApi().on('partnerIssueToken', () => token(`rst_${++n}`));
    let listed = 0;
    mock.on('partnerListCompanies', () => {
      listed++;
      return listed === 1
        ? json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired credentials' } }, 401)
        : json({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });
    });
    const result = await oauthClient(mock).companies.list();
    expect(result.data).toEqual([]);
    expect(mock.calls.map((c) => c.headers.get('authorization'))).toEqual([
      null,
      'Bearer rst_1',
      null,
      'Bearer rst_2',
    ]);
  });

  it('gives up after a second 401', async () => {
    const mock = new MockApi()
      .on('partnerIssueToken', () => token('rst_x'))
      .on('partnerListCompanies', () =>
        json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired credentials' } }, 401),
      );
    await expect(oauthClient(mock).companies.list()).rejects.toBeInstanceOf(AuthenticationError);
    expect(mock.callsTo('partnerListCompanies')).toHaveLength(2);
  });

  it('reports a wrong client secret without revealing it', async () => {
    const mock = new MockApi().on('partnerIssueToken', () =>
      json(responseExample('partnerIssueToken', '401').body, 401),
    );
    const error = (await oauthClient(mock)
      .companies.list()
      .catch((e: unknown) => e)) as AuthenticationError;
    expect(error).toBeInstanceOf(AuthenticationError);
    expect(error.code).toBe('invalid_client');
    expect(error.status).toBe(401);
    expect(error.message).toContain('Invalid client credentials.');
    expect(error.message).not.toContain(CLIENT_SECRET);
    expect(JSON.stringify(error)).not.toContain(CLIENT_SECRET);
    expect(String(error.stack)).not.toContain(CLIENT_SECRET);
    expect(mock.callsTo('partnerListCompanies')).toHaveLength(0);
  });

  it('redacts a secret echoed back in an error message', async () => {
    const mock = new MockApi()
      .on('partnerIssueToken', () => token('rst_echo_token_value'))
      .on('partnerListCompanies', () =>
        json({ error: { code: 'FORBIDDEN', message: 'Token rst_echo_token_value lacks a scope' } }, 403),
      );
    const error = (await oauthClient(mock)
      .companies.list()
      .catch((e: unknown) => e)) as PermissionDeniedError;
    expect(error).toBeInstanceOf(PermissionDeniedError);
    expect(error.message).not.toContain('rst_echo_token_value');
    expect(error.message).toContain('[REDACTED]');
  });

  it('issueToken() returns the token response and needs OAuth credentials', async () => {
    const mock = new MockApi();
    const issued = await new CompanyClient({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    }).oauth.issueToken({ scopes: 'users:read' });
    expect(issued.access_token).toMatch(/^cst_/);
    expect(issued.expires_at).toBeTypeOf('string');
    expect(mock.calls[0]!.body.scope).toBe('users:read');

    const keyClient = new CompanyClient({ apiKey: 'csk_key_123456', fetch: mock.fetch, env: false });
    await expect(keyClient.oauth.issueToken()).rejects.toBeInstanceOf(EmpowSecConfigError);
  });

  it('needs both the client ID and the secret', () => {
    expect(() => new PartnerClient({ clientId: CLIENT_ID, env: false })).toThrow(
      /both clientId and clientSecret/,
    );
    expect(() => new PartnerClient({ clientSecret: CLIENT_SECRET, env: false })).toThrow(EmpowSecConfigError);
  });
});

describe('environment variables', () => {
  it('reads EMPOWSEC_API_KEY and EMPOWSEC_BASE_URL', async () => {
    const mock = new MockApi();
    const client = new PartnerClient({
      fetch: mock.fetch,
      env: { EMPOWSEC_API_KEY: 'rsk_from_env_123456', EMPOWSEC_BASE_URL: 'https://env.example.com/' },
    });
    expect(client.baseUrl).toBe('https://env.example.com');
    await client.seats.summary();
    expect(mock.calls[0]!.url.origin).toBe('https://env.example.com');
    expect(mock.calls[0]!.headers.get('authorization')).toBe('Bearer rsk_from_env_123456');
  });

  it('reads EMPOWSEC_CLIENT_ID and EMPOWSEC_CLIENT_SECRET', () => {
    const client = new CompanyClient({
      env: { EMPOWSEC_CLIENT_ID: CLIENT_ID, EMPOWSEC_CLIENT_SECRET: CLIENT_SECRET },
      fetch: new MockApi().fetch,
    });
    expect(client.authMode).toBe('oauth');
    expect(() => new CompanyClient({ env: { EMPOWSEC_CLIENT_ID: CLIENT_ID } })).toThrow(
      /EMPOWSEC_CLIENT_SECRET/,
    );
  });

  it('prefers explicit options over the environment', () => {
    const env = { EMPOWSEC_API_KEY: 'rsk_env_123456' };
    expect(new PartnerClient({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, env }).authMode).toBe(
      'oauth',
    );
  });

  it('reads process.env by default', () => {
    vi.stubEnv('EMPOWSEC_API_KEY', 'csk_process_env_123456');
    try {
      expect(new CompanyClient({ fetch: new MockApi().fetch }).authMode).toBe('apiKey');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('fails clearly without credentials', () => {
    expect(() => new PartnerClient({ env: false })).toThrow(EmpowSecConfigError);
    expect(() => new PartnerClient({ env: {} })).toThrow(/No credentials/);
  });
});
