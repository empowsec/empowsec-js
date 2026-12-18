// Refreshes spec/empowsec-api.yaml from the public OpenAPI description.
// Usage: npm run spec:update, then npm run generate, then npm test.
// Set EMPOWSEC_SPEC_URL to read another copy (for example a local file server).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const url = process.env.EMPOWSEC_SPEC_URL || 'https://app.empowsec.com/docs/api/openapi.yaml';
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'spec', 'empowsec-api.yaml');

const response = await fetch(url, {
  headers: { Accept: 'application/yaml' },
  signal: AbortSignal.timeout(30_000),
});
if (!response.ok) {
  console.error(`Download failed: HTTP ${response.status} from ${url}`);
  process.exit(1);
}
const text = await response.text();
const doc = parse(text);
if (typeof doc?.openapi !== 'string' || !doc.openapi.startsWith('3.') || typeof doc.paths !== 'object') {
  console.error('The download is not an OpenAPI 3 description; spec/empowsec-api.yaml was not changed.');
  process.exit(1);
}
writeFileSync(target, text.replace(/\r\n/g, '\n'));
console.log(
  `Updated spec/empowsec-api.yaml (OpenAPI ${doc.openapi}, API version ${doc.info?.version}, ${Object.keys(doc.paths).length} paths).`,
);
console.log('Next: npm run generate && npm test');
