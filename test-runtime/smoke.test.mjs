// Runtime smoke test of the ES module build (dist/esm) on every supported Node version.
// Needs `npm run build` first; uses only Node built-ins.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import {
  AuthenticationError,
  CompanyClient,
  ErrorCode,
  GoneError,
  NotFoundError,
  PartnerClient,
  VERSION,
} from '@empowsec/api';

const { start, exportFile, exportChecksum } = createRequire(import.meta.url)('./server.cjs');
let api;

before(async () => {
  api = await start();
});
after(async () => {
  await api.close();
});

test('PartnerClient (API key) retries a 429 and iterates pages', async () => {
  const client = new PartnerClient({ apiKey: 'rsk_smoke_key', baseUrl: api.baseUrl, env: false });
  const names = [];
  for await (const company of client.companies.iterate()) names.push(company.name);
  assert.deepEqual(names, ['Example Corp 1', 'Example Corp 2']);
  const listCalls = api.requests.filter((r) => r.path === '/api/v1/reseller/companies');
  assert.equal(listCalls.length, 3);
  assert.equal(listCalls[0].headers.authorization, 'Bearer rsk_smoke_key');
  assert.equal(listCalls[0].headers['user-agent'], `empowsec-js/${VERSION}`);
});

test('CompanyClient (OAuth) gets a token and uses it', async () => {
  const client = new CompanyClient({
    clientId: 'smoke-client',
    clientSecret: 'smoke-secret-value',
    baseUrl: api.baseUrl,
    env: false,
  });
  const page = await client.users.list({ active: true });
  assert.equal(page.data[0].name, 'Jane Example');
  const last = api.requests.at(-1);
  assert.equal(last.headers.authorization, 'Bearer cst_smoke_token');
  assert.equal(last.query, '?active=true');
});

test('errors are typed and carry no secret', async () => {
  const client = new CompanyClient({
    clientId: 'smoke-client',
    clientSecret: 'wrong-secret-value',
    baseUrl: api.baseUrl,
    env: false,
  });
  await assert.rejects(client.users.list(), (error) => {
    assert.ok(error instanceof AuthenticationError);
    assert.equal(error.code, 'invalid_client');
    assert.ok(!error.message.includes('wrong-secret-value'));
    return true;
  });
  const partner = new PartnerClient({ apiKey: 'rsk_smoke_key', baseUrl: api.baseUrl, env: false });
  await assert.rejects(partner.companies.get(999), NotFoundError);
});

test('evidence export download keeps every byte and verifies the checksum', async () => {
  const client = new CompanyClient({ apiKey: 'csk_smoke_key', baseUrl: api.baseUrl, env: false });
  const file = await client.governance.evidenceExports.download(16);
  assert.deepEqual(Buffer.from(file.content), exportFile);
  assert.equal(file.filename, 'empowsec-evidence-export-16-2026-11-30.json');
  assert.equal(file.checksumSha256, exportChecksum);
  assert.equal(await file.verify(), true);
  file.content[0] ^= 1;
  assert.equal(await file.verify(), false);
  await assert.rejects(client.governance.evidenceExports.download(17), (error) => {
    assert.ok(error instanceof GoneError);
    assert.equal(error.code, ErrorCode.ExportExpired);
    return true;
  });
});
