# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.2] - 2026-12-22

### Changed

- Brand name written as empowsec.

## [0.1.1] - 2026-12-18

### Changed

- Releases are now published from GitHub Actions through npm trusted publishing (no stored npm token),
  still with a provenance statement. No changes to the library.

## [0.1.0] - 2026-12-18

### Added

- `PartnerClient` for the Partner (Reseller) API: companies, company seats and users, seat summary, usage,
  training, phishing, SMS and voice reports, dead-account lifecycles, OAuth token endpoint.
- `CompanyClient` for the Company API: users (incl. bulk create, training and phishing per user), training,
  phishing, SMS, voice, risk-score and governance reports, governance evidence, compliance packs, control
  evidence, SIEM connectors (list, create, get, update, delete, pause, resume, test, health, deliveries, retry one
  or all failed deliveries), evidence exports (list, create, download), OAuth token endpoint.
- `governance.evidenceExports.download(id)` returns the file exactly as sent with its file name and
  `X-EmpowSec-Checksum-SHA256`; `verify()` checks the SHA-256 (Web Crypto, with a built-in fallback for
  Node.js 18; no `node:crypto`). `sha256Hex()` is exported.
- All 62 operations of the EmpowSec OpenAPI description 1.4.0, with request and response types generated from it.
- `ErrorCode` constants for the documented API error codes (including `ALREADY_MEMBER`, `EMAIL_ALREADY_EXISTS`,
  `SIEM_CONNECTOR_LIMIT_REACHED`, `EXPORT_NOT_READY`, `EXPORT_EXPIRED`, `EXPORT_FILE_UNAVAILABLE`) and
  `SiemTestErrorCode` (`NOT_SENT`, `NO_RESPONSE`, `HTTP_ERROR`); `GoneError` for 410 answers.
- API key (Bearer or `X-API-Key`) and OAuth2 client credentials authentication with automatic token renewal.
- Environment variable fallbacks `EMPOWSEC_API_KEY`, `EMPOWSEC_CLIENT_ID`, `EMPOWSEC_CLIENT_SECRET`,
  `EMPOWSEC_BASE_URL`.
- Async iterators for paginated lists, typed errors, retries with backoff honouring `Retry-After`, per-attempt
  timeouts and `AbortSignal` support, redacted debug logging.
- ES module and CommonJS builds with type declarations; no runtime dependencies.
- Examples: list companies, sync seats, export reports to CSV.

[0.1.2]: https://github.com/empowsec/empowsec-js/releases/tag/v0.1.2
[0.1.1]: https://github.com/empowsec/empowsec-js/releases/tag/v0.1.1
[0.1.0]: https://github.com/empowsec/empowsec-js/releases/tag/v0.1.0
