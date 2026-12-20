import { randomUUID } from 'node:crypto'
import { MongoClient } from 'mongodb'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { createApp } from '../server/app.js'
import { Store } from '../server/store.js'
import { budgets } from '../shared/leads.js'

const minute = 60_000
const hour = 60 * minute
const contact = {
  name: 'Anita Das',
  company: 'Strata',
  email: 'anita@example.org',
  phone: '9812345678',
  message: 'Enquiry for a website',
  budget: budgets[1],
}

let replica: MongoMemoryReplSet
let client: MongoClient
let store: Store
let app: ReturnType<typeof createApp>
let now: number

function instance(database: Store) {
  return createApp({
    databaseStatus: () => 'connected',
    render: true, // Use the client IP forwarded by the hosting proxy.
    settings: {
      store: database,
      clock: () => new Date(now),
      adminEmail: 'admin@example.test',
      adminPassword: randomUUID(),
      sessionSecret: randomUUID(),
      cronSecret: randomUUID(),
      secure: true,
      webhookEnabled: false,
    },
  })
}

function post(changes = {}) {
  return request(app).post('/api/enquiries').send({ ...contact, ...changes })
}

beforeAll(async () => {
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  client = await MongoClient.connect(replica.getUri())
}, 180000)

afterAll(async () => {
  await client?.close()
  await replica?.stop()
})

beforeEach(async () => {
  now = Date.now()
  store = new Store(client.db(randomUUID()))
  await store.init()
  app = instance(store)
})

it('rejects invalid form fields on the server without saving a lead', async () => {
  const invalid = {
    name: ' ',
    email: 'no',
    phone: '1234567890',
    company: '',
    budget: 'invalid',
    message: '',
  }
  const { body } = await post(invalid).expect(400)
  expect(Object.keys(body.fields).sort()).toEqual(Object.keys(invalid).sort())
  await post({ phone: '9876' }).expect(400)
  expect(await store.leads.countDocuments()).toBe(0)
})

it.each([
  { match: 'email', changes: { email: '  ANITA@example.org ', phone: '8999999999' } },
  { match: 'phone', changes: { email: 'other@example.org' } },
])('updates the existing lead when only the $match matches within 24 hours', async ({ changes }) => {
  await post().expect(200)
  const original = await store.leads.findOne()
  now += 24 * hour - 1
  await post({ ...changes, message: 'Revised request' }).expect(200)
  expect(await store.leads.countDocuments()).toBe(1)
  expect(await store.leads.findOne()).toMatchObject({ _id: original!._id, message: 'Revised request' })
})

it('starts a new lead exactly 24 hours after the latest enquiry', async () => {
  await post().expect(200)
  now += 18 * hour
  await post().expect(200)
  now += 18 * hour
  await post().expect(200)
  expect(await store.leads.countDocuments()).toBe(1)
  now += 24 * hour
  await post().expect(200)
  expect(await store.leads.countDocuments()).toBe(2)
})

it('allows five submissions per IP in a rolling hour', async () => {
  const submit = (ip: string) => post().set('X-Forwarded-For', ip)
  for (let i = 0; i < 5; i++) {
    await submit('192.0.2.1').expect(200)
    now += minute
  }
  await submit('192.0.2.1').expect(429).expect('Retry-After', '3300')
  await submit('192.0.2.2').expect(200)
  now += 55 * minute
  await submit('192.0.2.1').expect(200)
  await submit('192.0.2.1').expect(429).expect('Retry-After', '60')
})

it('shares the limit and prevents duplicate leads across two busy servers', async () => {
  const other = instance(new Store(client.db(store.leads.dbName)))
  const responses = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      request(i % 2 ? other : app)
        .post('/api/enquiries')
        .send(contact),
    ),
  )
  expect(responses.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 200, 429])
  expect(await store.leads.countDocuments()).toBe(1)
  expect(await store.activity.countDocuments({ kind: 'revision' })).toBe(4)
})
