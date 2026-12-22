import type { ClientOptions } from './config.js';
import type { CompanyTokenResponse, CompanyUser } from './generated/models.js';
import { sha256Hex } from './checksum.js';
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

/**
 * SIEM connectors of the governance evidence feed: each new evidence event that matches a
 * connector's filters is sent to its HTTPS endpoint (webhook, Splunk HEC, Microsoft Sentinel relay,
 * Elastic). Managing them needs `governance.siem:write`; listing and reading also work with
 * `governance:read` or `mail_security.governance:read`. Secrets are write-only: responses only say
 * whether one is set, and show `endpoint_url` as `scheme://host[:port]` (with `/...` when more was
 * saved).
 */
export class CompanySiemConnectors {
  constructor(private readonly transport: Transport) {}

  /** `GET /governance/siem-connectors`: every connector, oldest first. */
  list(options?: RequestOptions): Promise<Res<'companyListSiemConnectors'>> {
    return this.transport.call('companyListSiemConnectors', { options });
  }

  /**
   * `POST /governance/siem-connectors` (governance.siem:write). At most 10 per organization (422
   * `SIEM_CONNECTOR_LIMIT_REACHED`). `token` is required for `splunk_hec` and `elastic_ecs`.
   */
  create(
    body: Body<'companyCreateSiemConnector'>,
    options?: RequestOptions,
  ): Promise<Res<'companyCreateSiemConnector'>> {
    return this.transport.call('companyCreateSiemConnector', { body, options });
  }

  /** `GET /governance/siem-connectors/{connector}`. */
  get(connectorId: Id, options?: RequestOptions): Promise<Res<'companyGetSiemConnector'>> {
    return this.transport.call('companyGetSiemConnector', { path: { connector: connectorId }, options });
  }

  /**
   * `PATCH /governance/siem-connectors/{connector}` (governance.siem:write): send only what
   * changes; an empty or missing secret keeps the saved one. The type cannot be changed. A new
   * `endpoint_url` must be the full address, sent together with the `token` (or
   * `authorization_header`) again when one is saved, otherwise the API answers 422.
   */
  update(
    connectorId: Id,
    body: Body<'companyUpdateSiemConnector'>,
    options?: RequestOptions,
  ): Promise<Res<'companyUpdateSiemConnector'>> {
    return this.transport.call('companyUpdateSiemConnector', {
      path: { connector: connectorId },
      body,
      options,
    });
  }

  /**
   * `DELETE /governance/siem-connectors/{connector}` (governance.siem:write): deletes the connector
   * and its credentials; events it has not received yet are dropped.
   */
  async delete(connectorId: Id, options?: RequestOptions): Promise<void> {
    await this.transport.call('companyDeleteSiemConnector', { path: { connector: connectorId }, options });
  }

  /** `POST /governance/siem-connectors/{connector}/pause` (governance.siem:write): stop sending at once. */
  pause(connectorId: Id, options?: RequestOptions): Promise<Res<'companyPauseSiemConnector'>> {
    return this.transport.call('companyPauseSiemConnector', { path: { connector: connectorId }, options });
  }

  /** `POST /governance/siem-connectors/{connector}/resume` (governance.siem:write): send the waiting events. */
  resume(connectorId: Id, options?: RequestOptions): Promise<Res<'companyResumeSiemConnector'>> {
    return this.transport.call('companyResumeSiemConnector', { path: { connector: connectorId }, options });
  }

  /**
   * `POST /governance/siem-connectors/{connector}/test` (governance.siem:write): sends one real
   * test event and returns the endpoint's answer. The HTTP status is 200 whatever the endpoint
   * answered: check `data.ok`, `data.status` and `data.error_code` (`NOT_SENT`, `NO_RESPONSE`,
   * `HTTP_ERROR`, see `SiemTestErrorCode`). Up to 5 tests per connector a minute.
   */
  test(connectorId: Id, options?: RequestOptions): Promise<Res<'companyTestSiemConnector'>> {
    return this.transport.call('companyTestSiemConnector', { path: { connector: connectorId }, options });
  }

  /** `GET /governance/siem-connectors/health` (governance:read): delivery health of every connector. */
  health(options?: RequestOptions): Promise<Res<'companySiemHealth'>> {
    return this.transport.call('companySiemHealth', { options });
  }

  /**
   * `GET /governance/siem-connectors/{connector}/deliveries`: the connector's deliveries, newest
   * first (`status` filter, `limit` 1-250, default 50).
   */
  deliveries(
    connectorId: Id,
    query?: Query<'companyListSiemDeliveries'>,
    options?: RequestOptions,
  ): Promise<Res<'companyListSiemDeliveries'>> {
    return this.transport.call('companyListSiemDeliveries', {
      path: { connector: connectorId },
      query,
      options,
    });
  }

  /**
   * `POST /governance/siem-connectors/{connector}/deliveries/{delivery}/retry`
   * (governance.siem:write): queue one `failed`, `dead_letter` or `disabled` delivery again
   * (`data.retried` is 0 when it was in another state or has expired).
   */
  retryDelivery(
    connectorId: Id,
    deliveryId: Id,
    options?: RequestOptions,
  ): Promise<Res<'companyRetrySiemDelivery'>> {
    return this.transport.call('companyRetrySiemDelivery', {
      path: { connector: connectorId, delivery: deliveryId },
      options,
    });
  }

  /**
   * `POST /governance/siem-connectors/{connector}/deliveries/retry` (governance.siem:write): queue
   * every `failed`, `dead_letter` and `disabled` delivery of the connector again.
   */
  retryDeliveries(connectorId: Id, options?: RequestOptions): Promise<Res<'companyRetrySiemDeliveries'>> {
    return this.transport.call('companyRetrySiemDeliveries', { path: { connector: connectorId }, options });
  }
}

/** A downloaded evidence export file. */
export interface EvidenceExportDownload {
  /** The file exactly as the API sent it (a JSON bundle, see `EvidenceExportBundle`). */
  content: Uint8Array;
  /** File name from `Content-Disposition`, for example `empowsec-evidence-export-16-2026-11-30.json`. */
  filename: string;
  /** SHA-256 (hex) from `X-EmpowSec-Checksum-SHA256`; `undefined` when the header was missing. */
  checksumSha256: string | undefined;
  /** Resolves `true` when the SHA-256 of `content` equals `checksumSha256` (`false` without a checksum). */
  verify(): Promise<boolean>;
}

/** The file name of a `Content-Disposition` header, without any directory part. */
export function filenameFromContentDisposition(header: string | null): string | undefined {
  if (header === null) return undefined;
  let name: string | undefined;
  const extended = /filename\*\s*=\s*([^;]+)/i.exec(header);
  if (extended?.[1] !== undefined) {
    const value = extended[1].trim().replace(/^[^']*'[^']*'/, '');
    try {
      name = decodeURIComponent(value);
    } catch {
      name = value;
    }
  } else {
    const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(header);
    name = (plain?.[2] ?? plain?.[1])?.trim();
  }
  const base = name?.split(/[\\/]/).pop()?.trim();
  return base === undefined || base === '' || base === '.' || base === '..' ? undefined : base;
}

/** Signed auditor evidence exports. */
export class CompanyEvidenceExports {
  constructor(private readonly transport: Transport) {}

  /** `GET /governance/evidence-exports` (governance:read): the latest 100 exports with their status. */
  list(options?: RequestOptions): Promise<Res<'companyListEvidenceExports'>> {
    return this.transport.call('companyListEvidenceExports', { options });
  }

  /**
   * `POST /governance/evidence-exports` (governance:write): creates an export (202). `from` and
   * `to` take a date (`YYYY-MM-DD`) or an ISO 8601 date and time; a date alone as `to` includes
   * that whole day (UTC).
   */
  create(
    body?: Body<'companyCreateEvidenceExport'>,
    options?: RequestOptions,
  ): Promise<Res<'companyCreateEvidenceExport'>> {
    return this.transport.call('companyCreateEvidenceExport', { body: body ?? {}, options });
  }

  /**
   * `GET /governance/evidence-exports/{export}/download` (governance:read): the export file exactly
   * as stored, with its SHA-256 checksum. Call `verify()` before you hand the file on. Errors: 404
   * `NOT_FOUND`, 409 `EXPORT_NOT_READY` (`ConflictError`), 410 `EXPORT_EXPIRED` or
   * `EXPORT_FILE_UNAVAILABLE` (`GoneError`).
   */
  async download(exportId: Id, options?: RequestOptions): Promise<EvidenceExportDownload> {
    const { bytes, headers } = await this.transport.callRaw('companyDownloadEvidenceExport', {
      path: { export: exportId },
      options,
    });
    const header = headers.get('x-empowsec-checksum-sha256')?.trim().toLowerCase();
    const checksumSha256 = header === undefined || header === '' ? undefined : header;
    return {
      content: bytes,
      filename:
        filenameFromContentDisposition(headers.get('content-disposition')) ??
        `empowsec-evidence-export-${exportId}.json`,
      checksumSha256,
      verify: async () => checksumSha256 !== undefined && (await sha256Hex(bytes)) === checksumSha256,
    };
  }
}

/**
 * Mail-security governance evidence. Scopes: `governance:read` / `governance:write` (or the
 * `mail_security.governance:*` equivalents), `governance.siem:write` to manage SIEM connectors;
 * the company needs mail security.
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
 * Client of the empowsec Company API, `https://app.empowsec.com/api/v1/company`.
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
