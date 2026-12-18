# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-18

### Added

- `PartnerClient` for the Partner (Reseller) API: companies, company seats and users, seat summary, usage,
  training, phishing, SMS and voice reports, dead-account lifecycles, OAuth token endpoint.
- `CompanyClient` for the Company API: users (incl. bulk create, training and phishing per user), training,
  phishing, SMS, voice, risk-score and governance reports, governance evidence, compliance packs, control
  evidence, SIEM connector health and test, evidence exports, OAuth token endpoint.
- All 51 operations of the EmpowSec OpenAPI description 1.0.0, with request and response types generated from it.
- API key (Bearer or `X-API-Key`) and OAuth2 client credentials authentication with automatic token renewal.
- Environment variable fallbacks `EMPOWSEC_API_KEY`, `EMPOWSEC_CLIENT_ID`, `EMPOWSEC_CLIENT_SECRET`,
  `EMPOWSEC_BASE_URL`.
- Async iterators for paginated lists, typed errors, retries with backoff honouring `Retry-After`, per-attempt
  timeouts and `AbortSignal` support, redacted debug logging.
- ES module and CommonJS builds with type declarations; no runtime dependencies.
- Examples: list companies, sync seats, export reports to CSV.

[0.1.0]: https://github.com/empowsec/empowsec-js/releases/tag/v0.1.0
