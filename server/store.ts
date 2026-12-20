import MongoStore from 'connect-mongo'
import { createHash, randomUUID } from 'node:crypto'
import { MongoServerError, type ClientSession, type Db, type Filter } from 'mongodb'
import {
  budgets,
  statuses,
  type Activity,
  type Contact,
  type Delivery,
  type Lead,
  type Status,
} from '../shared/leads.js'

export const hour = 60 * 60 * 1000
export const day = 24 * hour
// India is always 5 hours and 30 minutes ahead of UTC.
const istOffset = 5.5 * hour

function indiaDate(now: Date, period: 'today' | 'yesterday') {
  const timeToSubtract = period === 'yesterday' ? day : 0
  const localTime = now.getTime() + istOffset - timeToSubtract
  return new Date(localTime).toISOString().slice(0, 10)
}

function dateRange(date: string) {
  const start = new Date(date + 'T00:00:00+05:30')
  return { $gte: start, $lt: new Date(start.getTime() + day) }
}

export function hash(text: string) {
  return createHash('sha256').update(text).digest('hex')
}

type ActivityRecord = Activity<Date> & { leadId: string }
export type RecordLead = Lead<Date>
interface Expiring {
  _id: string
  expires: Date
}
interface Event extends Delivery<Date> {
  leadId: string
  receivedAt?: Date
  createdAt: Date
  payload: { id: string; type: string; at: Date; lead: Omit<RecordLead, 'history'> }
}

export class Store {
  leads
  events
  activity
  reports
  private limits
  private locks
  // Stop sharing old inbox counts when this server saves a change.
  revision = 0

  constructor(private db: Db) {
    this.leads = db.collection<RecordLead>('lekha_leads')
    this.activity = db.collection<ActivityRecord>('lekha_activity')
    this.reports = db.collection<{ _id: string; date: string; at: Date }>('lekha_reports')
    this.events = db.collection<Event>('lekha_deliveries')
    this.limits = db.collection<Expiring & { hits: Date[] }>('lekha_limits')
    this.locks = db.collection<Expiring>('lekha_contactLocks')
  }

  sessionStore() {
    return MongoStore.create({
      client: this.db.client,
      dbName: this.db.databaseName,
      collectionName: 'lekha_sessions',
      autoRemove: 'disabled',
      transformId: hash,
      touchAfter: 8 * 60 * 60,
    })
  }

  async init() {
    await Promise.all([
      ...[this.db.collection('lekha_sessions'), this.limits, this.locks].map((c) =>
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
      this.events.createIndex({ lastAttempt: -1 }, { partialFilterExpression: { state: 'failed' } }),
      this.events.createIndex({ leadId: 1, createdAt: -1 }),
    ])
  }

  async throttle(key: string, now: Date, windowMs: number, max: number) {
    const cutoff = new Date(now.getTime() - windowMs)
    const expires = new Date(now.getTime() + windowMs)
    const recentHits = {
      $filter: { input: { $ifNull: ['$hits', []] }, as: 'hit', cond: { $gt: ['$$hit', cutoff] } },
    }
    const hasRoom = { $lt: [{ $size: '$hits' }, max] }

    // MongoDB drops old hits and checks the limit in one write, even across servers.
    // A blocked request must not make the caller wait longer.
    const previous = await this.limits.findOneAndUpdate(
      { _id: hash(key) },
      [
        { $set: { hits: recentHits } },
        {
          $set: {
            hits: { $cond: [hasRoom, { $concatArrays: ['$hits', [now]] }, '$hits'] },
            expires: { $cond: [hasRoom, expires, '$expires'] },
          },
        },
      ],
      { upsert: true, returnDocument: 'before' },
    )
    if (!previous) return 0
    const recent = previous.hits.filter((hit) => hit > cutoff)
    if (recent.length < max) return 0

    const firstHit = Math.min(...recent.map((hit) => hit.getTime()))
    const waitMs = firstHit + windowMs - now.getTime()
    return Math.ceil(waitMs / 1000)
  }

  async submit(contact: Contact, now: Date) {
    const maxRetries = 3
    let retries = 0
    while (true) {
      try {
        const result = await this.db.client.withSession((session) =>
          session.withTransaction(() => this.saveEnquiry(contact, now, session)),
        )
        this.revision++
        return result
      } catch (error) {
        // Two requests can try to create the same contact lock at the same time.
        const duplicateKey = error instanceof MongoServerError && error.code === 11000
        if (!duplicateKey || retries >= maxRetries) throw error
        retries++
      }
    }
  }

  private async saveEnquiry(
    contact: Contact,
    now: Date,
    session: ClientSession,
  ): Promise<'conflict' | 'accepted'> {
    // Lock both identifiers in a consistent order before looking for a match.
    const locks = [hash('email:' + contact.email), hash('phone:' + contact.phone)].sort()
    const expires = new Date(now.getTime() + day)
    for (const lockId of locks) {
      await this.locks.updateOne(
        { _id: lockId },
        { $set: { expires, nonce: randomUUID() } },
        { upsert: true, session },
      )
    }

    // Two different leads may match the email and phone. Never merge them.
    const cutoff = new Date(now.getTime() - day)
    const matches = await this.leads
      .find(
        {
          updatedAt: { $gt: cutoff },
          $or: [{ email: contact.email }, { phone: contact.phone }],
        },
        { session },
      )
      .limit(2)
      .toArray()
    if (matches.length > 1) return 'conflict'

    const lead = matches[0]
    if (!lead) {
      await this.leads.insertOne(
        { _id: randomUUID(), ...contact, createdAt: now, updatedAt: now, status: 'new', history: [] },
        { session },
      )
      return 'accepted'
    }

    await this.activity.insertOne(
      {
        leadId: lead._id,
        at: now,
        kind: 'revision',
        previousMessage: lead.message,
        previousBudget: lead.budget,
      },
      { session },
    )
    await this.leads.updateOne({ _id: lead._id }, { $set: contact, $max: { updatedAt: now } }, { session })
    return 'accepted'
  }

  // Save the status and its webhook together so a restart cannot lose the delivery.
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
    const date = indiaDate(now, period)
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
  const counts = {} as Record<T, number>
  for (const key of keys) counts[key] = 0
  return counts
}
export function search(q?: string, budget?: Contact['budget'], date?: string): Filter<RecordLead> {
  const filter: Filter<RecordLead> = {}
  if (date) filter.createdAt = dateRange(date)
  if (budget) filter.budget = budget
  if (!q) return filter

  // A complete mobile number is an exact phone lookup. Short fragments remain literal searches.
  if (/^(?:\+91[ -]?)?[6-9]\d{9}$/.test(q)) {
    filter.phone = q.slice(-10)
  } else {
    const literal = new RegExp(RegExp.escape(q), 'i')
    filter.$or = [{ name: literal }, { email: literal }, { phone: literal }]
  }
  return filter
}
