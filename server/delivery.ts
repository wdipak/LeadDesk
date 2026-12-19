import type { Store } from './store.js'

const retryDelays = [60, 300, 1800]

export async function deliver(store: Store, url: string, now: Date, send = fetch) {
  // A crashed worker leaves a 30-second lease. The next worker reuses the same event ID.
  const lease = new Date(+now + 30000)
  const event = await store.events.findOneAndUpdate(
    { state: 'pending', nextAttempt: { $lte: now } },
    { $set: { nextAttempt: lease } },
    { sort: { nextAttempt: 1 } },
  )
  if (!event) return false
  let success = false
  let outcome = 'Connection failed'
  try {
    const response = await send(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': event._id },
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
  const delay = retryDelays[event.attempts]
  const state = success ? 'sent' : delay ? 'pending' : 'failed'
  await store.events.updateOne(
    { _id: event._id, nextAttempt: lease, state: 'pending' },
    {
      $inc: { attempts: 1 },
      $push: { attemptsLog: { at: now, outcome } },
      $set: { state, outcome, lastAttempt: now, nextAttempt: new Date(+now + (delay ?? 0) * 1000) },
    },
  )
  if (!success) console.warn('Webhook delivery', event._id, state, outcome)
  return true
}

export function startWorker(store: Store, url: string) {
  let stopped = false
  let timer: NodeJS.Timeout
  async function tick() {
    try {
      while (!stopped && (await deliver(store, url, new Date()))) {
        /* drain due events */
      }
    } catch {
      console.error('Could not process webhook queue')
    }
    if (!stopped) timer = setTimeout(tick, 3000)
  }
  void tick()
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
