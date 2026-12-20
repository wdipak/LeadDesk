import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../server/app.js'
import { readConfig } from '../server/config.js'
import { readinessSchema } from '../shared/health.js'

describe('service checks', () => {
  it('keeps liveness independent of the database', async () => {
    const app = createApp({ databaseStatus: () => 'disconnected' })
    await request(app).get('/api/health').expect(200, { ok: true })
  })

  it.each(['connected', 'unconfigured', 'disconnected'] as const)(
    'reports readiness when the database is %s',
    async (database) => {
      const app = createApp({ databaseStatus: () => database })
      const response = await request(app)
        .get('/api/ready')
        .expect('Cache-Control', 'no-store')
        .expect(database === 'connected' ? 200 : 503)
      expect(readinessSchema.parse(response.body)).toEqual({ database })
    },
  )

  it('keeps unknown API paths out of the React fallback', async () => {
    const app = createApp({ databaseStatus: () => 'connected', clientDir: process.cwd() })
    await request(app).get('/api/missing').accept('html').expect(404, { error: 'Route not found' })
  })

  it('requires a database in production', () => {
    expect(() => readConfig({ NODE_ENV: 'production' })).toThrow('MONGODB_URI')
  })
})

describe('startup configuration', () => {
  const complete = {
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://localhost/leaddesk',
    ADMIN_EMAIL: 'admin@example.test',
    SESSION_SECRET: 'a'.repeat(43),
    ADMIN_PASSWORD: 'test-admin',
    CRON_SECRET: 'test-cron',
    WEBHOOK_URL: 'https://example.test/qualified',
  }
  it('uses the configured public site origin without its trailing slash', () => {
    const settings = readConfig({ ...complete, LEKHA_ORIGIN: 'https://shop.example.test/' })
    expect(settings.lekhaOrigin).toBe('https://shop.example.test')
  })
  it.each([
    '',
    'http://shop.example.test',
    'https://*.example.test',
    'https://shop.example.test/form',
    'https://user@shop.example.test',
    'https://shop.example.test?query',
  ])('rejects invalid public site origin %j', (value) => {
    expect(() => readConfig({ ...complete, LEKHA_ORIGIN: value })).toThrow('LEKHA_ORIGIN')
  })
  it.each(['ADMIN_EMAIL', 'SESSION_SECRET', 'ADMIN_PASSWORD', 'CRON_SECRET', 'WEBHOOK_URL'])(
    'reports missing %s',
    (key) => {
      expect(() => readConfig({ ...complete, [key]: ' ' })).toThrow(key)
    },
  )
  it('keeps administrator access separate from report credentials', () => {
    expect(() => readConfig({ ...complete, CRON_SECRET: complete.ADMIN_PASSWORD })).toThrow('different')
  })
  it('accepts a local receiver in development only', () => {
    const local = { ...complete, WEBHOOK_URL: 'http://127.0.0.1:9000/test' }
    expect(() => readConfig(local)).toThrow('HTTPS')
    expect(readConfig({ ...local, NODE_ENV: 'development' }).webhookUrl).toBe(local.WEBHOOK_URL)
    expect(readConfig(complete).secure).toBe(true)
  })
})

it('only sends receiver credentials to the built-in Render destination', () => {
  const env = {
    RENDER: 'true',
    RENDER_EXTERNAL_URL: 'https://sample.onrender.com',
    WEBHOOK_URL: '/api/webhooks/qualified',
    MONGODB_URI: 'mongodb://localhost/leaddesk',
    SESSION_SECRET: 's'.repeat(40),
    ADMIN_EMAIL: 'admin@example.test',
    ADMIN_PASSWORD: 'test-password',
    CRON_SECRET: 'test-cron',
  }
  expect(() => readConfig(env)).toThrow('WEBHOOK_SECRET')
  const settings = { ...env, WEBHOOK_SECRET: 'r'.repeat(40) }
  expect(readConfig(settings)).toMatchObject({
    receiverSecret: settings.WEBHOOK_SECRET,
    webhookUrl: 'https://sample.onrender.com/api/webhooks/qualified',
  })
  expect(
    readConfig({ ...settings, WEBHOOK_URL: 'https://example.test/other' }).receiverSecret,
  ).toBeUndefined()
})
