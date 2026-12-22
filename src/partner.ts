import type { ClientOptions } from './config.js';
import type {
  DeadAccountLifecycle,
  PartnerCompany,
  PartnerTokenResponse,
  PartnerUser,
} from './generated/models.js';
import { Transport } from './http.js';
import type { TokenRequestOptions } from './http.js';
import { ITERATE_PER_PAGE, paginate } from './pagination.js';
import type {
  DateRangeQuery,
  OperationBody as Body,
  OperationQuery as Query,
  OperationResponse as Res,
  RequestOptions,
} from './types.js';

/** A numeric resource ID (a numeric string is accepted too). */
export type Id = number | string;

/** OAuth client credentials token endpoint of the Partner API. */
export class PartnerOAuth {
  constructor(private readonly transport: Transport) {}

  /**
   * `POST /api/v1/reseller/oauth/token`: exchanges the configured client ID and secret for an
   * access token (24 hours). The client does this by itself when needed; call it only to check
   * credentials or to see the granted scopes.
   */
  async issueToken(options?: TokenRequestOptions): Promise<PartnerTokenResponse> {
    return this.transport.issueToken(options);
  }
}

/** Seat allocation of one company. Scopes: `seats:read`, `seats:write`. */
export class PartnerCompanySeats {
  constructor(private readonly transport: Transport) {}

  /** `GET /companies/{company}/seats` (seats:read). */
  get(companyId: Id, options?: RequestOptions): Promise<Res<'partnerGetCompanySeats'>> {
    return this.transport.call('partnerGetCompanySeats', { path: { company: companyId }, options });
  }

  /** `PATCH /companies/{company}/seats` (seats:write): set the seat limit and its type. */
  update(
    companyId: Id,
    body: Body<'partnerUpdateCompanySeats'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerUpdateCompanySeats'>> {
    return this.transport.call('partnerUpdateCompanySeats', { path: { company: companyId }, body, options });
  }

  /** `POST /companies/{company}/seats/sync` (seats:write): recount the seats in use. */
  sync(companyId: Id, options?: RequestOptions): Promise<Res<'partnerSyncCompanySeats'>> {
    return this.transport.call('partnerSyncCompanySeats', { path: { company: companyId }, options });
  }
}

/** Users of one client company. Scopes: `users:read`, `users:write`, `users:delete`. */
export class PartnerCompanyUsers {
  constructor(private readonly transport: Transport) {}

  /** `GET /companies/{company}/users` (users:read): one page of users. */
  list(
    companyId: Id,
    query?: Query<'partnerListUsers'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerListUsers'>> {
    return this.transport.call('partnerListUsers', { path: { company: companyId }, query, options });
  }

  /** Every user of the company, page by page (users:read). */
  iterate(
    companyId: Id,
    query?: Omit<Query<'partnerListUsers'>, 'page'>,
    options?: RequestOptions,
  ): AsyncGenerator<PartnerUser, void, undefined> {
    return paginate((page) => this.list(companyId, { per_page: ITERATE_PER_PAGE, ...query, page }, options));
  }

  /** `POST /companies/{company}/users` (users:write). */
  create(
    companyId: Id,
    body: Body<'partnerCreateUser'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerCreateUser'>> {
    return this.transport.call('partnerCreateUser', { path: { company: companyId }, body, options });
  }

  /** `GET /companies/{company}/users/{user}` (users:read). */
  get(companyId: Id, userId: Id, options?: RequestOptions): Promise<Res<'partnerGetUser'>> {
    return this.transport.call('partnerGetUser', { path: { company: companyId, user: userId }, options });
  }

  /** `PUT /companies/{company}/users/{user}` (users:write). */
  update(
    companyId: Id,
    userId: Id,
    body: Body<'partnerUpdateUser'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerUpdateUser'>> {
    return this.transport.call('partnerUpdateUser', {
      path: { company: companyId, user: userId },
      body,
      options,
    });
  }

  /** `PATCH /companies/{company}/users/{user}` (users:write). */
  patch(
    companyId: Id,
    userId: Id,
    body: Body<'partnerPatchUser'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerPatchUser'>> {
    return this.transport.call('partnerPatchUser', {
      path: { company: companyId, user: userId },
      body,
      options,
    });
  }

  /** `DELETE /companies/{company}/users/{user}` (users:delete): remove the user from the company. */
  delete(companyId: Id, userId: Id, options?: RequestOptions): Promise<Res<'partnerRemoveUser'>> {
    return this.transport.call('partnerRemoveUser', { path: { company: companyId, user: userId }, options });
  }
}

/** Client companies. Scopes: `companies:read`, `companies:write`, `companies:delete`. */
export class PartnerCompanies {
  readonly seats: PartnerCompanySeats;
  readonly users: PartnerCompanyUsers;

  constructor(private readonly transport: Transport) {
    this.seats = new PartnerCompanySeats(transport);
    this.users = new PartnerCompanyUsers(transport);
  }

  /** `GET /companies` (companies:read): one page of companies. */
  list(
    query?: Query<'partnerListCompanies'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerListCompanies'>> {
    return this.transport.call('partnerListCompanies', { query, options });
  }

  /** Every company, page by page (companies:read). */
  iterate(
    query?: Omit<Query<'partnerListCompanies'>, 'page'>,
    options?: RequestOptions,
  ): AsyncGenerator<PartnerCompany, void, undefined> {
    return paginate((page) => this.list({ per_page: ITERATE_PER_PAGE, ...query, page }, options));
  }

  /** `POST /companies` (companies:write). */
  create(body: Body<'partnerCreateCompany'>, options?: RequestOptions): Promise<Res<'partnerCreateCompany'>> {
    return this.transport.call('partnerCreateCompany', { body, options });
  }

  /** `GET /companies/{company}` (companies:read). */
  get(companyId: Id, options?: RequestOptions): Promise<Res<'partnerGetCompany'>> {
    return this.transport.call('partnerGetCompany', { path: { company: companyId }, options });
  }

  /** `PUT /companies/{company}` (companies:write). */
  update(
    companyId: Id,
    body: Body<'partnerUpdateCompany'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerUpdateCompany'>> {
    return this.transport.call('partnerUpdateCompany', { path: { company: companyId }, body, options });
  }

  /** `PATCH /companies/{company}` (companies:write). */
  patch(
    companyId: Id,
    body: Body<'partnerPatchCompany'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerPatchCompany'>> {
    return this.transport.call('partnerPatchCompany', { path: { company: companyId }, body, options });
  }

  /** `DELETE /companies/{company}` (companies:delete). */
  delete(companyId: Id, options?: RequestOptions): Promise<Res<'partnerDeleteCompany'>> {
    return this.transport.call('partnerDeleteCompany', { path: { company: companyId }, options });
  }

  /** `POST /companies/{company}/suspend` (companies:write). */
  suspend(
    companyId: Id,
    body: Body<'partnerSuspendCompany'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerSuspendCompany'>> {
    return this.transport.call('partnerSuspendCompany', { path: { company: companyId }, body, options });
  }

  /** `POST /companies/{company}/unsuspend` (companies:write). */
  unsuspend(companyId: Id, options?: RequestOptions): Promise<Res<'partnerUnsuspendCompany'>> {
    return this.transport.call('partnerUnsuspendCompany', { path: { company: companyId }, options });
  }
}

/** The partner seat pool. Scope: `seats:read`. */
export class PartnerSeats {
  constructor(private readonly transport: Transport) {}

  /** `GET /seats/summary` (seats:read). */
  summary(options?: RequestOptions): Promise<Res<'partnerGetSeatSummary'>> {
    return this.transport.call('partnerGetSeatSummary', { options });
  }
}

/** Cross-company reports. Scope: `reports:read`. */
export class PartnerReports {
  constructor(private readonly transport: Transport) {}

  /** `GET /reports/usage`: seat usage per company. */
  usage(options?: RequestOptions): Promise<Res<'partnerUsageReport'>> {
    return this.transport.call('partnerUsageReport', { options });
  }

  /** `GET /reports/training` (default: the last three months). */
  training(query?: DateRangeQuery, options?: RequestOptions): Promise<Res<'partnerTrainingReport'>> {
    return this.transport.call('partnerTrainingReport', { query, options });
  }

  /** `GET /reports/phishing`: e-mail phishing simulations. */
  phishing(query?: DateRangeQuery, options?: RequestOptions): Promise<Res<'partnerPhishingReport'>> {
    return this.transport.call('partnerPhishingReport', { query, options });
  }

  /** `GET /reports/phishing-sms`: SMS phishing simulations. */
  sms(query?: DateRangeQuery, options?: RequestOptions): Promise<Res<'partnerSmsReport'>> {
    return this.transport.call('partnerSmsReport', { query, options });
  }

  /** `GET /reports/phishing-voice`: voice phishing simulations. */
  voice(query?: DateRangeQuery, options?: RequestOptions): Promise<Res<'partnerVoiceReport'>> {
    return this.transport.call('partnerVoiceReport', { query, options });
  }
}

/** Dead-account lifecycles. Scopes: `reports:read`, `users:write`, `users:delete`. */
export class PartnerDeadAccounts {
  constructor(private readonly transport: Transport) {}

  /** `GET /dead-accounts` (reports:read): one page of lifecycles. */
  list(
    query?: Query<'partnerListDeadAccounts'>,
    options?: RequestOptions,
  ): Promise<Res<'partnerListDeadAccounts'>> {
    return this.transport.call('partnerListDeadAccounts', { query, options });
  }

  /** Every lifecycle matching the filters, page by page (reports:read). */
  iterate(
    query?: Omit<Query<'partnerListDeadAccounts'>, 'page'>,
    options?: RequestOptions,
  ): AsyncGenerator<DeadAccountLifecycle, void, undefined> {
    return paginate((page) => this.list({ per_page: ITERATE_PER_PAGE, ...query, page }, options));
  }

  /** `GET /dead-accounts/{lifecycle}` (reports:read). */
  get(lifecycleId: Id, options?: RequestOptions): Promise<Res<'partnerGetDeadAccount'>> {
    return this.transport.call('partnerGetDeadAccount', { path: { lifecycle: lifecycleId }, options });
  }

  /** `POST /dead-accounts/{lifecycle}/dismiss` (users:write). */
  dismiss(lifecycleId: Id, options?: RequestOptions): Promise<Res<'partnerDismissDeadAccount'>> {
    return this.transport.call('partnerDismissDeadAccount', { path: { lifecycle: lifecycleId }, options });
  }

  /** `POST /dead-accounts/{lifecycle}/reactivate` (users:write). */
  reactivate(lifecycleId: Id, options?: RequestOptions): Promise<Res<'partnerReactivateDeadAccount'>> {
    return this.transport.call('partnerReactivateDeadAccount', { path: { lifecycle: lifecycleId }, options });
  }

  /** `DELETE /dead-accounts/{lifecycle}/remove-now` (users:delete). */
  removeNow(lifecycleId: Id, options?: RequestOptions): Promise<Res<'partnerRemoveDeadAccountNow'>> {
    return this.transport.call('partnerRemoveDeadAccountNow', { path: { lifecycle: lifecycleId }, options });
  }
}

/**
 * Client of the empowsec Partner (Reseller) API, `https://app.empowsec.com/api/v1/reseller`.
 *
 * ```ts
 * const client = new PartnerClient({ apiKey: process.env.EMPOWSEC_API_KEY });
 * for await (const company of client.companies.iterate()) console.log(company.name);
 * ```
 */
export class PartnerClient {
  readonly oauth: PartnerOAuth;
  readonly companies: PartnerCompanies;
  readonly seats: PartnerSeats;
  readonly reports: PartnerReports;
  readonly deadAccounts: PartnerDeadAccounts;
  private readonly transport: Transport;

  constructor(options: ClientOptions = {}) {
    this.transport = new Transport('partner', options);
    this.oauth = new PartnerOAuth(this.transport);
    this.companies = new PartnerCompanies(this.transport);
    this.seats = new PartnerSeats(this.transport);
    this.reports = new PartnerReports(this.transport);
    this.deadAccounts = new PartnerDeadAccounts(this.transport);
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
