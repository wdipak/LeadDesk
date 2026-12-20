import { log } from './log.js'
import type { WorkerState } from '../shared/health.js'
import type { Store } from './store.js'

const retryDelaysInSeconds = [60, 5 * 60, 30 * 60]

function deliveryState(success: boolean, canRetry: boolean) {
  if (success) return 'sent'
  if (canRetry) return 'pending'
  return 'failed'
}

export async function deliver(store: Store, url: string, now: Date, send = fetch, receiverSecret?: string) {
  // A crashed worker leaves a 30-second lease. The next worker reuses the same event ID.
  const lease = new Date(now.getTime() + 30_000)
  const event = await store.events.findOneAndUpdate(
    { state: 'pending', nextAttempt: { $lte: now } },
    { $set: { nextAttempt: lease } },
    { sort: { nextAttempt: 1 } },
  )
  if (!event) return false
  let success = false
  let outcome = 'Connection failed'
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Idempotency-Key': event._id,
  }
  if (receiverSecret) headers.Authorization = 'Bearer ' + receiverSecret
  try {
    const response = await send(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(event.payload),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    success = response.ok
    outcome = 'HTTP ' + response.status
    await response.body?.cancel()
  } catch {
    /* Never log credentials, payloads or destination URLs. */
  }
  const delay = retryDelaysInSeconds[event.attempts]
  const state = deliveryState(success, delay !== undefined)
  const nextAttempt = new Date(now.getTime() + (delay ?? 0) * 1000)
  const saved = await store.events.updateOne(
    { _id: event._id, nextAttempt: lease, state: 'pending' },
    {
      $inc: { attempts: 1 },
      $push: { attemptsLog: { at: now, outcome } },
      $set: { state, outcome, lastAttempt: now, nextAttempt },
    },
  )
  log('webhook.attempt', {
    eventId: event._id,
    attempt: event.attempts + 1,
    state: saved.matchedCount ? state : 'lease-expired',
    outcome,
  })
  return true
}

export function startWorker(store: Store, url: string, receiverSecret?: string) {
  let stopped = false
  let timer: NodeJS.Timeout
  let lastPoll = 0
  let unhealthy = false
  const started = Date.now()
  async function tick() {
    try {
      while (!stopped) {
        const delivered = await deliver(store, url, new Date(), fetch, receiverSecret)
        lastPoll = Date.now()
        unhealthy = false
        if (!delivered) break
      }
    } catch {
      unhealthy = true
      log('webhook.poll_failed')
    }
    if (!stopped) timer = setTimeout(tick, 3000)
  }
  void tick()
  return {
    state(): WorkerState {
      if (stopped) return 'stopped'
      if (unhealthy || Date.now() - (lastPoll || started) > 15000) return 'delayed'
      return lastPoll ? 'running' : 'starting'
    },
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}
