import { z } from 'zod'
import { limits } from './limits.js'

// The public site's content policy disallows runtime code generation.
if ('document' in globalThis) z.config({ jitless: true })

export const budgets = [
  'Under ₹1,000',
  '₹1,000 – ₹4,999',
  '₹5,000 – ₹9,999',
  '₹10,000 and above',
  'Not sure yet',
] as const
export const statuses = ['new', 'contacted', 'qualified', 'lost'] as const
export type Status = (typeof statuses)[number]
const line = (label: string) =>
  z
    .string()
    .trim()
    .min(1, 'Enter your ' + label)
    .max(limits.name, 'Use ' + limits.name + ' characters or fewer')
    .regex(/^[^\p{Cc}]+$/u, 'Use a single line')
export const enquiry = z
  .object({
    name: line('name'),
    email: z.string().trim().max(limits.email).email('Enter a valid email address').toLowerCase(),
    phone: z
      .string()
      .trim()
      .regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'),
    company: line('business name or your own name'),
    budget: z.enum(budgets, { error: 'Choose a budget range' }),
    message: z
      .string()
      .trim()
      .min(1, 'Enter a message')
      .max(limits.message, 'Use ' + limits.message.toLocaleString('en-IN') + ' characters or fewer'),
    website: z.string().max(0).optional(),
  })
  .strict()
export type Enquiry = z.infer<typeof enquiry>
export type Contact = Omit<Enquiry, 'website'>
export interface Lead<T = string> extends Contact {
  _id: string
  status: Status
  createdAt: T
  updatedAt: T
  history: { from: Status; to: Status; at: T }[]
}
export interface Page {
  leads: Lead[]
  counts: Record<Status, number>
  total: number
  pageSize: number
}
export interface Delivery<T = string> {
  _id: string
  attemptsLog: { at: T; outcome: string }[]
  state: 'pending' | 'sent' | 'failed'
  attempts: number
  lastAttempt?: T
  nextAttempt: T
  outcome?: string
}

export interface DailyReport {
  date: string
  timezone: string
  total: number
  byStatus: Record<Status, number>
  byBudget: Record<Contact['budget'], number>
}
export interface Overview {
  report: DailyReport
  webhook: { enabled: boolean; pending: number; failed: number }
}

export type Activity<T = string> =
  | { kind: 'note'; text: string; at: T }
  | { kind: 'revision'; previousMessage: string; previousBudget: Contact['budget']; at: T }

export const note = z.object({ text: z.string().trim().min(1).max(limits.note) }).strict()
