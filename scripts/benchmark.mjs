import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import { MongoClient } from 'mongodb'
import { createApp } from '../dist/server/app.js'
import { Store } from '../dist/server/store.js'
import { budgets, statuses } from '../dist/shared/leads.js'

const run = promisify(execFile)
const workloads = {
  inbox: [20, 40],
  deep: [5, 20],
  filter: [5, 20],
  search: [1, 10],
  partial: [1, 10],
  report: [2, 20],
  csv: [1, 10],
  submit: [10, 100],
}
const sizes = [1000, 50000, 500000, 1000000]
const max = Number(process.argv[2] || 1000000)
assert(sizes.includes(max), 'Choose a maximum of 1000, 50000, 500000 or 1000000')
const dir = '.local/measurements'
await mkdir(dir, { recursive: true })
const k6Version = (await run('k6', ['version'])).stdout.trim()
console.log(k6Version)
const mongo = await MongoMemoryReplSet.create({
  replSet: { count: 1, ip: '127.0.0.1', args: ['--wiredTigerCacheSizeGB', '1'] },
})
const clock = () => new Date('2026-12-19T12:00:00+05:30')
const settings = {
  adminEmail: 'staff@example.test',
  adminPassword: randomUUID(),
  sessionSecret: randomUUID(),
  cronSecret: randomUUID(),
  secure: false,
  webhookEnabled: false,
  clock,
}
let client, server
try {
  client = await MongoClient.connect(mongo.getUri('benchmark'))
  const db = client.db()
  const store = new Store(db)
  await store.init()
  const mongoVersion = (await db.admin().serverInfo()).version
  console.log('Node', process.version, 'MongoDB', mongoVersion)
  const app = createApp({ settings: { ...settings, store }, render: true, databaseStatus: () => 'connected' })
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port
  const auth = await fetch('http://127.0.0.1:' + port + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: settings.adminEmail, password: settings.adminPassword }),
  })
  assert.equal(auth.status, 200)
  const cookie = auth.headers.get('set-cookie').split(';')[0]
  const rows = []
  const plans = []
  let seeded = 0
  for (const [batch, size] of sizes.entries()) {
    if (size > max) break
    console.log('Seeding', size)
    while (seeded < size) {
      const docs = Array.from({ length: Math.min(2500, size - seeded) }, () => {
        const i = seeded++
        const createdAt = new Date(Date.parse('2026-12-19T00:00:00+05:30') - 1 - i * 1728)
        return {
          _id: randomUUID(),
          name: 'Contact ' + i,
          company: 'Business ' + (i % 1000),
          email: 'lead' + i + '@example.test',
          phone: String(9000000000 + i),
          message: 'Looking for pricing and availability for a project next month.',
          status: statuses[i % 4],
          budget: budgets[i % 5],
          createdAt,
          updatedAt: createdAt,
          history: [],
        }
      })
      await store.leads.insertMany(docs)
    }
    assert.equal(await store.leads.countDocuments(), size)
    for (const [kind, [vus, n]] of Object.entries(workloads)) {
      const file = dir + '/' + size + '-' + kind + '.json'
      await run(
        'k6',
        [
          'run',
          '--no-usage-report',
          '--quiet',
          '--vus',
          String(vus),
          '--iterations',
          String(n),
          '--duration',
          '4m',
          '--summary-export',
          file,
          'scripts/load.js',
        ],
        {
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            PORT: String(port),
            SIZE: String(size),
            WORKLOAD: kind,
            BATCH: String(batch),
            BUDGET: budgets[0],
            SESSION: cookie,
            CRON: settings.cronSecret,
          },
        },
      )
      const { metrics } = JSON.parse(await readFile(file, 'utf8'))
      const latency = metrics.http_req_duration
      const row = {
        size,
        kind,
        vus,
        n: metrics.http_reqs.count,
        rps: metrics.http_reqs.rate,
        median: latency.med,
        p95: latency['p(95)'],
        failed: metrics.invalid_response.passes,
      }
      assert.equal(row.n, n)
      assert.equal(metrics.invalid_response.passes + metrics.invalid_response.fails, n)
      console.log(
        size,
        kind,
        row.median.toFixed(1),
        row.p95.toFixed(1),
        'ms',
        row.rps.toFixed(1),
        'r/s',
        row.failed,
        'failed',
      )
      rows.push(row)
      await writeFile(
        dir + '/results.json',
        JSON.stringify({ node: process.version, mongoVersion, k6Version, rows }, null, 2),
      )
    }
    const phone = '9000000000'
    const literal = new RegExp(RegExp.escape(phone), 'i')
    for (const [name, filter] of Object.entries({
      substring: { $or: [{ name: literal }, { email: literal }, { phone: literal }] },
      exact: { phone },
    })) {
      const { executionStats: stats } = await store.leads.find(filter).explain('executionStats')
      plans.push({
        size,
        name,
        docs: stats.totalDocsExamined,
        keys: stats.totalKeysExamined,
        ms: stats.executionTimeMillis,
        matched: stats.nReturned,
      })
    }
    await writeFile(dir + '/plans.json', JSON.stringify(plans, null, 2))
    const writes = await store.leads.deleteMany({ createdAt: clock() })
    assert.equal(writes.deletedCount, workloads.submit[1])
  }
} finally {
  server?.close()
  await client?.close()
  await mongo.stop()
}
