import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { MongoClient } from 'mongodb'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import request from 'supertest'
import { beforeAll, afterAll, beforeEach, it, expect, vi } from 'vitest'
import { createApp } from '../server/app.js'
import { Store, hour, day } from '../server/store.js'
import { deliver } from '../server/delivery.js'
import { budgets } from '../shared/leads.js'
import { summaryText } from '../client/src/format.js'

let replica: MongoMemoryReplSet
let client: MongoClient
let store: Store
let app: ReturnType<typeof createApp>
let now: number
const clock = () => new Date(now)
const adminPassword = randomUUID()
const adminEmail = 'admin@example.test'
const sessionSecret = randomUUID()
const cronSecret = randomUUID()
const lekhaOrigin = 'https://shop.example.test'
const contact = {
  name: 'Anita Das',
  company: 'Strata',
  email: 'anita@example.org',
  phone: '9812345678',
  message: 'Enquiry for a website',
  budget: budgets[1],
}
const post = (values = {}) =>
  request(app)
    .post('/api/enquiries')
    .send({ ...contact, ...values })
async function login() {
  const agent = request.agent(app)
  await agent
    .post('/api/login')
    .send({ email: adminEmail, password: adminPassword })
    .expect(200)
    .expect('Set-Cookie', /HttpOnly.*SameSite=Strict/)
  return agent
}

beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  client = await MongoClient.connect(replica.getUri('test'))
}, 180000)
afterAll(async () => {
  await client?.close()
  await replica?.stop()
})
beforeEach(async () => {
  now = Date.parse('2026-12-18T18:30:00.000Z')
  store = new Store(client.db(randomUUID()))
  await store.init()
  app = instance()
})

function instance(
  overrides: {
    adminPassword?: string
    sessionSecret?: string
    secure?: boolean
    receiverSecret?: string
  } = {},
) {
  return createApp({
    databaseStatus: () => 'connected',
    render: overrides.secure,
    settings: {
      store,
      lekhaOrigin,
      adminEmail,
      sessionSecret,
      adminPassword,
      cronSecret,
      clock,
      secure: false,
      webhookEnabled: true,
      ...overrides,
    },
  })
}

it('requires both configured credentials and returns one generic error', async () => {
  for (const fields of [
    { password: adminPassword },
    { email: adminEmail, password: 'wrong' },
    { email: 'unlisted@example.test', password: adminPassword },
    { email: [adminEmail], password: adminPassword },
  ]) {
    const denied = await request(app)
      .post('/api/login')
      .send(fields)
      .expect(401, { error: 'Incorrect email or password.' })
    expect(denied.headers['set-cookie']).toBeUndefined()
  }
  await request(app)
    .post('/api/login')
    .send({ email: '  ' + adminEmail.toUpperCase() + ' ', password: adminPassword })
    .expect(200)
})

it('restores sessions on restart and invalidates them on rotation and logout', async () => {
  const login = await request(app)
    .post('/api/login')
    .send({ email: adminEmail, password: adminPassword })
    .expect(200, { ok: true })
  const cookie = login.get('set-cookie')![0]!.split(';')[0]!
  const check = (server: typeof app) => request(server).get('/api/admin/session').set('Cookie', cookie)
  await check(instance()).expect(200)
  await check(instance({ adminPassword: randomUUID() })).expect(401)
  await check(instance({ sessionSecret: randomUUID() })).expect(401)
  await request(app).post('/api/admin/logout').set('Cookie', cookie).send({}).expect(200)
  await check(app).expect(401)
})

it('sets a secure host-only cookie behind the hosting proxy', async () => {
  const response = await request(instance({ secure: true }))
    .post('/api/login')
    .set('X-Forwarded-Proto', 'https')
    .send({ email: adminEmail, password: adminPassword })
    .expect(200)
  expect(response.get('set-cookie')![0]).toMatch(/^__Host-ld=.*Path=\/;.*HttpOnly; Secure; SameSite=Strict/)
})

it('applies the login quota separately from the public enquiry limit', async () => {
  for (let i = 0; i < 10; i++) await request(app).post('/api/login').send({}).expect(401)
  await request(app).post('/api/login').send({}).expect(429).expect('Retry-After', '900')
  await post().expect(200)
  now += 15 * 60000
  await login()
})

it.each([
  { email: 'no' },
  { phone: '1234567890' },
  { phone: '9876' },
  { budget: 'invalid' },
  { name: ' ' },
  { message: '' },
  { company: { invalid: true } },
])('rejects invalid input %j', async (fields) => {
  await post(fields).expect(400)
  expect(await store.leads.countDocuments()).toBe(0)
})
it('silently skips the trap and counts rejected attempts against a rolling limit', async () => {
  await post({ website: 'spam' }).expect(200)
  expect(await store.leads.countDocuments()).toBe(0)
  await post({ email: 'bad' }).expect(400)
  for (let i = 0; i < 3; i++) await post().expect(200)
  now += hour - 1000
  await post().expect(429).expect('Retry-After', '1')
  now += 1000
  await post().expect(200)
})
it('admits five concurrent attempts, refuses the sixth and serializes duplicate inserts', async () => {
  const results = await Promise.all(Array.from({ length: 6 }, () => post()))
  expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 429])
  expect(await store.leads.countDocuments()).toBe(1)
})
it('limits independent public clients behind the hosting proxy in a rolling hour', async () => {
  const api = request(instance({ secure: true }))
  const submit = (ip: string) => api.post('/api/enquiries').set('X-Forwarded-For', ip).send(contact)
  for (let i = 0; i < 5; i++) {
    await submit('192.0.2.1').expect(200)
    now += 60000
  }
  await submit('192.0.2.1').expect(429).expect('Retry-After', '3300')
  await submit('192.0.2.2').expect(200)
  now += 55 * 60000
  await submit('192.0.2.1').expect(200)
  await submit('192.0.2.1').expect(429).expect('Retry-After', '60')
})

it.each([{ phone: '8999999999', email: '  ANITA@example.org ' }, { email: 'other@example.org' }])(
  'updates only the matched lead, preserving status and history %j',
  async (change) => {
    await post().expect(200)
    const first = await store.leads.findOne()
    await store.change(first!._id, 'contacted', clock())
    now += day - 1
    await post({ ...change, company: 'Revised' }).expect(200)
    expect(await store.leads.countDocuments()).toBe(1)
    expect(await store.leads.findOne()).toMatchObject({
      _id: first!._id,
      company: 'Revised',
      status: 'contacted',
      history: [{ from: 'new', to: 'contacted' }],
    })
  },
)
it('uses the latest submission and starts a new lead at exactly 24 hours', async () => {
  await post().expect(200)
  now += 18 * hour
  await post().expect(200)
  now += 18 * hour
  await post().expect(200)
  expect(await store.leads.countDocuments()).toBe(1)
  now += day
  await post().expect(200)
  expect(await store.leads.countDocuments()).toBe(2)
})
it('leaves conflicting contacts unchanged', async () => {
  await post().expect(200)
  await post({ email: 'test@example.org', phone: '9000000000' }).expect(200)
  await post({ phone: '9000000000', name: 'Changed' }).expect(409)
  expect(await store.leads.countDocuments({ name: 'Changed' })).toBe(0)
})
it('protects the admin endpoints, rejects cross-site requests and expires sessions', async () => {
  await request(app).get('/api/admin/leads.csv').expect(401)
  await request(app).post('/api/login').send({ password: {} }).expect(401)
  const agent = await login()
  await agent
    .patch('/api/admin/leads/abc')
    .set('Origin', 'https://other.test')
    .send({ status: 'lost' })
    .expect(403)
  await agent.post('/api/admin/logout').send({}).expect(200)
  await agent.get('/api/admin/leads').expect(401)
  const second = await login()
  now += 8 * hour
  await second.get('/api/admin/leads').expect(401)
})
it('timestamps every change and queues a new delivery only on entry to qualified', async () => {
  await post().expect(200)
  const { _id } = (await store.leads.findOne())!
  const agent = await login()
  const path = '/api/admin/leads/' + _id
  const started = now
  for (const status of ['contacted', 'qualified', 'qualified', 'lost', 'new', 'qualified']) {
    now += 1000
    await agent.patch(path).send({ status }).expect(200)
  }
  await agent.patch(path).send({ status: 'unknown' }).expect(400)
  expect((await store.leads.findOne())!.history).toEqual([
    { from: 'new', to: 'contacted', at: new Date(started + 1000) },
    { from: 'contacted', to: 'qualified', at: new Date(started + 2000) },
    { from: 'qualified', to: 'lost', at: new Date(started + 4000) },
    { from: 'lost', to: 'new', at: new Date(started + 5000) },
    { from: 'new', to: 'qualified', at: new Date(started + 6000) },
  ])
  expect(await store.events.countDocuments()).toBe(2)
  const latest = await agent.get(path + '/delivery').expect(200)
  expect(latest.body.delivery.createdAt).toBe(clock().toISOString())
})

it('records only real transitions, retries after a restart and reuses the event ID', async () => {
  await post().expect(200)
  const lead = (await store.leads.findOne())!
  const agent = await login()
  const path = '/api/admin/leads/' + lead._id
  for (let i = 0; i < 2; i++) await agent.patch(path).send({ status: 'qualified' }).expect(200)
  expect((await store.leads.findOne())!.history).toEqual([{ from: 'new', to: 'qualified', at: clock() }])
  expect(await store.events.countDocuments()).toBe(1)
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValue(new Response())
  const url = 'https://example.test/'
  await deliver(store, url, clock(), send)
  expect(await deliver(store, url, clock(), send)).toBe(false)
  now += 60000
  const reopened = new Store(client.db(store.leads.dbName))
  await deliver(reopened, url, clock(), send)
  expect(send).toHaveBeenCalledTimes(2)
  const event = (await store.events.findOne())!
  for (const [target, options] of send.mock.calls) {
    expect(target).toBe(url)
    expect(options).toMatchObject({
      method: 'POST',
      headers: { 'Idempotency-Key': event._id },
      body: JSON.stringify(event.payload),
    })
  }
  expect((await agent.get(path + '/delivery')).body.delivery).toMatchObject({ state: 'sent', attempts: 2 })
})
it('stops after three retries and keeps the qualification', async () => {
  await post().expect(200)
  const lead = (await store.leads.findOne())!
  await store.change(lead._id, 'qualified', clock())
  for (const delay of [0, 60, 300, 1800]) {
    now += delay * 1000
    await deliver(store, 'https://example.test/', clock(), async () => {
      throw Error()
    })
  }
  expect(await store.events.findOne()).toMatchObject({ state: 'failed', attempts: 4 })
  expect((await store.leads.findOne())!.status).toBe('qualified')
})
it('shows the three latest failed deliveries without exposing lead data', async () => {
  const failedIds: string[] = []
  for (let i = 0; i < 4; i++) {
    const phone = String(9800000000 + i)
    await store.submit({ ...contact, email: 'fail' + i + '@example.org', phone }, clock())
    const lead = (await store.leads.findOne({ phone }))!
    await store.change(lead._id, 'qualified', clock())
    for (const delay of [0, 60, 300, 1800]) {
      now += delay * 1000
      await deliver(store, 'https://example.test/', clock(), async () => new Response(null, { status: 503 }))
    }
    const event = (await store.events.findOne({ leadId: lead._id }))!
    failedIds.unshift(event._id)
  }
  const agent = await login()
  const { body, text } = await agent.get('/api/admin/operations').expect(200)
  expect(body.deliveries.failed).toBe(4)
  expect(body.recentFailures.map((row: { _id: string }) => row._id)).toEqual(failedIds.slice(0, 3))
  for (const row of body.recentFailures) {
    expect(Object.keys(row).sort()).toEqual(['_id', 'attemptsLog'])
    expect(row.attemptsLog).toHaveLength(4)
    expect(row.attemptsLog[3].outcome).toBe('HTTP 503')
  }
  expect(body.recentFailures[0].attemptsLog[3].at).toBe(clock().toISOString())
  for (const field of [contact.name, contact.message, contact.company, '@example.org', '9800000000'])
    expect(text).not.toContain(field)
})

it('copies only the dated report totals, including zero groups and the current status', async () => {
  await post().expect(200)
  await store.change((await store.leads.findOne())!._id, 'contacted', clock())
  now += day
  const report = await store.summary(clock())
  const text = summaryText(report)
  expect(text).toContain('19 December 2026 IST')
  expect(text).toContain('1 enquiry')
  expect(text).toContain('Contacted · 1')
  expect(text).toContain('New · 0')
  expect(text).toContain(contact.budget + ' · 1')
  for (const value of Object.values(contact)) {
    if (value !== contact.budget) expect(text).not.toContain(value)
  }
  expect(summaryText(await store.summary(clock(), 'today'))).toContain('0 enquiries')
})

it('accepts only the secret header and never records denied daily runs', async () => {
  const path = '/api/cron/daily'
  await request(app).get(path).set('X-Cron-Secret', 'incorrect').expect(401)
  await request(app).get(path).query({ secret: cronSecret }).expect(401)
  expect(await store.reports.countDocuments()).toBe(0)
})

it('reports yesterday in IST by current status and budget with zero buckets', async () => {
  const report = () => request(app).get('/api/cron/daily').set('X-Cron-Secret', cronSecret)
  await request(app).get('/api/cron/daily').expect(401)
  expect((await report()).body.total).toBe(0)
  await post().expect(200)
  await store.change((await store.leads.findOne())!._id, 'lost', clock())
  now += day
  await post().expect(200)
  const { body } = await report()
  expect(body).toMatchObject({
    date: '2026-12-19',
    total: 1,
    byStatus: { new: 0, contacted: 0, qualified: 0, lost: 1 },
  })
  expect(body.byBudget[contact.budget]).toBe(1)
})
it('combines filters and exports all matches beyond the visible page as safe CSV', async () => {
  for (let i = 0; i < 14; i++) {
    now += 1
    await store.submit(
      {
        ...contact,
        email: 'p' + i + '@example.org',
        phone: String(9000000000 + i),
        company: '=danger,"hey"',
        budget: i ? contact.budget : budgets[0],
      },
      clock(),
    )
  }
  const agent = await login()
  const params = { q: 'anita', budget: contact.budget }
  const { body } = await agent.get('/api/admin/leads').query(params).expect(200)
  expect(body.total).toBe(13)
  expect(body.leads).toHaveLength(12)
  expect(body.leads[0].email).toBe('p13@example.org')
  const { text } = await agent.get('/api/admin/leads.csv').query(params).expect(200)
  expect(text).toContain('\'=danger,""hey""')
  expect(text).toContain('p1@example.org')
  expect(text).not.toContain('p0@example.org')
})

it('lets only signed-in staff see the report and queue counts without lead data or secrets', async () => {
  await request(app).get('/api/admin/overview').expect(401)
  await post().expect(200)
  const first = (await store.leads.findOne())!
  await store.change(first._id, 'qualified', clock())
  now += day
  const agent = await login()
  const response = await agent.get('/api/admin/overview').expect(200)
  expect(response.body).toMatchObject({
    report: { total: 1, byStatus: { qualified: 1 } },
    webhook: { enabled: true, pending: 1, failed: 0 },
  })
  for (const secret of [adminPassword, cronSecret, contact.name, contact.email])
    expect(response.text).not.toContain(secret)
  await agent.get('/api/cron/daily').expect(401)
})

it('retains messages and budgets from repeat enquiries without exposing them or notes externally', async () => {
  await post().expect(200)
  const lead = (await store.leads.findOne())!
  const path = '/api/admin/leads/' + lead._id
  const agent = await login()
  now += hour
  const text = 'Call first thing Monday'
  await agent
    .post(path + '/notes')
    .send({ text: '  ' + text + ' ' })
    .expect(201)
  const at = clock().toISOString()
  now += hour
  await post({ message: 'Updated request', budget: budgets[4] }).expect(200)
  await agent.patch(path).send({ status: 'qualified' }).expect(200)
  const { body } = await agent.get(path + '/activity').expect(200)
  expect(body).toEqual([
    {
      kind: 'revision',
      at: clock().toISOString(),
      previousBudget: contact.budget,
      previousMessage: contact.message,
    },
    { kind: 'note', text, at },
  ])
  const csv = await agent.get('/api/admin/leads.csv').expect(200)
  const event = (await store.events.findOne())!
  for (const output of [csv.text, JSON.stringify(event.payload)]) {
    expect(output).toContain('Updated request')
    expect(output).not.toContain(contact.message)
    expect(output).not.toContain(text)
  }
  expect(await store.leads.countDocuments()).toBe(1)
})
it('requires a session for activity and validates private notes without changing the duplicate window', async () => {
  await post().expect(200)
  const path = '/api/admin/leads/' + (await store.leads.findOne())!._id
  await request(app)
    .get(path + '/activity')
    .expect(401)
  await request(app)
    .post(path + '/notes')
    .send({ text: 'private' })
    .expect(401)
  const agent = await login()
  for (const text of ['  ', 'x'.repeat(1001), {}])
    await agent
      .post(path + '/notes')
      .send({ text })
      .expect(400)
  await agent.post('/api/admin/leads/missing/notes').send({ text: 'test' }).expect(404)
  now += hour
  await agent
    .post(path + '/notes')
    .send({ text: 'private' })
    .expect(201)
  now += day - hour
  await post().expect(200)
  expect(await store.leads.countDocuments()).toBe(2)
  expect((await agent.get(path + '/activity')).status).toBe(401)
})
it('opens an IST report as a filtered inbox and CSV, including both midnight boundaries', async () => {
  now -= 1
  await post({ name: 'Yesterday' }).expect(200)
  now += 1
  await post({ name: 'Today', phone: '9999999999', email: 'today@example.org' }).expect(200)
  const agent = await login()
  const today = await agent.get('/api/admin/overview?period=today').expect(200)
  expect(today.body.report).toMatchObject({ total: 1, date: '2026-12-19' })
  const yesterday = await agent.get('/api/admin/overview').expect(200)
  expect(yesterday.body.report).toMatchObject({ total: 1, date: '2026-12-18' })
  const filters = { date: yesterday.body.report.date, status: 'new', budget: contact.budget }
  const list = await agent.get('/api/admin/leads').query(filters).expect(200)
  expect(list.body).toMatchObject({ total: 1, counts: { new: 1 }, leads: [{ name: 'Yesterday' }] })
  const csv = await agent.get('/api/admin/leads.csv').query(filters).expect(200)
  expect(csv.text).toContain('Yesterday')
  expect(csv.text).not.toContain('Today')
  await agent.get('/api/admin/leads?date=2026-02-31').expect(400)
  await agent.get('/api/admin/overview?period=tomorrow').expect(400)
  await request(app)
    .get('/api/cron/daily?period=today')
    .set('X-Cron-Secret', cronSecret)
    .expect(200, yesterday.body.report)
})

it('serializes concurrent matches across separate API instances and records every accepted revision', async () => {
  const other = instance()
  const responses = await Promise.all(
    Array.from({ length: 4 }, (_, i) =>
      request(i % 2 ? other : app)
        .post('/api/enquiries')
        .send(contact),
    ),
  )
  expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200])
  expect(await store.leads.countDocuments()).toBe(1)
  expect(await store.activity.countDocuments({ kind: 'revision' })).toBe(3)
  await post().expect(200)
  await request(other).post('/api/enquiries').send(contact).expect(429)
})

it('preserves one outbox event across concurrent qualifications and an abandoned delivery lease', async () => {
  await post().expect(200)
  const { _id } = (await store.leads.findOne())!
  const second = new Store(client.db(store.leads.dbName))
  await Promise.all([store.change(_id, 'qualified', clock()), second.change(_id, 'qualified', clock())])
  expect(await store.events.countDocuments()).toBe(1)
  const event = (await store.events.findOne())!
  // Simulate the receiver accepting a POST just before the first worker dies.
  await store.events.updateOne({ _id: event._id }, { $set: { nextAttempt: new Date(now + 30000) } })
  const accepted = new Set([event._id])
  const send = vi.fn<typeof fetch>(async (_url, init) => {
    accepted.add(new Headers(init?.headers).get('Idempotency-Key')!)
    return new Response(null, { status: 204 })
  })
  const sendNext = (db: Store) => deliver(db, 'https://example.test/', clock(), send)
  expect(await sendNext(second)).toBe(false)
  now += 30000
  await Promise.all([sendNext(store), sendNext(second)])
  expect(send).toHaveBeenCalledTimes(1)
  expect(accepted.size).toBe(1)
  expect(await store.events.findOne()).toMatchObject({ _id: event._id, state: 'sent', attempts: 1 })
})

it('uses the same phone, text and status criteria for the page, counts and CSV', async () => {
  await post().expect(200)
  await post({ name: 'Anita Singh', email: 'a.singh@example.test', phone: '9890909090' }).expect(200)
  const agent = await login()
  const first = (await store.leads.findOne({ email: contact.email }))!
  await store.change(first._id, 'qualified', clock())
  for (const q of [contact.phone, '+91 ' + contact.phone, '12345', 'ANITA', 'a@exam']) {
    const params = { q, status: 'qualified' }
    const { body } = await agent.get('/api/admin/leads').query(params).expect(200)
    expect(body).toMatchObject({
      total: 1,
      counts: { qualified: 1, new: q === 'ANITA' ? 1 : 0 },
      leads: [{ _id: first._id }],
    })
    const csv = await agent.get('/api/admin/leads.csv').query(params).expect(200)
    expect(csv.text).toContain(contact.phone)
    expect(csv.text).not.toContain('9890909090')
  }
  const none = await agent.get('/api/admin/leads').query({ q: '[.*]' }).expect(200)
  expect(none.body).toMatchObject({ total: 0, leads: [] })
})

it('shows live operations to staff and distinguishes a requested report from a dashboard view', async () => {
  await request(app).get('/api/admin/operations').expect(401)
  const agent = await login()
  await agent.get('/api/admin/overview').expect(200)
  const check = () => agent.get('/api/admin/operations').expect(200)
  const initial = await check()
  expect(initial.body).toMatchObject({
    database: 'connected',
    lastReport: null,
    worker: 'stopped',
    deliveries: { sent: 0, failed: 0, pending: 0, retrying: 0, nextRetry: null },
  })
  await post().expect(200)
  const lead = (await store.leads.findOne())!
  await store.change(lead._id, 'qualified', clock())
  await deliver(store, 'https://example.test', clock(), async () => new Response(null, { status: 503 }))
  const pending = await check()
  expect(pending.body.deliveries).toMatchObject({
    pending: 1,
    retrying: 1,
    nextRetry: new Date(now + 60000).toISOString(),
  })
  for (const value of [
    lead._id,
    contact.name,
    contact.email,
    contact.message,
    adminPassword,
    cronSecret,
    sessionSecret,
  ])
    expect(pending.text).not.toContain(value)
  now += 60000
  await deliver(store, 'https://example.test', clock(), async () => new Response())
  await request(app).get('/api/cron/daily').set('X-Cron-Secret', cronSecret).expect(200)
  expect((await check()).body).toMatchObject({
    lastReport: { date: '2026-12-18', at: clock().toISOString() },
    deliveries: { sent: 1, failed: 0, pending: 0, retrying: 0, nextRetry: null },
  })
})

it('logs slow or rejected requests without query text or cookies', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  try {
    const agent = await login()
    const res = await agent.get('/api/admin/leads').query({ q: contact.email, page: 'no' }).expect(400)
    const line = log.mock.calls.find(([line]) => String(line).includes(res.headers['x-request-id']!))?.[0]
    expect(JSON.parse(line)).toMatchObject({ event: 'http.request', status: 400, method: 'GET' })
    expect(line).not.toContain(contact.email)
    expect(line).not.toContain('ld_session')
  } finally {
    log.mockRestore()
  }
})

it('delivers a real JSON POST to the configured receiver after a failed attempt', async () => {
  const receiverSecret = randomUUID()
  const server = instance({ receiverSecret }).listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing HTTP port')
    const url = 'http://127.0.0.1:' + address.port + '/api/webhooks/qualified'
    await post().expect(200)
    const lead = (await store.leads.findOne())!
    const agent = await login()
    const path = '/api/admin/leads/' + lead._id
    await agent.patch(path).send({ status: 'qualified' }).expect(200)
    await deliver(store, url, clock(), fetch, 'incorrect')
    expect(await store.events.findOne()).toMatchObject({ state: 'pending', outcome: 'HTTP 401' })
    now += 60000
    await deliver(store, url, clock(), fetch, receiverSecret)
    const event = (await store.events.findOne())!
    expect(event.receivedAt).toEqual(clock())
    const { body } = await agent.get(path + '/delivery').expect(200)
    expect(body.delivery).toMatchObject({
      _id: event._id,
      state: 'sent',
      attempts: 2,
      attemptsLog: [{ outcome: 'HTTP 401' }, { outcome: 'HTTP 204' }],
    })
    expect(body.delivery).not.toHaveProperty('payload')
  } finally {
    await server[Symbol.asyncDispose]()
  }
})

it('authenticates qualification receipts and keeps the first timestamp on retry', async () => {
  const receiverSecret = randomUUID()
  const server = instance({ receiverSecret })
  await post().expect(200)
  const lead = (await store.leads.findOne())!
  await store.change(lead._id, 'qualified', clock())
  const event = (await store.events.findOne())!
  const path = '/api/webhooks/qualified'
  const send = (id: string) =>
    request(server)
      .post(path)
      .set('Authorization', 'Bearer ' + receiverSecret)
      .set('Idempotency-Key', id)
      .send(event.payload)
  await request(app).post(path).send(event.payload).expect(404)
  await request(server).post(path).send(event.payload).expect(401)
  await send(randomUUID()).expect(400)
  const received = clock()
  await send(event._id).expect(204)
  now += 60000
  await send(event._id).expect(204)
  expect((await store.events.findOne())!.receivedAt).toEqual(received)
})

it('keeps the assignment inbox separate from platform records and has no public signup', async () => {
  await client
    .db(store.leads.dbName)
    .collection('leads')
    .insertOne({ ...contact, workspaceId: 'primary' })
  await request(app).post('/api/signup').send({}).expect(404)
  await request(app).post('/api/enquiries/primary').send(contact).expect(404)
  const agent = await login()
  const list = await agent.get('/api/admin/leads').expect(200)
  expect(list.body.total).toBe(0)
  await post().expect(200)
  expect(await store.leads.countDocuments()).toBe(1)
})

it('accepts same-origin enquiries and rejects cross-site or non-JSON posts', async () => {
  await post().set('Host', 'lekha.test').set('Origin', 'http://lekha.test').expect(200)
  await post().set('Origin', 'https://other.test').expect(403)
  await post().set('Sec-Fetch-Site', 'cross-site').expect(403)
  await request(app).post('/api/enquiries').type('form').send(contact).expect(403)
  expect(await store.leads.countDocuments()).toBe(1)
})

it('accepts the Lekha site only on the public JSON endpoint, including validation and rate errors', async () => {
  const headers = { Origin: lekhaOrigin, 'Sec-Fetch-Site': 'cross-site' }
  const api = request(instance({ secure: true }))
  const preflight = await api
    .options('/api/enquiries')
    .set(headers)
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'content-type')
    .expect(204)
    .expect('Access-Control-Allow-Origin', lekhaOrigin)
    .expect('Access-Control-Allow-Methods', 'POST')
    .expect('Access-Control-Allow-Headers', 'Content-Type')
  expect(preflight.headers['access-control-allow-credentials']).toBeUndefined()
  const send = () => api.post('/api/enquiries').set(headers)
  await send().type('form').send(contact).expect(403)
  await send().send({}).expect(400).expect('Access-Control-Allow-Origin', lekhaOrigin)
  for (let i = 0; i < 4; i++) {
    await send().send(contact).expect(200).expect('Access-Control-Allow-Origin', lekhaOrigin)
  }
  await send().send(contact).expect(429).expect('Access-Control-Allow-Origin', lekhaOrigin)
  expect(await store.leads.countDocuments()).toBe(1)
})

it('keeps the login and inbox private and refuses other Pages origins', async () => {
  const api = request(instance({ secure: true }))
  await api
    .post('/api/login')
    .set('Origin', lekhaOrigin)
    .send({ email: adminEmail, password: adminPassword })
    .expect(403)
  await api
    .options('/api/admin/leads')
    .set('Origin', lekhaOrigin)
    .set('Access-Control-Request-Method', 'POST')
    .expect(403)
  const inbox = await api.get('/api/admin/leads').set('Origin', lekhaOrigin).expect(401)
  expect(inbox.headers['access-control-allow-origin']).toBeUndefined()
  for (const origin of ['https://unrelated.pages.dev', lekhaOrigin + '.example.org', 'null']) {
    const res = await api.post('/api/enquiries').set('Origin', origin).send(contact).expect(403)
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
  }
  expect(await store.leads.countDocuments()).toBe(0)
})
