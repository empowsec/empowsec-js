# empowsec-js

TypeScript and JavaScript client for the [EmpowSec](https://empowsec.com) **Partner API** and **Company API**:
security awareness training, phishing simulations (e-mail, SMS, voice), human risk scores and mail-security
governance evidence.

- Every operation of the public API, typed from the [OpenAPI description](https://app.empowsec.com/docs/api/openapi.yaml)
- No runtime dependencies: only standard `fetch`, `URL` and `AbortController`. Node.js 18+ (tested on 18, 20,
  22); other runtimes with a standard `fetch` (Deno, Bun, edge functions) on a best-effort basis
- ES modules and CommonJS, with type declarations
- API keys or OAuth2 client credentials, with automatic token refresh
- Async iterators for paginated lists
- Retries with backoff on 429 and 5xx, honouring `Retry-After`; per-request timeouts and `AbortSignal`
- Typed errors with the API's machine-readable `code`, never containing your credentials

**Who is it for?**

- **Partners (MSPs, resellers)** who manage client companies: onboarding, seat allocation, user management,
  usage and campaign reports across companies (`PartnerClient`).
- **Organizations** using EmpowSec: HR and identity integrations, training and phishing reporting, compliance
  evidence for audits and cyber insurance (`CompanyClient`).

> **Server-side only.** API keys and OAuth client secrets give access to your organization's data. Use this
> package on servers, in scheduled jobs and in serverless functions. Never ship credentials to browsers or
> mobile apps, and never commit them to source control.

## Install

```sh
npm install @empowsec/api
```

Until the first release is on npm, install from GitHub: `npm install github:empowsec/empowsec-js`.

TypeScript projects need the `DOM` library or `@types/node` for the `fetch` types; the declarations work with
every `moduleResolution` (`node16`, `nodenext`, `bundler`, `node10`).

## Authentication and scopes

Both APIs accept an **API key** or an **OAuth2 client** (client credentials grant).

|                             | Partner API                    | Company API                                    |
| --------------------------- | ------------------------------ | ---------------------------------------------- |
| Base path                   | `/api/v1/reseller`             | `/api/v1/company`                              |
| Client class                | `PartnerClient`                | `CompanyClient`                                |
| API key                     | `rsk_...`                      | `csk_...`                                      |
| OAuth access token          | `rst_...` (24 hours)           | `cst_...` (24 hours)                           |
| Where to create credentials | Partner portal, **API Access** | Company settings, **API** page (Company Admin) |

Keys and secrets are shown once, when they are created. Give each integration its own credential with only the
scopes it needs. API access must be part of your plan (otherwise every request answers 403 `API_NOT_INCLUDED`).

- **Partner API scopes:** `companies:read`, `companies:write`, `companies:delete`, `seats:read`, `seats:write`,
  `users:read`, `users:write`, `users:delete`, `reports:read`, `*` (all).
- **Company API scopes:** `users:read`, `users:write`, `users:assign_management_roles`, `users:delete`,
  `training:read`, `phishing:read`, `reports:read`, `governance:read`, `governance:write`,
  `mail_security.governance:read`, `mail_security.governance:write`, `*` (all except
  `users:assign_management_roles`, which must be selected by name).

The scope each method needs is listed in the [operation table](#operations). Details:
[Partner API authentication](https://www.empowsec.com/docs/authentication),
[Company API authentication](https://www.empowsec.com/docs/company/authentication).

```ts
import { CompanyClient, PartnerClient } from '@empowsec/api';

// API key
const partner = new PartnerClient({ apiKey: process.env.EMPOWSEC_API_KEY });

// OAuth client credentials: the client requests the access token and renews it before it expires
const company = new CompanyClient({
  clientId: process.env.EMPOWSEC_CLIENT_ID,
  clientSecret: process.env.EMPOWSEC_CLIENT_SECRET,
  scopes: ['users:read', 'reports:read'], // optional: request fewer scopes than the client has
});

// Or with no options at all: the credentials are read from the environment (see Configuration)
const fromEnv = new CompanyClient();
```

## Quick start

```ts
import { randomUUID } from 'node:crypto';
import { PartnerClient } from '@empowsec/api';

const client = new PartnerClient(); // EMPOWSEC_API_KEY=rsk_...

// One page
const page = await client.companies.list({ search: 'Example', per_page: 50 });
console.log(
  page.meta.total,
  page.data.map((c) => c.name),
);

// Every company, page by page
for await (const company of client.companies.iterate({ status: 'active' })) {
  console.log(company.id, company.name, company.seats_used);
}

// Create a company and its first admin
const { data: created } = await client.companies.create({
  name: 'Example Corp',
  contact_email: 'it@example.com',
  seat_limit: 50,
  seat_limit_type: 'hard',
});
await client.companies.users.create(created.id, {
  name: 'Jane Example',
  email: 'jane@example.com',
  password: `Aa1-${randomUUID()}`, // 8+ characters with upper and lower case and a number
  role: 'Company Admin',
});

// Seats and reports
await client.companies.seats.sync(created.id);
const { data: usage } = await client.reports.usage();
const { data: phishing } = await client.reports.phishing({
  start_date: '2026-09-01',
  end_date: '2026-11-30',
});
```

```ts
import { CompanyClient } from '@empowsec/api';

const client = new CompanyClient(); // EMPOWSEC_API_KEY=csk_... or EMPOWSEC_CLIENT_ID / EMPOWSEC_CLIENT_SECRET

// Add up to 100 users in one request
const result = await client.users.bulkCreate({
  users: [
    { name: 'Jane Example', email: 'jane@example.com', department: 'Finance' },
    { name: 'John Example', email: 'john@example.com', department: 'Sales' },
  ],
  send_invite: true,
});
console.log(result.data.created, result.data.invited, result.data.failed);

// Training and phishing status
const { data: training } = await client.reports.training({ start_date: '2026-09-01' });
const { data: risk } = await client.reports.riskScores();
const { data: user } = await client.users.get(42, { include_summary: true });
```

Requests and responses are typed from the OpenAPI description. Named types of every schema are exported:

```ts
import type { CompanyUser, PartnerCompany, OperationResponse } from '@empowsec/api';

type TrainingReport = OperationResponse<'companyTrainingReport'>;
```

## Examples

Runnable Node.js scripts in [`examples/`](examples) (run `npm install && npm run build` in a clone first):

| Script                                                    | API               | Scopes                                        | What it does                                                                                  |
| --------------------------------------------------------- | ----------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [`list-companies.mjs`](examples/list-companies.mjs)       | Partner           | `companies:read`                              | Lists client companies with their seat usage.                                                 |
| [`sync-seats.mjs`](examples/sync-seats.mjs)               | Partner           | `companies:read`, `seats:read`, `seats:write` | Recounts seats of every company and flags companies over their limit.                         |
| [`export-report-csv.mjs`](examples/export-report-csv.mjs) | Company / Partner | `reports:read` or `users:read`                | Exports the training report by department, the user list, or the partner usage report to CSV. |

```sh
export EMPOWSEC_API_KEY=csk_...   # from your secret store, not typed into scripts
node examples/export-report-csv.mjs company-training --from 2026-09-01 --to 2026-11-30 --out training.csv
```

## Configuration

| Option            | Environment variable     | Default                    | Description                                                                                     |
| ----------------- | ------------------------ | -------------------------- | ----------------------------------------------------------------------------------------------- |
| `apiKey`          | `EMPOWSEC_API_KEY`       |                            | API key (`rsk_...` Partner, `csk_...` Company).                                                 |
| `clientId`        | `EMPOWSEC_CLIENT_ID`     |                            | OAuth client ID.                                                                                |
| `clientSecret`    | `EMPOWSEC_CLIENT_SECRET` |                            | OAuth client secret.                                                                            |
| `scopes`          |                          | all scopes of the client   | Scopes to request for OAuth tokens (array or space-separated string).                           |
| `apiKeyHeader`    |                          | `authorization`            | Send the API key as `Authorization: Bearer` or in `X-API-Key` (`x-api-key`).                    |
| `baseUrl`         | `EMPOWSEC_BASE_URL`      | `https://app.empowsec.com` | API origin. HTTPS only (plain HTTP only for `localhost`, for local mock servers).               |
| `timeoutMs`       |                          | `30000`                    | Time limit of each attempt; `0` disables it.                                                    |
| `maxRetries`      |                          | `2`                        | Retries after the first attempt (see [Retries](#retries-rate-limits-and-timeouts)).             |
| `maxRetryDelayMs` |                          | `60000`                    | Longest wait before a retry; a longer `Retry-After` is not waited for.                          |
| `headers`         |                          |                            | Extra headers on every request (not `Authorization` or `X-API-Key`).                            |
| `fetch`           |                          | global `fetch`             | A custom `fetch` (proxies, instrumentation, tests).                                             |
| `debug`           |                          | `false`                    | Log requests and responses (`true` = `console.error`, or a function). Credentials are redacted. |
| `env`             |                          | `process.env`              | Where to read the environment variables from; `false` ignores the environment.                  |

Explicit options win over environment variables; an API key wins over an OAuth client. On runtimes without
`process.env` (browsers, some edge runtimes), pass the options directly.

Every method also takes a last `options` argument for one request: `{ signal, timeoutMs, maxRetries, headers }`.

```ts
const controller = new AbortController();
setTimeout(() => controller.abort(), 5000);
await client.reports.training({}, { signal: controller.signal, timeoutMs: 10_000 });
```

## Pagination

List endpoints answer `{ data, meta: { current_page, last_page, per_page, total } }`. `list()` returns one page
(`page`, `per_page` up to 100); `iterate()` walks every page (100 per page unless you set `per_page`) and yields
the items. Stop early with `break`: no further pages are requested.

`paginate(fetchPage)` is exported for your own page loops.

## Retries, rate limits and timeouts

Each API key and OAuth client may make **60 requests a minute**; the token endpoints allow 20 a minute.

- **429 Too Many Requests** is retried for every method (the request was not processed), after the
  `Retry-After` seconds the API sends.
- **5xx, 408, timeouts and network errors** are retried only for `GET`, `PUT` and `DELETE` (and token
  requests), with exponential backoff and jitter (0.5 s, 1 s, 2 s, ... up to 8 s). `POST` and `PATCH` are not
  repeated after a server error, because the first attempt may have been processed.
- A **401** with an OAuth access token gets a new token and repeats the request once.
- Redirects are not followed, so credentials never go to another address.

After the last retry the error is thrown (`RateLimitError` carries `retryAfterSeconds` and the
`X-RateLimit-*` values). Large jobs should spread their requests; `iterate()` uses 100 items per page to save
requests.

## Errors

Every error extends `EmpowSecError`. API answers become an `EmpowSecApiError` subclass:

| Class                      | Status | Typical `code`                                                                                            |
| -------------------------- | ------ | --------------------------------------------------------------------------------------------------------- |
| `BadRequestError`          | 400    |                                                                                                           |
| `AuthenticationError`      | 401    | `UNAUTHORIZED`, `invalid_client` (token endpoint)                                                         |
| `PermissionDeniedError`    | 403    | `FORBIDDEN`, `API_NOT_INCLUDED`, `ACCOUNT_SUSPENDED`                                                      |
| `NotFoundError`            | 404    | `NOT_FOUND`                                                                                               |
| `ConflictError`            | 409    |                                                                                                           |
| `UnprocessableEntityError` | 422    | `VALIDATION_ERROR`, `INSUFFICIENT_SEATS`, `SEAT_LIMIT_REACHED`, `INVITATION_SENT`, `ADMIN_PROTECTED`, ... |
| `RateLimitError`           | 429    | `TOO_MANY_REQUESTS`                                                                                       |
| `InternalServerError`      | 5xx    | `SERVER_ERROR`                                                                                            |

Properties: `status`, `code`, `apiMessage` (the server's message), `details` (`error.details`), `fieldErrors`
(invalid fields of a validation error, in both APIs), `body` (the parsed response), `headers`, `method` and
`path`. Other errors: `EmpowSecConfigError` (bad options, missing credentials), `EmpowSecConnectionError`
(network) and `EmpowSecTimeoutError`. An aborted request rejects with your `AbortSignal`'s reason.

```ts
import { UnprocessableEntityError, PermissionDeniedError } from '@empowsec/api';

try {
  await client.users.create({ name: 'Jane Example', email: 'jane@example.com', role: 'End User' });
} catch (error) {
  if (error instanceof UnprocessableEntityError && error.code === 'INVITATION_SENT') {
    // The address already has an account: an invitation was sent instead.
  } else if (error instanceof UnprocessableEntityError && error.code === 'VALIDATION_ERROR') {
    console.error(error.fieldErrors);
  } else if (error instanceof PermissionDeniedError) {
    console.error(`Missing scope or no API access: ${error.apiMessage}`);
  } else {
    throw error;
  }
}
```

Error codes: https://www.empowsec.com/docs/errors

## Troubleshooting

- **401 `UNAUTHORIZED`**: the key or token is wrong, expired or revoked, or was sent to the other API (Partner
  keys start with `rsk_`, Company keys with `csk_`; the client refuses a key of the other API). Check
  `EMPOWSEC_API_KEY` and that the credential is still active.
- **401 `invalid_client`**: wrong OAuth client ID or secret, or an inactive OAuth client. Regenerate the secret
  if it was lost.
- **403 `FORBIDDEN` "Missing required scope: ..."**: give the credential that scope (see the
  [operation table](#operations)). `*` does not include `users:assign_management_roles`.
- **403 `API_NOT_INCLUDED`**: API access is not part of the plan, or it is turned off for the account.
- **403 on governance endpoints**: the company does not have mail security.
- **429 `TOO_MANY_REQUESTS`**: more than 60 requests a minute for this credential. The client waits and
  retries; if it still fails, spread the work over time or lower concurrency.
- **`EmpowSecConfigError`**: missing credentials, both or neither of `clientId`/`clientSecret`, a key of the
  other API, or a `baseUrl` that is not HTTPS.
- Turn on `debug: true` to see each request, status and retry (credentials are redacted).

## Operations

Every operation of the OpenAPI description, its method in this package and the scope it needs (one of the
listed scopes is enough). Paths are relative to `/api/v1`.

### Partner API

| Method                                                   | HTTP                                                    | Scope                    | Operation                      |
| -------------------------------------------------------- | ------------------------------------------------------- | ------------------------ | ------------------------------ |
| `client.oauth.issueToken()`                              | `POST /reseller/oauth/token`                            | none (OAuth credentials) | `partnerIssueToken`            |
| `client.companies.list(query?)`                          | `GET /reseller/companies`                               | `companies:read`         | `partnerListCompanies`         |
| `client.companies.create(body)`                          | `POST /reseller/companies`                              | `companies:write`        | `partnerCreateCompany`         |
| `client.companies.get(companyId)`                        | `GET /reseller/companies/{company}`                     | `companies:read`         | `partnerGetCompany`            |
| `client.companies.update(companyId, body)`               | `PUT /reseller/companies/{company}`                     | `companies:write`        | `partnerUpdateCompany`         |
| `client.companies.patch(companyId, body)`                | `PATCH /reseller/companies/{company}`                   | `companies:write`        | `partnerPatchCompany`          |
| `client.companies.delete(companyId)`                     | `DELETE /reseller/companies/{company}`                  | `companies:delete`       | `partnerDeleteCompany`         |
| `client.companies.suspend(companyId, body)`              | `POST /reseller/companies/{company}/suspend`            | `companies:write`        | `partnerSuspendCompany`        |
| `client.companies.unsuspend(companyId)`                  | `POST /reseller/companies/{company}/unsuspend`          | `companies:write`        | `partnerUnsuspendCompany`      |
| `client.seats.summary()`                                 | `GET /reseller/seats/summary`                           | `seats:read`             | `partnerGetSeatSummary`        |
| `client.companies.seats.get(companyId)`                  | `GET /reseller/companies/{company}/seats`               | `seats:read`             | `partnerGetCompanySeats`       |
| `client.companies.seats.update(companyId, body)`         | `PATCH /reseller/companies/{company}/seats`             | `seats:write`            | `partnerUpdateCompanySeats`    |
| `client.companies.seats.sync(companyId)`                 | `POST /reseller/companies/{company}/seats/sync`         | `seats:write`            | `partnerSyncCompanySeats`      |
| `client.companies.users.list(companyId, query?)`         | `GET /reseller/companies/{company}/users`               | `users:read`             | `partnerListUsers`             |
| `client.companies.users.create(companyId, body)`         | `POST /reseller/companies/{company}/users`              | `users:write`            | `partnerCreateUser`            |
| `client.companies.users.get(companyId, userId)`          | `GET /reseller/companies/{company}/users/{user}`        | `users:read`             | `partnerGetUser`               |
| `client.companies.users.update(companyId, userId, body)` | `PUT /reseller/companies/{company}/users/{user}`        | `users:write`            | `partnerUpdateUser`            |
| `client.companies.users.patch(companyId, userId, body)`  | `PATCH /reseller/companies/{company}/users/{user}`      | `users:write`            | `partnerPatchUser`             |
| `client.companies.users.delete(companyId, userId)`       | `DELETE /reseller/companies/{company}/users/{user}`     | `users:delete`           | `partnerRemoveUser`            |
| `client.reports.usage()`                                 | `GET /reseller/reports/usage`                           | `reports:read`           | `partnerUsageReport`           |
| `client.reports.training(query?)`                        | `GET /reseller/reports/training`                        | `reports:read`           | `partnerTrainingReport`        |
| `client.reports.phishing(query?)`                        | `GET /reseller/reports/phishing`                        | `reports:read`           | `partnerPhishingReport`        |
| `client.reports.sms(query?)`                             | `GET /reseller/reports/phishing-sms`                    | `reports:read`           | `partnerSmsReport`             |
| `client.reports.voice(query?)`                           | `GET /reseller/reports/phishing-voice`                  | `reports:read`           | `partnerVoiceReport`           |
| `client.deadAccounts.list(query?)`                       | `GET /reseller/dead-accounts`                           | `reports:read`           | `partnerListDeadAccounts`      |
| `client.deadAccounts.get(lifecycleId)`                   | `GET /reseller/dead-accounts/{lifecycle}`               | `reports:read`           | `partnerGetDeadAccount`        |
| `client.deadAccounts.dismiss(lifecycleId)`               | `POST /reseller/dead-accounts/{lifecycle}/dismiss`      | `users:write`            | `partnerDismissDeadAccount`    |
| `client.deadAccounts.reactivate(lifecycleId)`            | `POST /reseller/dead-accounts/{lifecycle}/reactivate`   | `users:write`            | `partnerReactivateDeadAccount` |
| `client.deadAccounts.removeNow(lifecycleId)`             | `DELETE /reseller/dead-accounts/{lifecycle}/remove-now` | `users:delete`           | `partnerRemoveDeadAccountNow`  |

### Company API

| Method                                               | HTTP                                                             | Scope                                                  | Operation                       |
| ---------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------- |
| `client.oauth.issueToken()`                          | `POST /company/oauth/token`                                      | none (OAuth credentials)                               | `companyIssueToken`             |
| `client.users.list(query?)`                          | `GET /company/users`                                             | `users:read`                                           | `companyListUsers`              |
| `client.users.create(body)`                          | `POST /company/users`                                            | `users:write`                                          | `companyCreateUser`             |
| `client.users.bulkCreate(body)`                      | `POST /company/users/bulk`                                       | `users:write`                                          | `companyBulkCreateUsers`        |
| `client.users.get(userId, query?)`                   | `GET /company/users/{user}`                                      | `users:read`                                           | `companyGetUser`                |
| `client.users.update(userId, body)`                  | `PUT /company/users/{user}`                                      | `users:write`                                          | `companyUpdateUser`             |
| `client.users.delete(userId)`                        | `DELETE /company/users/{user}`                                   | `users:delete`                                         | `companyRemoveUser`             |
| `client.users.training(userId)`                      | `GET /company/users/{user}/training`                             | `training:read` or `users:read`                        | `companyGetUserTraining`        |
| `client.reports.training(query?)`                    | `GET /company/reports/training`                                  | `reports:read` or `training:read`                      | `companyTrainingReport`         |
| `client.users.phishing(userId)`                      | `GET /company/users/{user}/phishing`                             | `phishing:read` or `users:read`                        | `companyGetUserPhishing`        |
| `client.reports.phishing(query?)`                    | `GET /company/reports/phishing`                                  | `phishing:read` or `reports:read`                      | `companyPhishingReport`         |
| `client.reports.sms(query?)`                         | `GET /company/reports/phishing-sms`                              | `phishing:read` or `reports:read`                      | `companySmsReport`              |
| `client.reports.voice(query?)`                       | `GET /company/reports/phishing-voice`                            | `phishing:read` or `reports:read`                      | `companyVoiceReport`            |
| `client.reports.riskScores()`                        | `GET /company/reports/risk-scores`                               | `phishing:read` or `reports:read`                      | `companyRiskScores`             |
| `client.reports.governance(query?)`                  | `GET /company/reports/governance`                                | `mail_security.governance:read` or `reports:read`      | `companyGovernanceReport`       |
| `client.governance.evidence(query?)`                 | `GET /company/governance/evidence`                               | `governance:read` or `mail_security.governance:read`   | `companyListGovernanceEvidence` |
| `client.governance.compliancePacks()`                | `GET /company/governance/compliance-packs`                       | `governance:read` or `mail_security.governance:read`   | `companyListCompliancePacks`    |
| `client.governance.controlEvidence(controlId)`       | `GET /company/governance/compliance-controls/{control}/evidence` | `governance:read` or `mail_security.governance:read`   | `companyGetControlEvidence`     |
| `client.governance.siemConnectors.health()`          | `GET /company/governance/siem-connectors/health`                 | `governance:read` or `mail_security.governance:read`   | `companySiemHealth`             |
| `client.governance.siemConnectors.test(connectorId)` | `POST /company/governance/siem-connectors/{connector}/test`      | `governance:write` or `mail_security.governance:write` | `companyTestSiemConnector`      |
| `client.governance.evidenceExports.list()`           | `GET /company/governance/evidence-exports`                       | `governance:read` or `mail_security.governance:read`   | `companyListEvidenceExports`    |
| `client.governance.evidenceExports.create(body?)`    | `POST /company/governance/evidence-exports`                      | `governance:write` or `mail_security.governance:write` | `companyCreateEvidenceExport`   |

## API description and updates

`spec/empowsec-api.yaml` is a copy of the public OpenAPI 3.1 description,
https://app.empowsec.com/docs/api/openapi.yaml (also as [JSON](https://app.empowsec.com/docs/api/openapi.json)).
The types in `src/generated` are generated from it:

```sh
npm run spec:update   # download the current description
npm run generate      # regenerate src/generated
npm test              # the parity test fails until every new operation has a method
```

## Development

```sh
npm ci
npm run check         # lint, typecheck, tests, build, runtime smoke tests
```

The development tools need Node.js 22 or later; the published package runs on Node.js 18 and later. Tests run
offline against a mock built from the examples in the OpenAPI description. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Links

- API documentation: https://app.empowsec.com/docs (Partner API) and https://app.empowsec.com/docs/company (Company API)
- OpenAPI description: https://app.empowsec.com/docs/api/openapi.yaml
- Support: support@empowsec.com
- Security issues: see [SECURITY.md](SECURITY.md)

## License

[MIT](LICENSE), Copyright (c) 2026 EmpowSec Corporation. Use of the EmpowSec API is governed by the
[EmpowSec Terms of Service](https://www.empowsec.com/en/terms).
