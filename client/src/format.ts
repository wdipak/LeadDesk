import { budgets, statuses, type DailyReport, type Status } from '../../shared/leads'
export const date = (iso: string, long = false) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: long ? 'numeric' : undefined,
    hour: 'numeric',
    minute: '2-digit',
    second: long ? '2-digit' : undefined,
    timeZone: 'Asia/Kolkata',
  }) + (long ? ' IST' : '')
export const title = (s: Status) => s[0]!.toUpperCase() + s.slice(1)

export function reportDate(date: string) {
  return new Date(date + 'T00:00:00+05:30').toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
}

export function summaryText(report: DailyReport) {
  const { total, byStatus, byBudget } = report
  return [
    'Lekha · ' + reportDate(report.date) + ' IST',
    total + (total === 1 ? ' enquiry' : ' enquiries'),
    '',
    'Current status',
    ...statuses.map((s) => title(s) + ' · ' + byStatus[s]),
    '',
    'Setup budget',
    ...budgets.map((b) => b + ' · ' + byBudget[b]),
  ].join('\n')
}
