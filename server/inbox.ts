import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { Filter } from 'mongodb'
import type { Router } from 'express'
import { z } from 'zod'
import { limits } from '../shared/limits.js'
import { csvHeader, csvLead } from '../shared/csv.js'
import { budgets, statuses, type Status } from '../shared/leads.js'
import { emptyCounts, search, type RecordLead, type Store } from './store.js'

const filters = z.object({
  q: z.string().trim().max(limits.search).optional(),
  budget: z.enum(budgets).optional(),
  status: z.enum(statuses).optional(),
  date: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
})
const pageSize = 12
const sort = { createdAt: -1, _id: -1 } as const

type Counts = Record<Status, number>
type Group = { _id: Status; n: number }
type LeadFilter = Filter<RecordLead>
const group = { $group: { _id: '$status', n: { $sum: 1 } } }

function totals(groups: Group[]) {
  const counts = emptyCounts(statuses)
  for (const row of groups) counts[row._id] = row.n
  return counts
}

// Share only concurrent reads. Settled results never survive to the next request.
function createStatusCounter(store: Store) {
  const pending = new Map<string, Promise<Counts>>()
  async function count(base: LeadFilter) {
    const counts = emptyCounts(statuses)
    const hint = base.budget ? { budget: 1, status: 1, ...sort } : { status: 1, ...sort }
    await Promise.all(
      statuses.map(async (status) => {
        counts[status] = await store.leads.countDocuments({ ...base, status }, { hint })
      }),
    )
    return counts
  }
  return (base: LeadFilter) => {
    const key = JSON.stringify([store.revision, base])
    const current = pending.get(key)
    if (current) return current
    const next = count(base).finally(() => pending.delete(key))
    pending.set(key, next)
    return next
  }
}

// Search once. The tabs count every matching status, but the page shows only the selected one.
async function searchPage(store: Store, base: LeadFilter, offset: number, status?: Status) {
  const page = []
  if (status) page.push({ $match: { status } })
  page.push({ $sort: sort }, { $skip: offset }, { $limit: pageSize })

  const [result] = await store.leads
    .aggregate<{ groups: Group[]; leads: RecordLead[] }>([
      { $match: base },
      { $facet: { groups: [group], leads: page } },
    ])
    .toArray()
  if (!result) return { counts: emptyCounts(statuses), leads: [] }
  return { counts: totals(result.groups), leads: result.leads }
}

async function* csvRows(store: Store, filter: LeadFilter) {
  yield csvHeader
  for await (const lead of store.leads.find(filter).sort(sort)) {
    yield csvLead(lead)
  }
}

export function registerInbox(router: Router, store: Store) {
  const countStatuses = createStatusCounter(store)
  router.get(['/admin/leads', '/admin/leads.csv'], async (req, res) => {
    const query = filters.safeParse(req.query)
    if (!query.success) return res.status(400).json({ error: 'Invalid filters.' })
    const { q, budget, status, page, date } = query.data
    const base = search(q, budget, date)
    const where = status ? { ...base, status } : base
    const offset = (page - 1) * pageSize

    if (req.path.endsWith('.csv')) {
      res.attachment('leaddesk.csv')
      await pipeline(Readable.from(csvRows(store, where)), res)
      return
    }

    let counts: Counts
    let leads: RecordLead[]
    if (q) {
      const result = await searchPage(store, base, offset, status)
      counts = result.counts
      leads = result.leads
    } else {
      // Start both queries together so the page does not have to wait for the counts.
      const pageRows = store.leads.find(where).sort(sort).skip(offset).limit(pageSize).toArray()
      const [rows, statusCounts] = await Promise.all([pageRows, countStatuses(base)])
      leads = rows
      counts = statusCounts
    }
    const total = status ? counts[status] : Object.values(counts).reduce((sum, count) => sum + count, 0)
    res.json({ leads, counts, total, pageSize })
  })
}
