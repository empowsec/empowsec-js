import type { ClientOptions } from './config.js';
import type { CompanyTokenResponse, CompanyUser } from './generated/models.js';
import { Transport } from './http.js';
import type { TokenRequestOptions } from './http.js';
import { ITERATE_PER_PAGE, paginate } from './pagination.js';
import type { Id } from './partner.js';
import type {
  DateRangeQuery,
  OperationBody as Body,
  OperationQuery as Query,
  OperationResponse as Res,
  RequestOptions,
} from './types.js';

/** OAuth client credentials token endpoint of the Company API. */
export class CompanyOAuth {
  constructor(private readonly transport: Transport) {}

  /**
   * `POST /api/v1/company/oauth/token`: exchanges the configured client ID and secret for an
   * access token (24 hours). The client does this by itself when needed; call it only to check
   * credentials or to see the granted scopes.
   */
  async issueToken(options?: TokenRequestOptions): Promise<CompanyTokenResponse> {
    return (await this.transport.issueToken(options)) as CompanyTokenResponse;
  }
}

/** Users of your company. Scopes: `users:read`, `users:write`, `users:delete` (see each method). */
export class CompanyUsers {
  constructor(private readonly transport: Transport) {}

  /** `GET /users` (users:read): one page of users. */
  list(query?: Query<'companyListUsers'>, options?: RequestOptions): Promise<Res<'companyListUsers'>> {
    return this.transport.call('companyListUsers', { query, options });
  }

  /** Every user matching the filters, page by page (users:read). */
  iterate(
    query?: Omit<Query<'companyListUsers'>, 'page'>,
    options?: RequestOptions,
  ): AsyncGenerator<CompanyUser, void, undefined> {
    return paginate((page) => this.list({ per_page: ITERATE_PER_PAGE, ...query, page }, options));
  }

  /** `POST /users` (users:write). */
  create(body: Body<'companyCreateUser'>, options?: RequestOptions): Promise<Res<'companyCreateUser'>> {
    return this.transport.call('companyCreateUser', { body, options });
  }

  /** `POST /users/bulk` (users:write): up to 100 users in one request. */
  bulkCreate(
    body: Body<'companyBulkCreateUsers'>,
    options?: RequestOptions,
  ): Promise<Res<'companyBulkCreateUsers'>> {
    return this.transport.call('companyBulkCreateUsers', { body, options });
  }

  /** `GET /users/{user}` (users:read). `include_summary: false` leaves out the summaries. */
  get(userId: Id, query?: Query<'companyGetUser'>, options?: RequestOptions): Promise<Res<'companyGetUser'>> {
    return this.transport.call('companyGetUser', { path: { user: userId }, query, options });
  }

  /** `PUT /users/{user}` (users:write). */
  update(
    userId: Id,
    body: Body<'companyUpdateUser'>,
    options?: RequestOptions,
  ): Promise<Res<'companyUpdateUser'>> {
    return this.transport.call('companyUpdateUser', { path: { user: userId }, body, options });
  }

  /** `DELETE /users/{user}` (users:delete): remove the user from your company. */
  delete(userId: Id, options?: RequestOptions): Promise<Res<'companyRemoveUser'>> {
    return this.transport.call('companyRemoveUser', { path: { user: userId }, options });
  }

  /** `GET /users/{user}/training` (training:read or users:read): assignments and progress of one user. */
  training(userId: Id, options?: RequestOptions): Promise<Res<'companyGetUserTraining'>> {
    return this.transport.call('companyGetUserTraining', { path: { user: userId }, options });
  }

  /** `GET /users/{user}/phishing` (phishing:read or users:read): simulation results of one user. */
  phishing(userId: Id, options?: RequestOptions): Promise<Res<'companyGetUserPhishing'>> {
    return this.transport.call('companyGetUserPhishing', { path: { user: userId }, options });
  }
}

/**
 * Aggregate reports. Scopes: training `reports:read` or `training:read`; phishing, SMS, voice and
 * risk scores `phishing:read` or `reports:read`; governance `reports:read` or
 * `mail_security.governance:read`.
 */
export class CompanyReports {
  constructor(private readonly transport: Transport) {}

  /** `GET /reports/training` (default: the last three months). */
  training(query?: DateRangeQuery, options?: RequestOptions): Promise<Res<'companyTrainingReport'>> {
    return this.transport.call('companyTrainingReport', { query, options });
  }

  /** `GET /reports/phishing`: e-mail phishing simulations. */
  phishing(query?: DateRangeQuery, options?: RequestOptions): Promise<Res<'companyPhishingReport'>> {
    return this.transport.call('companyPhishingReport', { query, options });
  }

  /** `GET /reports/phishing-sms`: SMS phishing simulations. */
  sms(query?: DateRangeQuery, options?: RequestOptions): Promise<Res<'companySmsReport'>> {
    return this.transport.call('companySmsReport', { query, options });
  }

  /** `GET /reports/phishing-voice`: voice phishing simulations. */
  voice(query?: DateRangeQuery, options?: RequestOptions): Promise<Res<'companyVoiceReport'>> {
    return this.transport.call('companyVoiceReport', { query, options });
  }

  /** `GET /reports/risk-scores`: risk score distribution. */
  riskScores(options?: RequestOptions): Promise<Res<'companyRiskScores'>> {
    return this.transport.call('companyRiskScores', { options });
  }

  /** `GET /reports/governance`: mail-security governance report (needs mail security). */
  governance(
    query?: Query<'companyGovernanceReport'>,
    options?: RequestOptions,
  ): Promise<Res<'companyGovernanceReport'>> {
    return this.transport.call('companyGovernanceReport', { query, options });
  }
}

/** SIEM connectors of the governance evidence feed. */
export class CompanySiemConnectors {
  constructor(private readonly transport: Transport) {}

  /** `GET /governance/siem-connectors/health` (governance:read). */
  health(options?: RequestOptions): Promise<Res<'companySiemHealth'>> {
    return this.transport.call('companySiemHealth', { options });
  }

  /** `POST /governance/siem-connectors/{connector}/test` (governance:write): configuration check. */
  test(connectorId: Id, options?: RequestOptions): Promise<Res<'companyTestSiemConnector'>> {
    return this.transport.call('companyTestSiemConnector', { path: { connector: connectorId }, options });
  }
}

/** Signed auditor evidence exports. */
export class CompanyEvidenceExports {
  constructor(private readonly transport: Transport) {}

  /** `GET /governance/evidence-exports` (governance:read). */
  list(options?: RequestOptions): Promise<Res<'companyListEvidenceExports'>> {
    return this.transport.call('companyListEvidenceExports', { options });
  }

  /** `POST /governance/evidence-exports` (governance:write): starts an export (202). */
  create(
    body?: Body<'companyCreateEvidenceExport'>,
    options?: RequestOptions,
  ): Promise<Res<'companyCreateEvidenceExport'>> {
    return this.transport.call('companyCreateEvidenceExport', { body: body ?? {}, options });
  }
}

/**
 * Mail-security governance evidence. Scopes: `governance:read` / `governance:write` (or the
 * `mail_security.governance:*` equivalents); the company needs mail security.
 */
export class CompanyGovernance {
  readonly siemConnectors: CompanySiemConnectors;
  readonly evidenceExports: CompanyEvidenceExports;

  constructor(private readonly transport: Transport) {
    this.siemConnectors = new CompanySiemConnectors(transport);
    this.evidenceExports = new CompanyEvidenceExports(transport);
  }

  /** `GET /governance/evidence` (governance:read): evidence events, newest first (`limit` up to 250). */
  evidence(
    query?: Query<'companyListGovernanceEvidence'>,
    options?: RequestOptions,
  ): Promise<Res<'companyListGovernanceEvidence'>> {
    return this.transport.call('companyListGovernanceEvidence', { query, options });
  }

  /** `GET /governance/compliance-packs` (governance:read). */
  compliancePacks(options?: RequestOptions): Promise<Res<'companyListCompliancePacks'>> {
    return this.transport.call('companyListCompliancePacks', { options });
  }

  /** `GET /governance/compliance-controls/{control}/evidence` (governance:read). */
  controlEvidence(controlId: Id, options?: RequestOptions): Promise<Res<'companyGetControlEvidence'>> {
    return this.transport.call('companyGetControlEvidence', { path: { control: controlId }, options });
  }
}

/**
 * Client of the EmpowSec Company API, `https://app.empowsec.com/api/v1/company`.
 *
 * ```ts
 * const client = new CompanyClient({
 *   clientId: process.env.EMPOWSEC_CLIENT_ID,
 *   clientSecret: process.env.EMPOWSEC_CLIENT_SECRET,
 * });
 * const report = await client.reports.training({ start_date: '2026-09-01' });
 * ```
 */
export class CompanyClient {
  readonly oauth: CompanyOAuth;
  readonly users: CompanyUsers;
  readonly reports: CompanyReports;
  readonly governance: CompanyGovernance;
  private readonly transport: Transport;

  constructor(options: ClientOptions = {}) {
    this.transport = new Transport('company', options);
    this.oauth = new CompanyOAuth(this.transport);
    this.users = new CompanyUsers(this.transport);
    this.reports = new CompanyReports(this.transport);
    this.governance = new CompanyGovernance(this.transport);
  }

  /** The origin requests are sent to. */
  get baseUrl(): string {
    return this.transport.baseUrl;
  }

  /** `apiKey` or `oauth`, depending on the credentials in use. */
  get authMode(): 'apiKey' | 'oauth' {
    return this.transport.authMode;
  }
}
