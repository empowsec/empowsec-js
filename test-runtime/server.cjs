'use strict';
// A tiny local stand-in for the empowsec API, used by the runtime smoke tests (no dependencies).
const http = require('node:http');
const { Buffer } = require('node:buffer');
const { createHash } = require('node:crypto');

// An evidence export file with CRLF line ends and non-ASCII text: the client must keep every byte.
const exportFile = Buffer.from(
  '{"schema_version":"2026-05-19",\r\n"company":{"id":42,"name":"Exampl\u00e9 Corp"},"events":[]}\n',
  'utf8',
);
const exportChecksum = createHash('sha256').update(exportFile).digest('hex');

function start() {
  const requests = [];
  let rateLimitedOnce = false;
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      const url = new URL(req.url, 'http://127.0.0.1');
      requests.push({
        method: req.method,
        path: url.pathname,
        query: url.search,
        headers: req.headers,
        body: raw,
      });
      const send = (status, body, headers = {}) => {
        res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
        res.end(JSON.stringify(body));
      };
      if (req.method === 'POST' && url.pathname === '/api/v1/company/oauth/token') {
        const body = JSON.parse(raw);
        if (body.client_secret !== 'smoke-secret-value') {
          return send(401, { error: 'invalid_client', error_description: 'Invalid client credentials.' });
        }
        return send(200, {
          access_token: 'cst_smoke_token',
          token_type: 'Bearer',
          expires_in: 86400,
          expires_at: '2026-12-19T10:00:00+00:00',
          scope: 'users:read',
        });
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/reseller/companies') {
        if (!rateLimitedOnce) {
          rateLimitedOnce = true;
          return send(
            429,
            {
              message: 'Too many requests.',
              error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests.' },
            },
            { 'Retry-After': '0' },
          );
        }
        const page = Number(url.searchParams.get('page') || '1');
        return send(200, {
          data: [{ id: page, name: `Example Corp ${page}` }],
          meta: { current_page: page, last_page: 2, per_page: 100, total: 2 },
        });
      }
      if (
        req.method === 'GET' &&
        url.pathname === '/api/v1/company/governance/evidence-exports/16/download'
      ) {
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Content-Disposition': 'attachment; filename=empowsec-evidence-export-16-2026-11-30.json',
          'X-EmpowSec-Checksum-SHA256': exportChecksum,
          'Cache-Control': 'no-store, private',
        });
        return res.end(exportFile);
      }
      if (
        req.method === 'GET' &&
        url.pathname === '/api/v1/company/governance/evidence-exports/17/download'
      ) {
        const message = 'This evidence export has expired. Create a new export.';
        return send(410, { message, error: { code: 'EXPORT_EXPIRED', message } });
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/company/users') {
        return send(200, {
          data: [{ id: 42, name: 'Jane Example', email: 'jane@example.com' }],
          meta: { current_page: 1, last_page: 1, per_page: 100, total: 1 },
        });
      }
      return send(404, { message: 'Not found.', error: { code: 'NOT_FOUND', message: 'Not found.' } });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

module.exports = { start, exportFile, exportChecksum };
