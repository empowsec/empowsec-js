import { describe, expect, it, vi } from 'vitest';
import {
  CompanyClient,
  ConflictError,
  ErrorCode,
  GoneError,
  NotFoundError,
  SiemTestErrorCode,
  UnprocessableEntityError,
  sha256Hex,
} from '../src/index.js';
import { sha256Fallback } from '../src/checksum.js';
import { filenameFromContentDisposition } from '../src/company.js';
import { BASE_URL, MockApi, json } from './helpers/mock-api.js';
import { deref, responseExample, spec, specOperation } from './helpers/spec.js';

const KEY = 'csk_governance_key_0123456789';

function company(mock: MockApi, maxRetries = 0): CompanyClient {
  return new CompanyClient({ apiKey: KEY, baseUrl: BASE_URL, fetch: mock.fetch, env: false, maxRetries });
}

/** All examples of one response of an operation. */
function examples(id: string, status: string): any[] {
  const response = deref<any>(specOperation(id).operation.responses[status]);
  const content = response.content['application/json'];
  if ('example' in content) return [content.example];
  return Object.values(content.examples ?? {}).map((e: any) => deref<any>(e).value);
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function file(bytes: Uint8Array<ArrayBuffer>, headers: Record<string, string>): Response {
  return new Response(bytes, { status: 200, headers: { 'Content-Type': 'application/json', ...headers } });
}

// The export file of the tests: CRLF line ends and non-ASCII text, so any re-encoding would show.
const exportBytes = new TextEncoder().encode('{"company":{"id":42,"name":"Examplé Corp"},\r\n"events":[]}\n');

describe('SIEM connectors', () => {
  it('creates a connector with its secrets in the request body only', async () => {
    const debug = vi.fn();
    const mock = new MockApi();
    const client = new CompanyClient({
      apiKey: KEY,
      baseUrl: BASE_URL,
      fetch: mock.fetch,
      env: false,
      debug,
    });
    const token = '11111111-2222-3333-4444-555555555555';
    const { data } = await client.governance.siemConnectors.create({
      name: 'Splunk production',
      type: 'splunk_hec',
      endpoint_url: 'https://splunk.example.com:8088/services/collector/event',
      token,
      filters: { severities: ['warning', 'critical'] },
    });
    expect(data.endpoint_url).toBe('https://splunk.example.com:8088/…');
    expect(data.endpoint_url_masked).toBe(true);
    expect(data.credentials.authorization_set).toBe(true);
    expect(JSON.stringify(data)).not.toContain(token);
    expect(mock.calls[0]!.body.token).toBe(token);
    expect(debug.mock.calls.flat().join('\n')).not.toContain(token);
  });

  it('changes the address together with the token (PATCH, only the changed fields)', async () => {
    const mock = new MockApi();
    await company(mock).governance.siemConnectors.update(7, {
      endpoint_url: 'https://splunk-eu.example.com:8088/services/collector/event',
      token: 'new-hec-token-0000',
    });
    const sent = mock.calls[0]!;
    expect(sent.method).toBe('PATCH');
    expect(sent.url.pathname).toBe('/api/v1/company/governance/siem-connectors/7');
    expect(sent.body).toEqual({
      endpoint_url: 'https://splunk-eu.example.com:8088/services/collector/event',
      token: 'new-hec-token-0000',
    });
  });

  it('surfaces the 422 of a new address without its credential', async () => {
    const body = {
      message: 'Enter the token again.',
      errors: { token: ['Enter the token again.'] },
      error: { code: 'VALIDATION_ERROR', message: 'Enter the token again.' },
    };
    const mock = new MockApi().enqueue(() => json(body, 422));
    const error = (await company(mock)
      .governance.siemConnectors.update(7, { endpoint_url: 'https://other.example.com/hook' })
      .catch((e: unknown) => e)) as UnprocessableEntityError;
    expect(error).toBeInstanceOf(UnprocessableEntityError);
    expect(error.fieldErrors).toEqual({ token: ['Enter the token again.'] });
  });

  it('refuses an eleventh connector with SIEM_CONNECTOR_LIMIT_REACHED', async () => {
    const body = examples('companyCreateSiemConnector', '422').find(
      (b) => b.error.code === ErrorCode.SiemConnectorLimitReached,
    );
    expect(body).toBeDefined();
    const mock = new MockApi().enqueue(() => json(body, 422));
    const error = (await company(mock)
      .governance.siemConnectors.create({
        name: 'x',
        type: 'webhook',
        endpoint_url: 'https://hooks.example.com/x',
      })
      .catch((e: unknown) => e)) as UnprocessableEntityError;
    expect(error).toBeInstanceOf(UnprocessableEntityError);
    expect(error.code).toBe('SIEM_CONNECTOR_LIMIT_REACHED');
    expect(error.fieldErrors).toBeUndefined();
  });

  it('deletes a connector (204, resolves undefined)', async () => {
    const mock = new MockApi();
    await expect(company(mock).governance.siemConnectors.delete(7)).resolves.toBeUndefined();
    expect(mock.calls[0]!.method).toBe('DELETE');
  });

  it('pauses and resumes', async () => {
    const mock = new MockApi();
    const client = company(mock);
    await client.governance.siemConnectors.pause(7);
    await client.governance.siemConnectors.resume(7);
    expect(mock.calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual([
      'POST /api/v1/company/governance/siem-connectors/7/pause',
      'POST /api/v1/company/governance/siem-connectors/7/resume',
    ]);
    expect(mock.calls.every((c) => c.body === undefined)).toBe(true);
  });

  it.each(examples('companyTestSiemConnector', '200'))(
    'returns the test result as sent ($data.error_code)',
    async (body) => {
      const mock = new MockApi().enqueue(() => json(body, 200));
      const { data } = await company(mock).governance.siemConnectors.test(7);
      expect(data).toEqual(body.data);
      if (data.ok) {
        expect(data.error_code).toBeNull();
      } else {
        expect(Object.values(SiemTestErrorCode)).toContain(data.error_code);
        expect(data.status === null).toBe(data.error_code !== SiemTestErrorCode.HttpError);
      }
    },
  );

  it('lists deliveries with a status filter and retries one or all', async () => {
    const mock = new MockApi();
    const client = company(mock);
    const { data } = await client.governance.siemConnectors.deliveries(7, {
      status: 'dead_letter',
      limit: 10,
    });
    expect(data[0]!.status).toBe('dead_letter');
    const one = await client.governance.siemConnectors.retryDelivery(7, 9001);
    const all = await client.governance.siemConnectors.retryDeliveries(7);
    expect(one.data.retried).toBe(3);
    expect(all.data.retried).toBe(3);
    expect(mock.calls.map((c) => `${c.method} ${c.url.pathname}${c.url.search}`)).toEqual([
      'GET /api/v1/company/governance/siem-connectors/7/deliveries?status=dead_letter&limit=10',
      'POST /api/v1/company/governance/siem-connectors/7/deliveries/9001/retry',
      'POST /api/v1/company/governance/siem-connectors/7/deliveries/retry',
    ]);
  });

  it('answers 404 for a connector of another organization', async () => {
    const mock = new MockApi().enqueue(() =>
      json(responseExample('companyGetSiemConnector', '404').body, 404),
    );
    await expect(company(mock).governance.siemConnectors.get(999)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('evidence export download', () => {
  it('returns the exact bytes, the file name and a checksum that verifies', async () => {
    const checksum = await sha256Hex(exportBytes);
    const mock = new MockApi().on('companyDownloadEvidenceExport', () =>
      file(exportBytes, {
        'Content-Disposition': 'attachment; filename=empowsec-evidence-export-16-2026-11-30.json',
        'X-EmpowSec-Checksum-SHA256': checksum.toUpperCase(),
      }),
    );
    const download = await company(mock).governance.evidenceExports.download(16);
    expect(mock.calls[0]!.url.pathname).toBe('/api/v1/company/governance/evidence-exports/16/download');
    expect(mock.calls[0]!.headers.get('authorization')).toBe(`Bearer ${KEY}`);
    expect(download.content).toEqual(exportBytes);
    expect(download.filename).toBe('empowsec-evidence-export-16-2026-11-30.json');
    expect(download.checksumSha256).toBe(checksum);
    await expect(download.verify()).resolves.toBe(true);
  });

  it('does not verify a changed file', async () => {
    const mock = new MockApi().on('companyDownloadEvidenceExport', async () =>
      file(exportBytes.slice(0, -1), { 'X-EmpowSec-Checksum-SHA256': await sha256Hex(exportBytes) }),
    );
    const download = await company(mock).governance.evidenceExports.download(16);
    await expect(download.verify()).resolves.toBe(false);
  });

  it('has no checksum, and does not verify, without the header', async () => {
    const mock = new MockApi().on('companyDownloadEvidenceExport', () => file(exportBytes, {}));
    const download = await company(mock).governance.evidenceExports.download(16);
    expect(download.checksumSha256).toBeUndefined();
    expect(download.filename).toBe('empowsec-evidence-export-16.json');
    await expect(download.verify()).resolves.toBe(false);
  });

  it('verifies the spec example (the checksum header example is the SHA-256 of "test")', async () => {
    const header = deref<any>(specOperation('companyDownloadEvidenceExport').operation.responses['200'])
      .headers['X-EmpowSec-Checksum-SHA256'];
    const mock = new MockApi().on('companyDownloadEvidenceExport', () =>
      file(new TextEncoder().encode('test'), { 'X-EmpowSec-Checksum-SHA256': header.example }),
    );
    await expect((await company(mock).governance.evidenceExports.download(16)).verify()).resolves.toBe(true);
  });

  it('retries a 503 (GET) and then returns the file', async () => {
    const mock = new MockApi()
      .enqueue(() => json({ message: 'Unavailable' }, 503, { 'Retry-After': '0' }))
      .on('companyDownloadEvidenceExport', () => file(exportBytes, {}));
    const download = await company(mock, 1).governance.evidenceExports.download(16);
    expect(download.content).toEqual(exportBytes);
    expect(mock.calls).toHaveLength(2);
  });

  it.each([
    ['404', NotFoundError, ErrorCode.NotFound],
    ['409', ConflictError, ErrorCode.ExportNotReady],
  ] as const)('maps %s to its error class and code', async (status, ErrorClass, code) => {
    const [body] = examples('companyDownloadEvidenceExport', status);
    const mock = new MockApi().enqueue(() => json(body, Number(status)));
    const error = (await company(mock)
      .governance.evidenceExports.download(16)
      .catch((e: unknown) => e)) as ConflictError;
    expect(error).toBeInstanceOf(ErrorClass);
    expect(error.code).toBe(code);
  });

  it.each(examples('companyDownloadEvidenceExport', '410'))(
    'maps 410 to GoneError ($error.code)',
    async (body) => {
      const mock = new MockApi().enqueue(() => json(body, 410));
      const error = (await company(mock)
        .governance.evidenceExports.download(16)
        .catch((e: unknown) => e)) as GoneError;
      expect(error).toBeInstanceOf(GoneError);
      expect(error.status).toBe(410);
      expect([ErrorCode.ExportExpired, ErrorCode.ExportFileUnavailable]).toContain(error.code);
    },
  );

  it.each([
    [
      'attachment; filename=empowsec-evidence-export-16-2026-11-30.json',
      'empowsec-evidence-export-16-2026-11-30.json',
    ],
    ['attachment; filename="export 16.json"', 'export 16.json'],
    ["attachment; filename*=UTF-8''export%2016.json", 'export 16.json'],
    ['attachment; filename="../../etc/export.json"', 'export.json'],
    ['attachment; filename="..\\\\export.json"', 'export.json'],
    ['attachment; filename=".."', undefined],
    ['attachment', undefined],
  ])('reads the file name of %s', (header, expected) => {
    expect(filenameFromContentDisposition(header)).toBe(expected);
  });
});

describe('sha256Hex', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    [
      'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    ],
  ])('hashes %j with Web Crypto and with the fallback', async (text, expected) => {
    const bytes = new TextEncoder().encode(text);
    expect(await sha256Hex(bytes)).toBe(expected);
    expect(hex(sha256Fallback(bytes))).toBe(expected);
  });

  it('gives the same result as Web Crypto for every padding boundary', async () => {
    for (const length of [1, 55, 56, 63, 64, 65, 119, 120, 1000, 70_000]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 31 + 7) & 0xff);
      expect(hex(sha256Fallback(bytes)), String(length)).toBe(await sha256Hex(bytes));
    }
  });

  it('works without Web Crypto (Node.js 18 without the global)', async () => {
    vi.stubGlobal('crypto', undefined);
    try {
      expect(await sha256Hex(new TextEncoder().encode('test'))).toBe(
        '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('error codes', () => {
  /** Every `error.code` in the response examples of the spec. */
  function exampleCodes(): Set<string> {
    const codes = new Set<string>();
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === 'object') {
        const error = (node as { error?: unknown }).error;
        if (error && typeof error === 'object' && typeof (error as { code?: unknown }).code === 'string') {
          codes.add((error as { code: string }).code);
        }
        Object.values(node).forEach(walk);
      }
    };
    walk(spec.paths);
    walk(spec.components);
    return codes;
  }

  it('has a constant for every error code in the spec examples', () => {
    const known = new Set<string>(Object.values(ErrorCode));
    const missing = [...exampleCodes()].filter((c) => c === c.toUpperCase() && !known.has(c));
    expect(missing).toEqual([]);
  });

  it('only has constants that the spec mentions', () => {
    const text = JSON.stringify(spec);
    for (const code of Object.values(ErrorCode)) expect(text, code).toContain(code);
    for (const code of Object.values(SiemTestErrorCode)) expect(text, code).toContain(code);
  });
});
