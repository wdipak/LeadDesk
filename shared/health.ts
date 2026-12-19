import { z } from 'zod'

export const readinessSchema = z.object({
  database: z.enum(['connected', 'disconnected', 'unconfigured']),
})

export type DatabaseStatus = z.infer<typeof readinessSchema>['database']
