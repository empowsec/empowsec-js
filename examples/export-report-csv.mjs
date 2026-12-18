// Exports EmpowSec report data to CSV.
//
//   Company API (EMPOWSEC_API_KEY=csk_... or a company OAuth client):
//     node examples/export-report-csv.mjs company-training --from 2026-09-01 --to 2026-11-30 --out training.csv
//     node examples/export-report-csv.mjs company-users --out users.csv
//   Partner API (EMPOWSEC_API_KEY=rsk_... or a partner OAuth client):
//     node examples/export-report-csv.mjs partner-usage --out usage.csv
//
// Scopes: company-training needs reports:read, company-users needs users:read,
// partner-usage needs reports:read.
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { CompanyClient, EmpowSecApiError, PartnerClient } from '@empowsec/api';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    from: { type: 'string' },
    to: { type: 'string' },
    out: { type: 'string' },
  },
});

/** One CSV cell: quoted when needed, and guarded against spreadsheet formula injection. */
function cell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(header, rows) {
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

const reports = {
  async 'company-training'() {
    const { data } = await new CompanyClient().reports.training({
      start_date: values.from,
      end_date: values.to,
    });
    return toCsv(
      ['department', 'assignments', 'completed', 'completion_rate', 'period_start', 'period_end'],
      data.by_department.map((d) => [
        d.department,
        d.total,
        d.completed,
        d.completion_rate,
        data.date_range.start,
        data.date_range.end,
      ]),
    );
  },
  async 'company-users'() {
    const rows = [];
    for await (const u of new CompanyClient().users.iterate()) {
      rows.push([
        u.id,
        u.name,
        u.email,
        u.role,
        u.department,
        u.job_title,
        u.office_location,
        u.is_active,
        u.created_at,
      ]);
    }
    return toCsv(
      ['id', 'name', 'email', 'role', 'department', 'job_title', 'office_location', 'active', 'created_at'],
      rows,
    );
  },
  async 'partner-usage'() {
    const { data } = await new PartnerClient().reports.usage();
    return toCsv(
      ['company_id', 'company', 'status', 'seats_used', 'seat_limit', 'limit_type', 'utilization_percent'],
      data.companies.map((c) => [
        c.id,
        c.name,
        c.status,
        c.seats.used,
        c.seats.limit,
        c.seats.limit_type,
        c.seats.utilization_percent,
      ]),
    );
  },
};

const name = positionals[0];
if (!reports[name]) {
  console.error(
    `Usage: node examples/export-report-csv.mjs <${Object.keys(reports).join('|')}> [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--out file.csv]`,
  );
  process.exit(2);
}

try {
  const csv = await reports[name]();
  if (values.out) {
    writeFileSync(values.out, csv);
    console.error(`Wrote ${values.out}`);
  } else {
    process.stdout.write(csv);
  }
} catch (error) {
  if (error instanceof EmpowSecApiError) {
    console.error(`EmpowSec API error ${error.status} ${error.code}: ${error.apiMessage}`);
  } else {
    console.error(error instanceof Error ? error.message : error);
  }
  process.exitCode = 1;
}
