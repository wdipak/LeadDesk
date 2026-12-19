import type { Router } from 'express'
import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { DatabaseStatus, Operations, WorkerState } from '../shared/health.js'
import type { Overview } from '../shared/leads.js'
import { hash, type Store } from './store.js'
import { log } from './log.js'

export interface OperationsSettings {
  store: Store
  cronSecret: string
  webhookEnabled: boolean
  workerState?: () => WorkerState
}

export function registerDailyReport(
  router: Router,
  { store, cronSecret }: OperationsSettings,
  clock: () => Date,
) {
  router.get('/cron/daily', async (req, res) => {
    const secret = req.get('x-cron-secret')
    if (!secret || !timingSafeEqual(Buffer.from(hash(secret)), Buffer.from(hash(cronSecret)))) {
      return res.status(401).json({ error: 'Unauthorized' })
    }
    const report = await store.summary(clock())
    await store.reports.updateOne(
      { _id: 'daily' },
      { $set: { date: report.date, at: clock() } },
      { upsert: true },
    )
    log('daily.generated', { date: report.date, total: report.total })
    res.json(report)
  })
}

export function registerOperations(
  router: Router,
  { store, workerState, webhookEnabled }: OperationsSettings,
  clock: () => Date,
  databaseStatus: () => DatabaseStatus | Promise<DatabaseStatus>,
) {
  router.get('/admin/overview', async (req, res) => {
    const period = z.enum(['yesterday', 'today']).default('yesterday').safeParse(req.query.period)
    if (!period.success) return res.status(400).json({ error: 'Invalid report period.' })
    const [report, pending, failed] = await Promise.all([
      store.summary(clock(), period.data),
      store.events.countDocuments({ state: 'pending' }),
      store.events.countDocuments({ state: 'failed' }),
    ])
    res.json({ report, webhook: { enabled: webhookEnabled, pending, failed } } satisfies Overview)
  })

  router.get('/admin/operations', async (_req, res) => {
    const [sent, pending, failed, retrying, next, last] = await Promise.all([
      store.events.countDocuments({ state: 'sent' }),
      store.events.countDocuments({ state: 'pending' }),
      store.events.countDocuments({ state: 'failed' }),
      store.events.countDocuments({ state: 'pending', attempts: { $gt: 0 } }),
      store.events.findOne(
        { state: 'pending', attempts: { $gt: 0 } },
        { sort: { nextAttempt: 1 }, projection: { nextAttempt: 1 } },
      ),
      store.reports.findOne({ _id: 'daily' }),
    ])
    res.json({
      checkedAt: clock().toISOString(),
      database: await databaseStatus(),
      worker: webhookEnabled ? (workerState?.() ?? 'stopped') : 'disabled',
      lastReport: last ? { date: last.date, at: last.at.toISOString() } : null,
      deliveries: { sent, pending, failed, retrying, nextRetry: next?.nextAttempt.toISOString() ?? null },
    } satisfies Operations)
  })
}
