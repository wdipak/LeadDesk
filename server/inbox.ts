import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { Router } from 'express'
import { z } from 'zod'
import { csvHeader, csvLead } from '../shared/csv.js'
import { budgets, statuses, type Status } from '../shared/leads.js'
import { emptyCounts, search, type RecordLead, type Store } from './store.js'

const filters = z.object({
  q: z.string().trim().max(254).optional(),
  budget: z.enum(budgets).optional(),
  status: z.enum(statuses).optional(),
  date: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
})
const pageSize = 12
const sort = { createdAt: -1, _id: -1 } as const

type Counts = Record<Status, number>
type Group = { _id: Status; n: number }
type Base = ReturnType<typeof search>
const group = { $group: { _id: '$status', n: { $sum: 1 } } }

function totals(groups: Group[]) {
  const counts = emptyCounts(statuses)
  for (const row of groups) counts[row._id] = row.n
  return counts
}

// Share only concurrent reads. Settled results never survive to the next request.
function tabCounts(store: Store) {
  const pending = new Map<string, Promise<Counts>>()
  async function count(base: Base) {
    const counts = emptyCounts(statuses)
    const hint = base.budget ? { budget: 1, status: 1, ...sort } : { status: 1, ...sort }
    await Promise.all(
      statuses.map(async (status) => {
        counts[status] = await store.leads.countDocuments({ ...base, status }, { hint })
      }),
    )
    return counts
  }
  return (base: Base) => {
    const key = JSON.stringify([store.revision, base])
    const current = pending.get(key)
    if (current) return current
    const next = count(base).finally(() => pending.delete(key))
    pending.set(key, next)
    return next
  }
}

export function registerInbox(router: Router, store: Store) {
  const count = tabCounts(store)
  router.get(['/admin/leads', '/admin/leads.csv'], async (req, res) => {
    const query = filters.safeParse(req.query)
    if (!query.success) return res.status(400).json({ error: 'Invalid filters.' })
    const { q, budget, status, page, date } = query.data
    const base = search(q, budget, date)
    const where = status ? { ...base, status } : base
    const offset = (page - 1) * pageSize
    if (req.path.endsWith('.csv')) {
      async function* rows() {
        yield csvHeader
        for await (const lead of store.leads.find(where).sort(sort)) yield csvLead(lead)
      }
      res.attachment('leaddesk.csv')
      await pipeline(Readable.from(rows()), res)
      return
    }
    let counts: Counts
    let leads
    if (q) {
      // Match once for both the page and the counts, especially for unindexed substrings.
      const [result] = await store.leads
        .aggregate<{ groups: Group[]; leads: RecordLead[] }>([
          { $match: base },
          {
            $facet: {
              groups: [group],
              leads: [
                ...(status ? [{ $match: { status } }] : []),
                { $sort: sort },
                { $skip: offset },
                { $limit: pageSize },
              ],
            },
          },
        ])
        .toArray()
      counts = totals(result!.groups)
      leads = result!.leads
    } else {
      ;[leads, counts] = await Promise.all([
        store.leads.find(where).sort(sort).skip(offset).limit(pageSize).toArray(),
        count(base),
      ])
    }
    const total = status ? counts[status] : Object.values(counts).reduce((a, b) => a + b, 0)
    res.json({ leads, counts, total, pageSize })
  })
}
