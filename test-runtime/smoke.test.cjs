'use strict';
// Runtime smoke test of the CommonJS build (dist/cjs) on every supported Node version.
// Needs `npm run build` first; uses only Node built-ins.
const assert = require('node:assert/strict');
const { Buffer } = require('node:buffer');
const { after, before, test } = require('node:test');
const {
  CompanyClient,
  PartnerClient,
  RateLimitError,
  EmpowSecConfigError,
  sha256Hex,
} = require('@empowsec/api');
const { start, exportFile, exportChecksum } = require('./server.cjs');

let api;

before(async () => {
  api = await start();
});
after(async () => {
  await api.close();
});

test('require() loads the CommonJS build', async () => {
  const client = new PartnerClient({
    apiKey: 'rsk_smoke_key',
    baseUrl: api.baseUrl,
    env: false,
    maxRetries: 0,
  });
  await assert.rejects(client.companies.list(), (error) => {
    assert.ok(error instanceof RateLimitError);
    assert.equal(error.retryAfterSeconds, 0);
    return true;
  });
  const page = await client.companies.list({ page: 2 });
  assert.equal(page.data[0].name, 'Example Corp 2');
});

test('configuration errors are thrown early', () => {
  assert.throws(() => new PartnerClient({ env: false }), EmpowSecConfigError);
  assert.throws(
    () => new PartnerClient({ apiKey: 'rsk_x', baseUrl: 'http://example.com', env: false }),
    EmpowSecConfigError,
  );
});

test('evidence export download and sha256Hex work from the CommonJS build', async () => {
  const client = new CompanyClient({ apiKey: 'csk_smoke_key', baseUrl: api.baseUrl, env: false });
  const file = await client.governance.evidenceExports.download(16);
  assert.ok(Buffer.from(file.content).equals(exportFile));
  assert.equal(await file.verify(), true);
  assert.equal(await sha256Hex(new Uint8Array(exportFile)), exportChecksum);
});
