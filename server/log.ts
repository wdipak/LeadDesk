import { randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'

export function log(event: string, fields: Record<string, string | number | undefined> = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...fields }))
}

export const requestLog: RequestHandler = (req, res, next) => {
  const id = randomUUID()
  const start = performance.now()
  res.set('X-Request-Id', id)
  res.on('finish', () => {
    const ms = Math.round(performance.now() - start)
    if (res.statusCode < 400 && ms < 300) return
    // Log route templates only. Search queries and lead identifiers are private.
    log('http.request', {
      id,
      method: req.method,
      route: req.route?.path?.toString(),
      status: res.statusCode,
      ms,
    })
  })
  next()
}
