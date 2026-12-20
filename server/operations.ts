import type { Router } from 'express'
import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import type { DatabaseStatus, Operations, WorkerState } from '../shared/health.js'
import type { Delivery, Overview } from '../shared/leads.js'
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
  const expectedSecret = Buffer.from(hash(cronSecret))
  router.get('/cron/daily', async (req, res) => {
    const secret = req.get('x-cron-secret')
    if (!secret || !timingSafeEqual(Buffer.from(hash(secret)), expectedSecret)) {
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
    // A retry is a pending delivery that has already been tried at least once.
    const waitingForRetry = { state: 'pending' as const, attempts: { $gt: 0 } }
    const [sent, pending, failed, retrying, next, last, recentFailures] = await Promise.all([
      store.events.countDocuments({ state: 'sent' }),
      store.events.countDocuments({ state: 'pending' }),
      store.events.countDocuments({ state: 'failed' }),
      store.events.countDocuments(waitingForRetry),
      store.events.findOne(waitingForRetry, { sort: { nextAttempt: 1 }, projection: { nextAttempt: 1 } }),
      store.reports.findOne({ _id: 'daily' }),
      store.events
        .find({ state: 'failed' })
        .sort({ lastAttempt: -1 })
        .limit(3)
        .project<Pick<Delivery<Date>, '_id' | 'attemptsLog'>>({ _id: 1, attemptsLog: 1 })
        .toArray(),
    ])
    let worker: WorkerState = 'disabled'
    if (webhookEnabled) worker = workerState?.() ?? 'stopped'

    res.json({
      checkedAt: clock().toISOString(),
      database: await databaseStatus(),
      worker,
      lastReport: last ? { date: last.date, at: last.at.toISOString() } : null,
      recentFailures: recentFailures.map(({ _id, attemptsLog }) => ({
        _id,
        attemptsLog: attemptsLog.map(({ at, outcome }) => ({ at: at.toISOString(), outcome })),
      })),
      deliveries: { sent, pending, failed, retrying, nextRetry: next?.nextAttempt.toISOString() ?? null },
    } satisfies Operations)
  })
}
