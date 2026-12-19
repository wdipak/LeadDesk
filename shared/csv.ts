import type { Contact, Status } from './leads.js'

function csv(values: string[]) {
  return (
    values
      .map((value) => {
        const safe = /^[\s\uFEFF]*[=+@\-]|^[\t\r\n]/.test(value) ? "'" + value : value
        return '"' + safe.replaceAll('"', '""') + '"'
      })
      .join(',') + '\r\n'
  )
}

export const csvHeader =
  '\uFEFF' + csv(['Name', 'Email', 'Phone', 'Company', 'Budget', 'Message', 'Status', 'Received (UTC)'])

export function csvLead(l: Contact & { status: Status; createdAt: Date | string }) {
  return csv([
    l.name,
    l.email,
    l.phone,
    l.company,
    l.budget,
    l.message,
    l.status,
    new Date(l.createdAt).toISOString(),
  ])
}
