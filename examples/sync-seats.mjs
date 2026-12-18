// Recounts the seats in use of every client company (or of the companies given with --company)
// and prints companies that are over their seat limit.
//
//   EMPOWSEC_API_KEY=rsk_... node examples/sync-seats.mjs [--company 101 --company 102]
//
// Needs a Partner API key (or OAuth client) with the scopes companies:read, seats:read and seats:write.
import { parseArgs } from 'node:util';
import { EmpowSecApiError, PartnerClient } from '@empowsec/api';

const { values } = parseArgs({
  options: {
    company: { type: 'string', multiple: true },
  },
});

const client = new PartnerClient();

async function companyIds() {
  if (values.company?.length) return values.company.map(Number);
  const ids = [];
  for await (const company of client.companies.iterate()) ids.push(company.id);
  return ids;
}

let failures = 0;
for (const id of await companyIds()) {
  try {
    // Requests over the rate limit (60 a minute) are retried by the client after Retry-After.
    const synced = await client.companies.seats.sync(id);
    const { data: seats } = await client.companies.seats.get(id);
    const limit = seats.seat_limit_type === 'unlimited' ? 'unlimited' : (seats.seat_limit ?? '-');
    const flag = seats.is_over_limit ? '  OVER LIMIT' : '';
    console.log(`${seats.company_name} (#${id}): ${synced.data.seats_used} used / ${limit}${flag}`);
  } catch (error) {
    failures++;
    const reason =
      error instanceof EmpowSecApiError
        ? `${error.status} ${error.code}: ${error.apiMessage}`
        : String(error);
    console.error(`Company #${id}: ${reason}`);
  }
}
if (failures > 0) process.exitCode = 1;
