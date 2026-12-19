import { z } from 'zod'

export const budgets = [
  'Under ₹50,000',
  '₹50,000 – ₹1 lakh',
  '₹1 lakh – ₹5 lakh',
  '₹5 lakh and above',
  'Not sure yet',
] as const
export const statuses = ['new', 'contacted', 'qualified', 'lost'] as const
export type Status = (typeof statuses)[number]
const line = (label: string) =>
  z
    .string()
    .trim()
    .min(1, 'Enter your ' + label)
    .max(100, 'Use 100 characters or fewer')
    .regex(/^[^\p{Cc}]+$/u, 'Use a single line')
export const enquiry = z
  .object({
    name: line('name'),
    email: z.string().trim().max(254).email('Enter a valid email address').toLowerCase(),
    phone: z
      .string()
      .trim()
      .regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'),
    company: line('company name'),
    budget: z.enum(budgets, { error: 'Choose a budget range' }),
    message: z.string().trim().min(1, 'Enter a message').max(2000, 'Use 2,000 characters or fewer'),
    website: z.string().max(0).optional(),
  })
  .strict()
export type Enquiry = z.infer<typeof enquiry>
export type Contact = Omit<Enquiry, 'website'>
export interface Lead extends Contact {
  _id: string
  status: Status
  createdAt: string
  updatedAt: string
  history: { from: Status; to: Status; at: string }[]
}
export interface Page {
  leads: Lead[]
  counts: Record<Status, number>
  total: number
  pageSize: number
}
export interface Delivery {
  attemptsLog: { at: string; outcome: string }[]
  state: 'pending' | 'sent' | 'failed'
  attempts: number
  lastAttempt?: string
  nextAttempt: string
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

export const note = z.object({ text: z.string().trim().min(1).max(1000) }).strict()
