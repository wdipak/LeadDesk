import { routes, type Settings } from './routes.js'
import express from 'express'
import { join } from 'node:path'
import type { DatabaseStatus } from '../shared/health.js'

type AppOptions = {
  databaseStatus: () => DatabaseStatus
  clientDir?: string
  settings?: Settings
  render?: boolean
}

export function createApp({ databaseStatus, clientDir, settings, render }: AppOptions) {
  const app = express()
  if (render) app.set('trust proxy', 1)
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('Referrer-Policy', 'same-origin')
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
    )
    next()
  })
  app.disable('x-powered-by')

  app.get('/api/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ ok: true })
  })

  app.get('/api/ready', (_req, res) => {
    const database = databaseStatus()
    res
      .set('Cache-Control', 'no-store')
      .status(database === 'connected' ? 200 : 503)
      .json({ database })
  })

  if (settings) app.use('/api', routes(settings, databaseStatus))

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route not found' })
  })

  if (clientDir) {
    app.use(express.static(clientDir))
    app.get('/{*path}', (req, res, next) => {
      if (!req.accepts('html')) return next()
      res.sendFile(join(clientDir, 'index.html'))
    })
  }

  return app
}
