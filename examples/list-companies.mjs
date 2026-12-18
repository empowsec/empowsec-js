// Lists the client companies of a partner account with their seat usage.
//
//   EMPOWSEC_API_KEY=rsk_... node examples/list-companies.mjs [--search "Example"] [--status active]
//
// Needs a Partner API key (or OAuth client) with the scope companies:read.
import { parseArgs } from 'node:util';
import { EmpowSecApiError, PartnerClient } from '@empowsec/api';

const { values } = parseArgs({
  options: {
    search: { type: 'string' },
    status: { type: 'string' },
  },
});

const client = new PartnerClient(); // reads EMPOWSEC_API_KEY or EMPOWSEC_CLIENT_ID / EMPOWSEC_CLIENT_SECRET

try {
  const rows = [];
  for await (const company of client.companies.iterate({ search: values.search, status: values.status })) {
    rows.push({
      id: company.id,
      name: company.name,
      status: company.status,
      seats: `${company.seats_used ?? 0} / ${company.seat_limit_type === 'unlimited' ? 'unlimited' : (company.seat_limit ?? '-')}`,
      own: company.is_own_organization ? 'yes' : '',
    });
  }
  console.table(rows);
  console.log(`${rows.length} companies`);
} catch (error) {
  if (error instanceof EmpowSecApiError) {
    console.error(`EmpowSec API error ${error.status} ${error.code}: ${error.apiMessage}`);
  } else {
    console.error(error instanceof Error ? error.message : error);
  }
  process.exitCode = 1;
}
