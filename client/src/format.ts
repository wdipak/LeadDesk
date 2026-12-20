import { budgets, statuses, type DailyReport, type Status } from '../../shared/leads'

export function date(iso: string, long = false) {
  const formatted = new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: long ? 'numeric' : undefined,
    hour: 'numeric',
    minute: '2-digit',
    second: long ? '2-digit' : undefined,
    timeZone: 'Asia/Kolkata',
  })
  return long ? formatted + ' IST' : formatted
}

export function title(status: Status) {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

export function initials(name: string) {
  const words = name.split(/\s+/, 2)
  return words
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase()
}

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
