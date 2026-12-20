import { z } from 'zod'
import { limits } from '../shared/limits.js'
import { readOrigin } from './origins.js'

const port = z.coerce.number().int().min(1).max(65535).default(3000)

export function readConfig(env: NodeJS.ProcessEnv) {
  const dev = env.NODE_ENV === 'development'
  const render = env.RENDER === 'true'
  const secure = !dev || render
  const mongoUri = env.MONGODB_URI?.trim()
  const adminEmail = env.ADMIN_EMAIL?.trim().toLowerCase()
  const sessionSecret = env.SESSION_SECRET
  const adminPassword = env.ADMIN_PASSWORD
  const cronSecret = env.CRON_SECRET
  let webhookUrl = env.WEBHOOK_URL?.trim()
  let receiverSecret: string | undefined
  if (render && webhookUrl === '/api/webhooks/qualified') {
    if (!env.RENDER_EXTERNAL_URL || !URL.canParse(env.RENDER_EXTERNAL_URL))
      throw new Error('The built-in receiver requires a Render service URL.')
    receiverSecret = env.WEBHOOK_SECRET
    if (
      !receiverSecret ||
      receiverSecret.trim().length < 32 ||
      [adminPassword, sessionSecret, cronSecret].includes(receiverSecret)
    )
      throw new Error('The built-in receiver requires a separate WEBHOOK_SECRET of at least 32 characters.')
    webhookUrl = new URL(webhookUrl, env.RENDER_EXTERNAL_URL).href
  }
  if (!mongoUri || !/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    throw new Error('Set MONGODB_URI to a MongoDB replica set connection string.')
  }
  if (!adminEmail || !z.string().max(limits.email).email().safeParse(adminEmail).success)
    throw new Error('Set ADMIN_EMAIL to the dashboard account email.')
  if (!sessionSecret || sessionSecret.trim().length < 32)
    throw new Error('Set SESSION_SECRET to a random secret of at least 32 characters.')
  if (!adminPassword?.trim() || adminPassword.length > limits.password)
    throw new Error('Set ADMIN_PASSWORD before starting LeadDesk.')
  if (!cronSecret?.trim()) throw new Error('Set CRON_SECRET before starting LeadDesk.')
  if (new Set([adminPassword, cronSecret, sessionSecret]).size < 3)
    throw new Error('Use different values for ADMIN_PASSWORD, SESSION_SECRET and CRON_SECRET.')
  // In development, events can wait in MongoDB until a receiver is set up.
  if (secure || webhookUrl) {
    const urlError = 'Set WEBHOOK_URL to an HTTPS destination. Development also accepts HTTP on localhost.'
    if (!webhookUrl || !URL.canParse(webhookUrl)) throw new Error(urlError)
    const url = new URL(webhookUrl)
    const localhost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    const localHttp = !secure && localhost && url.protocol === 'http:'
    if (url.protocol !== 'https:' && !localHttp) {
      throw new Error(urlError)
    }
  }
  return {
    port: port.parse(env.PORT),
    lekhaOrigin: readOrigin(env, 'LEKHA_ORIGIN'),
    dev,
    render,
    secure,
    mongoUri,
    adminEmail,
    sessionSecret,
    adminPassword,
    cronSecret,
    webhookUrl,
    receiverSecret,
  }
}
