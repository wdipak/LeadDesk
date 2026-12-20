import { AttemptHistory } from './AttemptHistory'
import { Panel } from './Panel'
import { useEffect, useState, type FormEvent } from 'react'
import { ChevronDown, Mail, Phone, NotebookPen } from 'lucide-react'
import { statuses, type Activity, type Delivery, type Lead, type Status } from '../../shared/leads'
import { api, get } from './api'
import { date, title } from './format'

type DeliveryResult = { delivery: Delivery | null; enabled: boolean }
type Fail = (error: unknown) => string

function deliveryStatus(event: Delivery, enabled: boolean) {
  if (event.state === 'sent') return 'Delivered'
  if (event.state === 'failed') return 'Failed after all attempts'
  if (!enabled) return 'Queued · no webhook address yet'
  if (event.attempts > 0) return 'Retry scheduled'
  return 'Queued'
}

type StatusChange = Lead['history'][number] & { kind: 'status' }

function activityTitle(item: Activity | StatusChange) {
  if (item.kind === 'note') return 'Private note'
  if (item.kind === 'revision') return 'Enquiry updated'
  return title(item.from) + ' → ' + title(item.to)
}

export function Details({
  lead,
  close,
  update,
  fail,
}: {
  lead: Lead
  close: () => void
  update: (next: Lead) => void
  fail: Fail
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [delivery, setDelivery] = useState<DeliveryResult>()
  useEffect(() => {
    setDelivery(undefined)
    const controller = new AbortController()
    let timer: number
    async function load() {
      try {
        const result = await get<DeliveryResult>('/admin/leads/' + lead._id + '/delivery', controller.signal)
        if (controller.signal.aborted) return
        setDelivery(result)
        if (result.enabled && result.delivery?.state === 'pending') timer = window.setTimeout(load, 5000)
      } catch (e) {
        if (!controller.signal.aborted) setError(fail(e))
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [lead, fail])
  async function change(status: Status) {
    setBusy(true)
    setError('')
    try {
      update(await api<Lead>('/admin/leads/' + lead._id, 'PATCH', { status }))
    } catch (e) {
      setError(fail(e))
    } finally {
      setBusy(false)
    }
  }
  const event = delivery?.delivery
  return (
    <Panel className="details" title="Lead details" close={close} busy={busy}>
      <h2>{lead.name}</h2>
      <p>{lead.company}</p>
      <a href={'mailto:' + lead.email}>
        <Mail />
        {lead.email}
      </a>
      <a href={'tel:+91' + lead.phone}>
        <Phone />
        +91 {lead.phone}
      </a>
      <div className="row status-row">
        <b>Status</b>
        <span className="select">
          <select
            aria-label="Lead status"
            value={lead.status}
            disabled={busy}
            onChange={(e) => change(e.target.value as Status)}
          >
            {statuses.map((s) => (
              <option value={s} key={s}>
                {title(s)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </span>
      </div>
      {error && <small role="alert">{error}</small>}
      <h3>Setup budget</h3>
      <p>{lead.budget}</p>
      <h3>Message</h3>
      <p className="message">{lead.message}</p>
      {event && (
        <div className="delivery" role="status">
          <b>Qualification webhook</b>
          <p>
            {deliveryStatus(event, delivery.enabled)}
            {event.outcome && ' · ' + event.outcome}
          </p>
          {event.attemptsLog.length > 1 ? (
            <AttemptHistory delivery={event} />
          ) : (
            event.lastAttempt && (
              <p>
                Attempt {event.attempts} · {date(event.lastAttempt, true)}
              </p>
            )
          )}
          {event.state === 'pending' && delivery.enabled && event.attempts > 0 && (
            <p>Next try · {date(event.nextAttempt, true)}</p>
          )}
        </div>
      )}
      <Timeline lead={lead} fail={fail} busy={busy} setBusy={setBusy} />
    </Panel>
  )
}

function Timeline({
  lead,
  fail,
  busy,
  setBusy,
}: {
  lead: Lead
  fail: Fail
  busy: boolean
  setBusy: (value: boolean) => void
}) {
  const path = '/admin/leads/' + lead._id
  const [entries, setEntries] = useState<Activity[]>()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    get<Activity[]>(path + '/activity', controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setEntries(items)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(fail(e))
      })
    return () => controller.abort()
  }, [path, fail, retry])
  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    setError('')
    try {
      const result = await api<Activity>(path + '/notes', 'POST', { text })
      setEntries((items) => [result, ...(items ?? [])])
      setText('')
      setEditing(false)
    } catch (e) {
      setError(fail(e))
    } finally {
      setBusy(false)
    }
  }
  // Status changes and notes come from different lists. Show the newest activity first.
  const changes: StatusChange[] = lead.history.map((change) => ({ ...change, kind: 'status' }))
  const items = [...(entries ?? []), ...changes.reverse()]
  items.sort((a, b) => b.at.localeCompare(a.at))
  return (
    <section className="activity" aria-label="Lead activity">
      <div className="row">
        <h3>Activity</h3>
        {!editing && entries && (
          <button className="add-note" onClick={() => setEditing(true)}>
            <NotebookPen />
            Add note
          </button>
        )}
      </div>
      {editing && (
        <form className="note" onSubmit={save}>
          <label>
            Private note
            <textarea
              autoFocus
              rows={3}
              maxLength={1000}
              value={text}
              disabled={busy}
              placeholder="What did you discuss? What happens next?"
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <div className="row">
            <button
              className="quiet"
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false)
                setError('')
                setText('')
              }}
            >
              Cancel
            </button>
            <button className="primary" disabled={busy || !text.trim()}>
              Save note
            </button>
          </div>
        </form>
      )}
      {error && (
        <small role="alert">
          {error}{' '}
          {!entries && (
            <button
              onClick={() => {
                setError('')
                setRetry((r) => r + 1)
              }}
            >
              Retry
            </button>
          )}
        </small>
      )}
      {!entries && !error && <p role="status">Loading activity…</p>}
      <ol aria-live="polite">
        {items.map((item, i) => (
          <li key={item.at + item.kind + i}>
            {activityTitle(item)}
            <time dateTime={item.at}>{date(item.at, true)}</time>
            {item.kind === 'note' && <p className="message">{item.text}</p>}
            {item.kind === 'revision' && (
              <details>
                <summary>Previous enquiry</summary>
                <p>{item.previousBudget}</p>
                <p className="message">{item.previousMessage}</p>
              </details>
            )}
          </li>
        ))}
        <li>
          New enquiry<time dateTime={lead.createdAt}>{date(lead.createdAt, true)}</time>
        </li>
      </ol>
    </section>
  )
}
