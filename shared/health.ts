import { z } from 'zod'

export const readinessSchema = z.object({
  database: z.enum(['connected', 'disconnected', 'unconfigured']),
})

export type DatabaseStatus = z.infer<typeof readinessSchema>['database']

export type WorkerState = 'starting' | 'running' | 'delayed' | 'stopped' | 'disabled'

export interface Operations {
  checkedAt: string
  database: DatabaseStatus
  worker: WorkerState
  lastReport: { date: string; at: string } | null
  deliveries: { sent: number; pending: number; failed: number; retrying: number; nextRetry: string | null }
}
