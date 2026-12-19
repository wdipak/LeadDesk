import { z } from 'zod'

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
  const webhookUrl = env.WEBHOOK_URL?.trim()
  if (!mongoUri || !/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    throw new Error('Set MONGODB_URI to a MongoDB replica set connection string.')
  }
  if (!adminEmail || !z.string().max(254).email().safeParse(adminEmail).success)
    throw new Error('Set ADMIN_EMAIL to the dashboard account email.')
  if (!sessionSecret || sessionSecret.trim().length < 32)
    throw new Error('Set SESSION_SECRET to a random secret of at least 32 characters.')
  if (!adminPassword?.trim() || adminPassword.length > 1024)
    throw new Error('Set ADMIN_PASSWORD before starting LeadDesk.')
  if (!cronSecret?.trim()) throw new Error('Set CRON_SECRET before starting LeadDesk.')
  if (new Set([adminPassword, cronSecret, sessionSecret]).size < 3)
    throw new Error('Use different values for ADMIN_PASSWORD, SESSION_SECRET and CRON_SECRET.')
  if (secure || webhookUrl) {
    const url = webhookUrl && URL.canParse(webhookUrl) ? new URL(webhookUrl) : null
    const localhost = url && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (!url || (url.protocol !== 'https:' && !(!secure && localhost && url.protocol === 'http:'))) {
      throw new Error('Set WEBHOOK_URL to an HTTPS destination. Development also accepts HTTP on localhost.')
    }
  }
  return {
    port: port.parse(env.PORT),
    dev,
    render,
    secure,
    mongoUri,
    adminEmail,
    sessionSecret,
    adminPassword,
    cronSecret,
    webhookUrl,
  }
}
