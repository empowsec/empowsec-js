import { describe, expect, it } from 'vitest';
import {
  BadRequestError,
  CompanyClient,
  ConflictError,
  EmpowSecApiError,
  EmpowSecError,
  NotFoundError,
  PartnerClient,
  PermissionDeniedError,
  UnprocessableEntityError,
} from '../src/index.js';
import { parseRetryAfter } from '../src/errors.js';
import { BASE_URL, MockApi, json } from './helpers/mock-api.js';
import { deref, specOperation } from './helpers/spec.js';

const KEYS = { partner: 'rsk_errors_key_123456', company: 'csk_errors_key_123456' };

function partner(mock: MockApi): PartnerClient {
  return new PartnerClient({
    apiKey: KEYS.partner,
    baseUrl: BASE_URL,
    fetch: mock.fetch,
    env: false,
    maxRetries: 0,
  });
}
function company(mock: MockApi): CompanyClient {
  return new CompanyClient({
    apiKey: KEYS.company,
    baseUrl: BASE_URL,
    fetch: mock.fetch,
    env: false,
    maxRetries: 0,
  });
}

/** All examples of one response of an operation. */
function examples(id: string, status: string): unknown[] {
  const response = deref<any>(specOperation(id).operation.responses[status]);
  const content = response.content['application/json'];
  if ('example' in content) return [content.example];
  return Object.values(content.examples ?? {}).map((e: any) => deref<any>(e).value);
}

describe('error mapping from the spec examples', () => {
  it('maps a Partner API validation error (error.details) to fieldErrors', async () => {
    const [body] = examples('partnerIssueToken', '422');
    const mock = new MockApi().enqueue(() => json(body, 422));
    const error = (await new PartnerClient({
      clientId: 'id-123456',
      clientSecret: 'secret-123456',
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
    }).oauth
      .issueToken()
      .catch((e: unknown) => e)) as UnprocessableEntityError;
    expect(error).toBeInstanceOf(UnprocessableEntityError);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.fieldErrors).toEqual({ client_secret: ['The client secret field is required.'] });
  });

  it('maps a Company API validation error (errors) to fieldErrors', async () => {
    const all = examples('companyCreateUser', '422') as any[];
    const body = all.find((b) => b.error?.code === 'VALIDATION_ERROR') ?? all[0];
    const mock = new MockApi().enqueue(() => json(body, 422));
    const error = (await company(mock)
      .users.create({ name: 'Jane Example', email: 'jane@example.com', role: 'End User' })
      .catch((e: unknown) => e)) as UnprocessableEntityError;
    expect(error).toBeInstanceOf(UnprocessableEntityError);
    expect(error.status).toBe(422);
    expect(error.fieldErrors ?? error.details).toBeDefined();
    expect(error.body).toEqual(body);
  });

  it.each(examples('partnerCreateUser', '422') as any[])(
    'keeps code and details of a refusal: $error.code',
    async (body) => {
      const mock = new MockApi().enqueue(() => json(body, 422));
      const error = (await partner(mock)
        .companies.users.create(101, {
          name: 'Jane Example',
          email: 'jane@example.com',
          password: 'Example-Pass-1',
          role: 'End User',
        })
        .catch((e: unknown) => e)) as UnprocessableEntityError;
      expect(error).toBeInstanceOf(UnprocessableEntityError);
      expect(error.code).toBe(body.error?.code ?? 'VALIDATION_ERROR');
      expect(error.apiMessage).toBe(body.error?.message ?? body.message);
      if (body.error?.details) expect(error.details).toEqual(body.error.details);
    },
  );

  it('keeps INSUFFICIENT_SEATS details', async () => {
    const [body] = examples('partnerUpdateCompanySeats', '422') as any[];
    const mock = new MockApi().enqueue(() => json(body, 422));
    const error = (await partner(mock)
      .companies.seats.update(101, { seat_limit: 200, seat_limit_type: 'hard' })
      .catch((e: unknown) => e)) as UnprocessableEntityError;
    expect(error.code).toBe('INSUFFICIENT_SEATS');
    expect(error.details).toEqual({ available: 10, requested_increase: 20 });
  });

  it('maps 403 and 404 from the spec', async () => {
    const [forbidden] = examples('partnerListCompanies', '403');
    const [missing] = examples('partnerGetCompany', '404');
    const mock = new MockApi().enqueue(
      () => json(forbidden, 403),
      () => json(missing, 404),
    );
    const c = partner(mock);
    const e403 = (await c.companies.list().catch((e: unknown) => e)) as PermissionDeniedError;
    expect(e403).toBeInstanceOf(PermissionDeniedError);
    expect(e403.code).toBe('FORBIDDEN');
    expect(e403.message).toBe(
      '403 FORBIDDEN: Missing required scope: companies:read (GET /api/v1/reseller/companies)',
    );
    const e404 = (await c.companies.get(999).catch((e: unknown) => e)) as NotFoundError;
    expect(e404).toBeInstanceOf(NotFoundError);
    expect(e404.path).toBe('/api/v1/reseller/companies/999');
    expect(e404.method).toBe('GET');
  });

  it('maps the governance 403 (no mail security)', async () => {
    const [body] = examples('companySiemHealth', '403');
    const mock = new MockApi().enqueue(() => json(body, 403));
    const error = (await company(mock)
      .governance.siemConnectors.health()
      .catch((e: unknown) => e)) as EmpowSecApiError;
    expect(error).toBeInstanceOf(PermissionDeniedError);
    expect(error.apiMessage).toBeTypeOf('string');
  });

  it('exposes the invitation of INVITATION_SENT through body', async () => {
    const all = examples('partnerCreateUser', '422') as any[];
    const body = all.find((b) => b.error?.code === 'INVITATION_SENT');
    expect(body).toBeDefined();
    const mock = new MockApi().enqueue(() => json(body, 422));
    const error = (await partner(mock)
      .companies.users.create(101, {
        name: 'Jane Example',
        email: 'jane@example.com',
        password: 'Example-Pass-1',
        role: 'End User',
      })
      .catch((e: unknown) => e)) as UnprocessableEntityError;
    expect(error.code).toBe('INVITATION_SENT');
    expect((error.body as any).invitation.email).toBe(body.invitation.email);
  });

  it('maps other statuses and non-JSON bodies', async () => {
    const mock = new MockApi().enqueue(
      () => new Response('<html>bad request</html>', { status: 400 }),
      () => json({ message: 'Conflict' }, 409),
      () => new Response(null, { status: 418 }),
    );
    const c = partner(mock);
    const e400 = (await c.seats.summary().catch((e: unknown) => e)) as BadRequestError;
    expect(e400).toBeInstanceOf(BadRequestError);
    expect(e400.code).toBe('BAD_REQUEST');
    expect(e400.body).toBe('<html>bad request</html>');
    const e409 = (await c.seats.summary().catch((e: unknown) => e)) as ConflictError;
    expect(e409).toBeInstanceOf(ConflictError);
    expect(e409.apiMessage).toBe('Conflict');
    const e418 = (await c.seats.summary().catch((e: unknown) => e)) as EmpowSecApiError;
    expect(e418.constructor).toBe(EmpowSecApiError);
    expect(e418.code).toBe('HTTP_ERROR');
    expect(e418).toBeInstanceOf(EmpowSecError);
    expect(e418.name).toBe('EmpowSecApiError');
  });

  it('never puts the API key into errors', async () => {
    const mock = new MockApi().enqueue(() =>
      json({ error: { code: 'UNAUTHORIZED', message: `Key ${KEYS.partner} is revoked` } }, 401),
    );
    const error = (await partner(mock)
      .seats.summary()
      .catch((e: unknown) => e)) as EmpowSecApiError;
    expect(error.message).not.toContain(KEYS.partner);
    expect(JSON.stringify({ ...error, message: error.message })).not.toContain(KEYS.partner);
    expect((error.body as any).error.message).toBe('Key [REDACTED] is revoked');
  });

  it('refuses a redirect instead of following it', async () => {
    const mock = new MockApi().enqueue(
      () => new Response(null, { status: 302, headers: { Location: 'https://elsewhere.example.net/' } }),
    );
    await expect(partner(mock).seats.summary()).rejects.toThrow(/redirect/);
    expect(mock.calls).toHaveLength(1);
  });

  it('parses Retry-After values', () => {
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter('')).toBeUndefined();
    expect(parseRetryAfter('5')).toBe(5);
    expect(parseRetryAfter('soon')).toBeUndefined();
    expect(parseRetryAfter('Fri, 18 Dec 2026 10:00:10 GMT', Date.parse('2026-12-18T10:00:00Z'))).toBe(10);
    expect(parseRetryAfter('Fri, 18 Dec 2026 09:00:00 GMT', Date.parse('2026-12-18T10:00:00Z'))).toBe(0);
  });
});
