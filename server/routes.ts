import { registerAuthentication, type AuthSettings } from './auth.js'
import { registerInbox } from './inbox.js'
import { log, requestLog } from './log.js'
import { registerDailyReport, registerOperations, type OperationsSettings } from './operations.js'
import type { DatabaseStatus } from '../shared/health.js'
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { z } from 'zod'
import { enquiry, note, statuses } from '../shared/leads.js'
import { limits } from '../shared/limits.js'
import { timingSafeEqual } from 'node:crypto'
import { hash, hour } from './store.js'

export interface Settings extends AuthSettings, OperationsSettings {
  clock?: () => Date
  receiverSecret?: string
  lekhaOrigin?: string
}

export function routes(settings: Settings, databaseStatus: () => DatabaseStatus | Promise<DatabaseStatus>) {
  const { store, clock = () => new Date() } = settings
  const router = express.Router()
  const body = express.json({ limit: '24kb' })
  router.use(requestLog)
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const origin = req.get('origin')
    // The public site can submit an enquiry without using an admin cookie.
    if (req.path === '/enquiries' && origin && origin === settings.lekhaOrigin) {
      res.vary('Origin')
      if (req.method === 'OPTIONS' && req.get('Access-Control-Request-Method') === 'POST') {
        res.set('Access-Control-Allow-Origin', origin)
        res.set('Access-Control-Allow-Methods', 'POST')
        res.set('Access-Control-Allow-Headers', 'Content-Type')
        return res.sendStatus(204)
      }
      if (req.method === 'POST' && req.is('application/json')) {
        res.set('Access-Control-Allow-Origin', origin)
        return next()
      }
    }
    if (req.method === 'GET' || req.method === 'HEAD') return next()

    const expectedOrigin = req.protocol + '://' + req.get('host')
    const foreignOrigin = origin && origin !== expectedOrigin
    const crossSite = req.get('sec-fetch-site') === 'cross-site'
    if (foreignOrigin || crossSite || !req.is('application/json')) {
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
    const result = await store.submit(contact, clock())
    if (result === 'conflict') {
      return res.status(409).json({
        error: 'Please check that your email and phone number are correct, then try again.',
      })
    }
    res.json({ ok: true })
  })

  const secret = settings.receiverSecret
  if (secret) {
    const expected = Buffer.from(hash('Bearer ' + secret))
    const event = z.object({
      id: z.uuid(),
      type: z.literal('lead.qualified'),
      lead: z.object({ _id: z.uuid() }),
    })
    router.post('/webhooks/qualified', body, async (req, res) => {
      const received = Buffer.from(hash(req.get('authorization') ?? ''))
      if (!timingSafeEqual(received, expected)) return res.sendStatus(401)
      const parsed = event.safeParse(req.body)
      if (!parsed.success || req.get('idempotency-key') !== parsed.data.id) return res.sendStatus(400)
      // Persist the first receipt even if the sender retries after a lost response.
      const receipt = await store.events.updateOne(
        { _id: parsed.data.id, leadId: parsed.data.lead._id },
        { $min: { receivedAt: clock() } },
      )
      res.sendStatus(receipt.matchedCount ? 204 : 404)
    })
  }
  registerDailyReport(router, settings, clock)
  registerAuthentication(router, settings, clock, limit('login', 10, hour / 4), body)
  registerOperations(router, settings, clock, databaseStatus)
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
    if (!parsed.success) {
      const max = limits.note.toLocaleString('en-IN')
      return res.status(400).json({ error: 'Enter a note of 1 to ' + max + ' characters.' })
    }
    const leadId = req.params.id
    const lead = await store.leads.findOne({ _id: leadId }, { projection: { _id: 1 } })
    if (!lead) return res.status(404).json({ error: 'Lead not found.' })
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
    res.json({ delivery, enabled: settings.webhookEnabled })
  })
  const fail: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' })
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' })
    log('api.error', { id: res.get('X-Request-Id'), name: err.name, code: err.code })
    res.status(503).json({ error: 'Service temporarily unavailable. Please try again.' })
  }
  router.use(fail)
  return router
}
