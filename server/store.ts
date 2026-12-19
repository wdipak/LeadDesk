import MongoStore from 'connect-mongo'
import { createHash, randomUUID } from 'node:crypto'
import { MongoServerError, type Db, type Filter } from 'mongodb'
import {
  budgets,
  statuses,
  type Activity,
  type Contact,
  type Delivery,
  type Lead,
  type Status,
} from '../shared/leads.js'

export const hour = 3600000
export const day = 24 * hour
const istOffset = 330 * 60000
function dateRange(date: string) {
  const start = new Date(date + 'T00:00:00+05:30')
  return { $gte: start, $lt: new Date(+start + day) }
}
export const hash = (text: string) => createHash('sha256').update(text).digest('hex')
type Dated<T> = {
  [K in keyof T]: K extends 'createdAt' | 'updatedAt' | 'lastAttempt' | 'nextAttempt' ? Date : T[K]
}
type ActivityRecord = Activity<Date> & { leadId: string }
export type RecordLead = Omit<Dated<Lead>, 'history'> & { history: { from: Status; to: Status; at: Date }[] }
interface Expiring {
  _id: string
  expires: Date
}
interface Event extends Omit<Dated<Delivery>, 'attemptsLog'> {
  _id: string
  leadId: string
  receivedAt?: Date
  createdAt: Date
  payload: { id: string; type: string; at: Date; lead: Omit<RecordLead, 'history'> }
  attemptsLog: { at: Date; outcome: string }[]
}

export class Store {
  leads
  events
  activity
  reports
  private limits
  private locks
  constructor(private db: Db) {
    this.leads = db.collection<RecordLead>('leads')
    this.activity = db.collection<ActivityRecord>('activity')
    this.reports = db.collection<{ _id: string; date: string; at: Date }>('reports')
    this.events = db.collection<Event>('deliveries')
    this.limits = db.collection<Expiring & { hits: Date[] }>('limits')
    this.locks = db.collection<Expiring>('contactLocks')
  }
  sessionStore() {
    return MongoStore.create({
      client: this.db.client,
      dbName: this.db.databaseName,
      collectionName: 'sessions',
      autoRemove: 'disabled',
      transformId: hash,
      touchAfter: 8 * 60 * 60,
    })
  }
  async init() {
    await Promise.all([
      ...[this.db.collection('sessions'), this.limits, this.locks].map((c) =>
        c.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
      ),
      this.leads.createIndex({ email: 1, updatedAt: -1 }),
      this.leads.createIndex({ phone: 1, updatedAt: -1 }),
      this.leads.createIndex({ createdAt: -1, _id: -1 }),
      this.leads.createIndex({ budget: 1, createdAt: -1, _id: -1 }),
      this.leads.createIndex({ status: 1, createdAt: -1, _id: -1 }),
      this.leads.createIndex({ budget: 1, status: 1, createdAt: -1, _id: -1 }),
      this.activity.createIndex({ leadId: 1, at: -1 }),
      this.events.createIndex({ state: 1, nextAttempt: 1 }),
      this.events.createIndex({ leadId: 1, createdAt: -1 }),
    ])
  }

  async throttle(key: string, now: Date, windowMs: number, max: number) {
    // Return the previous window atomically. Rejected attempts never extend it.
    const cutoff = new Date(+now - windowMs)
    const previous = await this.limits.findOneAndUpdate(
      { _id: hash(key) },
      [
        {
          $set: {
            hits: { $filter: { input: { $ifNull: ['$hits', []] }, cond: { $gt: ['$$this', cutoff] } } },
          },
        },
        {
          $set: {
            hits: {
              $cond: [{ $lt: [{ $size: '$hits' }, max] }, { $concatArrays: ['$hits', [now]] }, '$hits'],
            },
            expires: { $cond: [{ $lt: [{ $size: '$hits' }, max] }, new Date(+now + windowMs), '$expires'] },
          },
        },
      ],
      { upsert: true, returnDocument: 'before' },
    )
    const recent = previous?.hits.filter((h) => h > cutoff) || []
    return recent.length < max ? 0 : Math.ceil((Math.min(...recent.map(Number)) - +cutoff) / 1000)
  }

  // Invalidate any in-flight tab totals when a write commits on this instance.
  revision = 0

  async submit(contact: Contact, now: Date) {
    // Both identifiers serialize concurrent writers, even when no lead exists yet.
    const locks = [hash('email:' + contact.email), hash('phone:' + contact.phone)].sort()
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await this.db.client.withSession((session) =>
          session.withTransaction(async () => {
            for (const _id of locks) {
              await this.locks.updateOne(
                { _id },
                { $set: { expires: new Date(+now + day), nonce: randomUUID() } },
                { upsert: true, session },
              )
            }
            const matches = await this.leads
              .find(
                {
                  updatedAt: { $gt: new Date(+now - day) },
                  $or: [{ email: contact.email }, { phone: contact.phone }],
                },
                { session },
              )
              .limit(2)
              .toArray()
            if (matches.length > 1) return 'conflict'
            const match = matches[0]
            if (match) {
              await this.activity.insertOne(
                {
                  leadId: match._id,
                  at: now,
                  kind: 'revision',
                  previousMessage: match.message,
                  previousBudget: match.budget,
                },
                { session },
              )
              await this.leads.updateOne(
                { _id: match._id },
                { $set: contact, $max: { updatedAt: now } },
                { session },
              )
            } else {
              await this.leads.insertOne(
                { _id: randomUUID(), ...contact, createdAt: now, updatedAt: now, status: 'new', history: [] },
                { session },
              )
            }
            return 'accepted'
          }),
        )
        this.revision++
        return result
      } catch (error) {
        // Two first-time upserts can race on the unique lock key.
        if (!(error instanceof MongoServerError && error.code === 11000 && attempt < 3)) throw error
      }
    }
  }

  async change(_id: string, to: Status, now: Date) {
    const result = await this.db.client.withSession((session) =>
      session.withTransaction(async () => {
        const lead = await this.leads.findOne({ _id }, { session })
        if (!lead || lead.status === to) return lead
        const entry = { from: lead.status, to, at: now }
        const updated = await this.leads.findOneAndUpdate(
          { _id },
          { $set: { status: to }, $push: { history: entry } },
          { session, returnDocument: 'after' },
        )
        if (updated && to === 'qualified') {
          const id = randomUUID()
          const { history: _, ...snapshot } = updated
          await this.events.insertOne(
            {
              _id: id,
              leadId: _id,
              createdAt: now,
              state: 'pending',
              attempts: 0,
              nextAttempt: now,
              attemptsLog: [],
              payload: { id, type: 'lead.qualified', at: now, lead: snapshot },
            },
            { session },
          )
        }
        return updated
      }),
    )
    this.revision++
    return result
  }

  async summary(now: Date, period: 'today' | 'yesterday' = 'yesterday') {
    const date = new Date(+now + istOffset - (period === 'today' ? 0 : day)).toISOString().slice(0, 10)
    const byStatus = emptyCounts(statuses)
    const byBudget = emptyCounts(budgets)
    const rows = this.leads.aggregate<{ _id: Pick<RecordLead, 'status' | 'budget'>; n: number }>([
      { $match: { createdAt: dateRange(date) } },
      { $group: { _id: { status: '$status', budget: '$budget' }, n: { $sum: 1 } } },
    ])
    let total = 0
    for await (const { _id, n } of rows) {
      byStatus[_id.status] += n
      byBudget[_id.budget] += n
      total += n
    }
    return {
      date,
      timezone: 'Asia/Kolkata',
      total,
      byStatus,
      byBudget,
    }
  }
}

export function emptyCounts<T extends string>(keys: readonly T[]) {
  return Object.fromEntries(keys.map((k) => [k, 0])) as Record<T, number>
}
export function search(q?: string, budget?: Contact['budget'], date?: string): Filter<RecordLead> {
  const filter: Filter<RecordLead> = {}
  if (date) filter.createdAt = dateRange(date)
  if (budget) filter.budget = budget
  // A complete mobile number is an exact phone lookup. Short fragments remain literal searches.
  if (q && /^(?:\+91[ -]?)?[6-9]\d{9}$/.test(q)) filter.phone = q.slice(-10)
  else if (q) {
    const literal = new RegExp(RegExp.escape(q), 'i')
    filter.$or = [{ name: literal }, { email: literal }, { phone: literal }]
  }
  return filter
}
