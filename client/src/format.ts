import type { Status } from '../../shared/leads'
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
