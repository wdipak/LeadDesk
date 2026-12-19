import { registerAuthentication, type AuthSettings } from './auth.js'
import { registerInbox } from './inbox.js'
import { timingSafeEqual } from 'node:crypto'
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { z } from 'zod'
import { enquiry, note, statuses, type Overview } from '../shared/leads.js'
import { hash, hour } from './store.js'

export interface Settings extends AuthSettings {
  cronSecret: string
  webhookEnabled: boolean
  clock?: () => Date
}

function matches(input: unknown, secret: string) {
  return (
    !!secret &&
    typeof input === 'string' &&
    timingSafeEqual(Buffer.from(hash(input)), Buffer.from(hash(secret)))
  )
}

export function routes(settings: Settings) {
  const { store, cronSecret, webhookEnabled, clock = () => new Date() } = settings
  const router = express.Router()
  const body = express.json({ limit: '24kb' })
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (
      !['GET', 'HEAD'].includes(req.method) &&
      (!req.is('application/json') ||
        req.get('sec-fetch-site') === 'cross-site' ||
        (req.get('origin') && req.get('origin') !== req.protocol + '://' + req.get('host')))
    ) {
      return res.status(403).json({ error: 'Use a same-origin JSON request.' })
    }
    next()
  })
  function limit(key: string, max: number, duration: number): RequestHandler {
    return async (req, res, next) => {
      const delay = await store.throttle(key + ':' + req.ip, clock(), duration, max)
      if (!delay) return next()
      res
        .set('Retry-After', String(delay))
        .status(429)
        .json({
          error: 'Too many attempts. Try again in ' + Math.ceil(delay / 60) + ' min.',
        })
    }
  }

  router.post('/enquiries', limit('form', 5, hour), body, async (req, res) => {
    if (req.body?.website) return res.json({ ok: true })
    const input = enquiry.safeParse(req.body)
    if (!input.success)
      return res
        .status(400)
        .json({ error: 'Check the enquiry details.', fields: z.flattenError(input.error).fieldErrors })
    const { website: _, ...contact } = input.data
    if ((await store.submit(contact, clock())) === 'conflict') {
      return res.status(409).json({
        error: 'We couldn’t match these contact details. Check the email and phone number together.',
      })
    }
    res.json({ ok: true })
  })

  router.get('/cron/daily', async (req, res) => {
    if (!matches(req.get('x-cron-secret'), cronSecret)) return res.status(401).json({ error: 'Unauthorized' })
    res.json(await store.summary(clock()))
  })

  registerAuthentication(router, settings, clock, limit('login', 10, hour / 4), body)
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
  registerInbox(router, store)
  router.get('/admin/leads/:id/activity', async (req, res) => {
    const entries = await store.activity
      .find({ leadId: req.params.id }, { projection: { leadId: 0, _id: 0 } })
      .sort({ at: -1 })
      .toArray()
    res.json(entries)
  })
  router.post('/admin/leads/:id/notes', body, async (req, res) => {
    const parsed = note.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Enter a note of 1 to 1,000 characters.' })
    const leadId = req.params.id
    if (!(await store.leads.findOne({ _id: leadId }, { projection: { _id: 1 } })))
      return res.status(404).json({ error: 'Lead not found.' })
    const entry = { kind: 'note' as const, at: clock(), text: parsed.data.text }
    await store.activity.insertOne({ leadId, ...entry })
    res.status(201).json(entry)
  })
  router.patch('/admin/leads/:id', body, async (req, res) => {
    const parsed = z.enum(statuses).safeParse(req.body?.status)
    if (!parsed.success) return res.status(400).json({ error: 'Unknown status.' })
    const lead = await store.change(req.params.id, parsed.data, clock())
    if (!lead) return res.status(404).json({ error: 'Lead not found.' })
    res.json(lead)
  })
  router.get('/admin/leads/:id/delivery', async (req, res) => {
    const delivery = await store.events.findOne(
      { leadId: req.params.id },
      {
        sort: { createdAt: -1 },
        projection: { payload: 0 },
      },
    )
    res.json({ delivery, enabled: webhookEnabled })
  })
  const fail: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' })
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' })
    console.error('API error', err.name, err.code)
    res.status(503).json({ error: 'Service temporarily unavailable. Please try again.' })
  }
  router.use(fail)
  return router
}
