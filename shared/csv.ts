import type { Contact, Status } from './leads.js'

function csvCell(value: string) {
  // A spreadsheet can treat a name or message as a formula. Force those cells to text.
  const looksLikeFormula = /^[\s\uFEFF]*[=+@-]/.test(value)
  const startsWithControl = /^[\t\r\n]/.test(value)
  const text = looksLikeFormula || startsWithControl ? "'" + value : value
  const escaped = text.replaceAll('"', '""')
  return '"' + escaped + '"'
}

function csv(values: string[]) {
  return values.map(csvCell).join(',') + '\r\n'
}

export const csvHeader =
  '\uFEFF' + csv(['Name', 'Email', 'Phone', 'Company', 'Budget', 'Message', 'Status', 'Received (UTC)'])

export function csvLead(lead: Contact & { status: Status; createdAt: Date | string }) {
  return csv([
    lead.name,
    lead.email,
    lead.phone,
    lead.company,
    lead.budget,
    lead.message,
    lead.status,
    new Date(lead.createdAt).toISOString(),
  ])
}
