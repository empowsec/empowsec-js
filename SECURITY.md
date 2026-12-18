# Security policy

## Reporting a vulnerability

Please report security issues privately to **support@empowsec.com** with "Security" in the subject.
Do not open a public issue, pull request or discussion for a security problem.

Include what you found, where (file, function, version), how to reproduce it and what an attacker could do
with it. We confirm receipt within three business days and keep you informed until the issue is resolved.

This covers the code of this repository (the `@empowsec/api` package, its examples and build scripts). For
issues in the EmpowSec service itself, use the same address.

## How the client handles credentials

- Credentials come only from the options you pass or from environment variables; nothing is stored on disk.
- Credentials are never written to error messages, error bodies or debug output (`Authorization` and
  `X-API-Key` are redacted, and any echo of a key, secret or token in a response is replaced with
  `[REDACTED]`).
- Requests go to HTTPS only (plain HTTP only to `localhost` for local testing); TLS verification is never
  turned off by this package. Redirects are not followed, so credentials are never sent to another address.
- The package sends no telemetry and contacts no address other than the API base URL.

Keep API keys and OAuth client secrets on servers. Never ship them to browsers or mobile apps.

## Supported versions

Only the latest release receives fixes.
