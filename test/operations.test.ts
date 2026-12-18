import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CompanyClient, PartnerClient, operationInfo } from '../src/index.js';
import { BASE_URL, MockApi } from './helpers/mock-api.js';
import {
  pathExamples,
  queryExamples,
  requestExample,
  specOperation,
  specOperations,
  successExample,
} from './helpers/spec.js';

const PARTNER_KEY = 'rsk_test_partner_key_0123456789';
const COMPANY_KEY = 'csk_test_company_key_0123456789';

interface Args {
  p: Record<string, any>;
  q: Record<string, any>;
  b: any;
}

type PartnerCall = (c: PartnerClient, a: Args) => Promise<unknown>;
type CompanyCall = (c: CompanyClient, a: Args) => Promise<unknown>;

/** Every Partner API operation and the client method that performs it. */
const partnerCalls: Record<string, PartnerCall> = {
  partnerIssueToken: (c) => c.oauth.issueToken(),
  partnerListCompanies: (c, a) => c.companies.list(a.q),
  partnerCreateCompany: (c, a) => c.companies.create(a.b),
  partnerGetCompany: (c, a) => c.companies.get(a.p.company),
  partnerUpdateCompany: (c, a) => c.companies.update(a.p.company, a.b),
  partnerPatchCompany: (c, a) => c.companies.patch(a.p.company, a.b),
  partnerDeleteCompany: (c, a) => c.companies.delete(a.p.company),
  partnerSuspendCompany: (c, a) => c.companies.suspend(a.p.company, a.b),
  partnerUnsuspendCompany: (c, a) => c.companies.unsuspend(a.p.company),
  partnerGetSeatSummary: (c) => c.seats.summary(),
  partnerGetCompanySeats: (c, a) => c.companies.seats.get(a.p.company),
  partnerUpdateCompanySeats: (c, a) => c.companies.seats.update(a.p.company, a.b),
  partnerSyncCompanySeats: (c, a) => c.companies.seats.sync(a.p.company),
  partnerListUsers: (c, a) => c.companies.users.list(a.p.company, a.q),
  partnerCreateUser: (c, a) => c.companies.users.create(a.p.company, a.b),
  partnerGetUser: (c, a) => c.companies.users.get(a.p.company, a.p.user),
  partnerUpdateUser: (c, a) => c.companies.users.update(a.p.company, a.p.user, a.b),
  partnerPatchUser: (c, a) => c.companies.users.patch(a.p.company, a.p.user, a.b),
  partnerRemoveUser: (c, a) => c.companies.users.delete(a.p.company, a.p.user),
  partnerUsageReport: (c) => c.reports.usage(),
  partnerTrainingReport: (c, a) => c.reports.training(a.q),
  partnerPhishingReport: (c, a) => c.reports.phishing(a.q),
  partnerSmsReport: (c, a) => c.reports.sms(a.q),
  partnerVoiceReport: (c, a) => c.reports.voice(a.q),
  partnerListDeadAccounts: (c, a) => c.deadAccounts.list(a.q),
  partnerGetDeadAccount: (c, a) => c.deadAccounts.get(a.p.lifecycle),
  partnerDismissDeadAccount: (c, a) => c.deadAccounts.dismiss(a.p.lifecycle),
  partnerReactivateDeadAccount: (c, a) => c.deadAccounts.reactivate(a.p.lifecycle),
  partnerRemoveDeadAccountNow: (c, a) => c.deadAccounts.removeNow(a.p.lifecycle),
};

/** Every Company API operation and the client method that performs it. */
const companyCalls: Record<string, CompanyCall> = {
  companyIssueToken: (c) => c.oauth.issueToken(),
  companyListUsers: (c, a) => c.users.list(a.q),
  companyCreateUser: (c, a) => c.users.create(a.b),
  companyBulkCreateUsers: (c, a) => c.users.bulkCreate(a.b),
  companyGetUser: (c, a) => c.users.get(a.p.user, a.q),
  companyUpdateUser: (c, a) => c.users.update(a.p.user, a.b),
  companyRemoveUser: (c, a) => c.users.delete(a.p.user),
  companyGetUserTraining: (c, a) => c.users.training(a.p.user),
  companyGetUserPhishing: (c, a) => c.users.phishing(a.p.user),
  companyTrainingReport: (c, a) => c.reports.training(a.q),
  companyPhishingReport: (c, a) => c.reports.phishing(a.q),
  companySmsReport: (c, a) => c.reports.sms(a.q),
  companyVoiceReport: (c, a) => c.reports.voice(a.q),
  companyRiskScores: (c) => c.reports.riskScores(),
  companyGovernanceReport: (c, a) => c.reports.governance(a.q),
  companyListGovernanceEvidence: (c, a) => c.governance.evidence(a.q),
  companyListCompliancePacks: (c) => c.governance.compliancePacks(),
  companyGetControlEvidence: (c, a) => c.governance.controlEvidence(a.p.control),
  companyListSiemConnectors: (c) => c.governance.siemConnectors.list(),
  companyCreateSiemConnector: (c, a) => c.governance.siemConnectors.create(a.b),
  companyGetSiemConnector: (c, a) => c.governance.siemConnectors.get(a.p.connector),
  companyUpdateSiemConnector: (c, a) => c.governance.siemConnectors.update(a.p.connector, a.b),
  companyDeleteSiemConnector: (c, a) => c.governance.siemConnectors.delete(a.p.connector),
  companyPauseSiemConnector: (c, a) => c.governance.siemConnectors.pause(a.p.connector),
  companyResumeSiemConnector: (c, a) => c.governance.siemConnectors.resume(a.p.connector),
  companyTestSiemConnector: (c, a) => c.governance.siemConnectors.test(a.p.connector),
  companySiemHealth: (c) => c.governance.siemConnectors.health(),
  companyListSiemDeliveries: (c, a) => c.governance.siemConnectors.deliveries(a.p.connector, a.q),
  companyRetrySiemDelivery: (c, a) => c.governance.siemConnectors.retryDelivery(a.p.connector, a.p.delivery),
  companyRetrySiemDeliveries: (c, a) => c.governance.siemConnectors.retryDeliveries(a.p.connector),
  companyListEvidenceExports: (c) => c.governance.evidenceExports.list(),
  companyCreateEvidenceExport: (c, a) => c.governance.evidenceExports.create(a.b),
  // The download returns the file as bytes; parsed here so it can be compared with the spec example.
  companyDownloadEvidenceExport: async (c, a) =>
    JSON.parse(new TextDecoder().decode((await c.governance.evidenceExports.download(a.p.export)).content)),
};

type Clients = { partner: PartnerClient; company: CompanyClient };

const tokenOperations = new Set(['partnerIssueToken', 'companyIssueToken']);

function expectedPath(template: string, params: Record<string, any>): string {
  return template.replace(/\{([^}]+)\}/g, (_m, name: string) => encodeURIComponent(String(params[name])));
}

function clientsFor(
  mock: MockApi,
  tokenOperation: string | undefined,
): { partner: PartnerClient; company: CompanyClient } {
  const common = { baseUrl: BASE_URL, fetch: mock.fetch, env: false as const };
  if (tokenOperation !== undefined) {
    // The credentials and scopes of the spec's token request example, so the body can be compared to it.
    const example = requestExample(tokenOperation);
    const credentials = {
      clientId: example.client_id,
      clientSecret: example.client_secret,
      scopes: example.scope,
    };
    return {
      partner: new PartnerClient({ ...credentials, ...common }),
      company: new CompanyClient({ ...credentials, ...common }),
    };
  }
  return {
    partner: new PartnerClient({ apiKey: PARTNER_KEY, ...common }),
    company: new CompanyClient({ apiKey: COMPANY_KEY, ...common }),
  };
}

describe('spec parity', () => {
  const specIds = specOperations.map((o) => o.id).sort();

  it('implements every operation of the spec, and only those', () => {
    expect([...Object.keys(partnerCalls), ...Object.keys(companyCalls)].sort()).toEqual(specIds);
  });

  it('has a generated operation table that matches the spec (method and path)', () => {
    expect(Object.keys(operationInfo).sort()).toEqual(specIds);
    for (const op of specOperations) {
      const info = operationInfo[op.id as keyof typeof operationInfo];
      expect({ method: info.method, path: info.path }).toEqual({ method: op.method, path: op.path });
      expect(info.authenticated).toBe(
        !(Array.isArray(op.operation.security) && op.operation.security.length === 0),
      );
    }
  });

  it('documents every operation in the README', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    for (const id of specIds) expect(readme, id).toContain(`\`${id}\``);
  });

  it('serves only Partner and Company API paths', () => {
    for (const op of specOperations) expect(op.path).toMatch(/^\/api\/v1\/(reseller|company)\//);
  });
});

describe.each([
  ...Object.entries(partnerCalls).map(([id, call]) => ({
    id,
    api: 'partner',
    run: (c: Clients, a: Args) => call(c.partner, a),
  })),
  ...Object.entries(companyCalls).map(([id, call]) => ({
    id,
    api: 'company',
    run: (c: Clients, a: Args) => call(c.company, a),
  })),
])('$id', ({ id, api, run }) => {
  it('sends the request described by the spec and returns the response body', async () => {
    const op = specOperation(id);
    const isToken = tokenOperations.has(id);
    const mock = new MockApi();
    const clients = clientsFor(mock, isToken ? id : undefined);
    const args: Args = { p: pathExamples(id), q: queryExamples(id), b: requestExample(id) };

    const result = await run(clients, args);

    expect(mock.calls).toHaveLength(1);
    const sent = mock.calls[0]!;
    expect(sent.operationId).toBe(id);
    expect(sent.method).toBe(op.method);
    expect(sent.url.origin).toBe(BASE_URL);
    expect(sent.url.pathname).toBe(expectedPath(op.path, args.p));
    expect(Object.fromEntries(sent.url.searchParams)).toEqual(
      Object.fromEntries(Object.entries(args.q).map(([k, v]) => [k, String(v)])),
    );
    expect(sent.headers.get('accept')).toBe('application/json');

    if (isToken) {
      expect(sent.headers.get('authorization')).toBeNull();
      expect(sent.body).toEqual(requestExample(id));
    } else {
      expect(sent.headers.get('authorization')).toBe(
        `Bearer ${api === 'partner' ? PARTNER_KEY : COMPANY_KEY}`,
      );
      expect(sent.body).toEqual(args.b);
    }
    if (sent.body !== undefined) expect(sent.headers.get('content-type')).toBe('application/json');

    expect(result).toEqual(successExample(id).body);
  });
});
