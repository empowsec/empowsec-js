# Contributing

Thank you for helping to improve the EmpowSec JavaScript client. Bug reports, fixes, examples and
documentation improvements are welcome.

- **Security problems:** do not open an issue; follow [SECURITY.md](SECURITY.md).
- **Questions about your EmpowSec account or data:** contact support@empowsec.com.
- Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Development setup

The development tools need Node.js 22 or later (the package itself supports Node.js 18 and later).

```sh
npm ci
npm run check
```

`npm run check` runs, in order:

| Script                 | What it does                                                                                                                            |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`         | ESLint and Prettier (`npm run format` fixes formatting).                                                                                |
| `npm run typecheck`    | `tsc --noEmit` in strict mode over the source and the tests.                                                                            |
| `npm test`             | Vitest: every operation against an offline mock built from the OpenAPI examples, plus auth, retry, timeout, error and pagination tests. |
| `npm run build`        | Builds `dist/esm` and `dist/cjs` with type declarations (TypeScript only, no bundler).                                                  |
| `npm run test:runtime` | Smoke tests of the built package with Node's own test runner (no dependencies), run on Node 18, 20 and 22 in CI.                        |

Tests never contact the EmpowSec service. Do not add tests that need real credentials.

## The API description

`spec/empowsec-api.yaml` is a copy of https://app.empowsec.com/docs/api/openapi.yaml, and the files in
`src/generated` are generated from it. Do not edit either by hand.

```sh
npm run spec:update   # download the current description
npm run generate      # regenerate src/generated (CI checks that it is up to date)
npm test
```

When the description gains an operation, the parity test fails until the operation has a method in
`src/partner.ts` or `src/company.ts`, an entry in `test/operations.test.ts` and a row in the README's
operation table.

## Pull requests

- Keep changes focused, add or update tests, and run `npm run check`.
- Describe user-visible changes in `CHANGELOG.md` under "Unreleased".
- Use only example data in code, tests and documentation (`example.com` addresses, names such as
  "Jane Example"). Never commit credentials, tokens or customer data.
- By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).

## Releasing (maintainers)

1. Update `version` in `package.json` and `src/version.ts`, and the changelog.
2. Commit, then tag: `git tag v0.1.0 && git push origin v0.1.0`.
3. The **Publish** workflow checks the tag against `package.json`, runs all checks and publishes to npm with
   provenance.

One-time setup of the npm package (by an npm organization owner):

- Create the npm organization `empowsec` (the package is the scoped, public `@empowsec/api`).
- Preferred: add a **trusted publisher** for the package on npmjs.com (Settings of the package, or of the
  organization for the first publish): GitHub Actions, organization `empowsec`, repository `empowsec-js`,
  workflow `publish.yml`, environment `npm`. No token is needed then; the workflow uses OIDC.
- Alternative: create a granular npm **automation token** limited to `@empowsec/api` with publish rights and
  store it as the repository (or `npm` environment) secret `NPM_TOKEN`.
- Create the GitHub environment `npm` (Settings, Environments) and, if wanted, require a reviewer for it.
