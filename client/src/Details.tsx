import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronDown, Mail, Phone, NotebookPen, X } from 'lucide-react'
import { statuses, type Activity, type Delivery, type Lead, type Status } from '../../shared/leads'
import { api } from './api'
import { date, title } from './format'

type Fail = (error: unknown) => string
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
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [delivery, setDelivery] = useState<{ delivery: Delivery | null; enabled: boolean }>()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector('button')?.focus()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    setDelivery(undefined)
    const controller = new AbortController()
    let timer: number
    async function load() {
      try {
        const result = await api<{ delivery: Delivery | null; enabled: boolean }>(
          '/admin/leads/' + lead._id + '/delivery',
          'GET',
          undefined,
          controller.signal,
        )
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
    <dialog
      ref={ref}
      aria-label="Lead details"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close()
      }}
    >
      <div className="details">
        <div className="row">
          <strong>Lead details</strong>
          <button className="square" disabled={busy} aria-label="Close details" onClick={close}>
            <X />
          </button>
        </div>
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
              {event.state === 'sent'
                ? 'Delivered'
                : event.state === 'failed'
                  ? 'Failed after all attempts'
                  : !delivery.enabled
                    ? 'Queued · destination not configured'
                    : event.attempts
                      ? 'Retry scheduled'
                      : 'Queued'}
              {event.outcome && ' · ' + event.outcome}
            </p>
            {event.attemptsLog.length > 1 ? (
              <details>
                <summary>View {event.attempts} attempts</summary>
                {event.attemptsLog.map((attempt, i) => (
                  <p key={i}>
                    {date(attempt.at, true)} · {attempt.outcome}
                  </p>
                ))}
              </details>
            ) : (
              event.lastAttempt && (
                <p>
                  Attempt {event.attempts} · {date(event.lastAttempt, true)}
                </p>
              )
            )}
            {event.state === 'pending' && delivery.enabled && event.attempts > 0 && (
              <p>Next attempt · {date(event.nextAttempt, true)}</p>
            )}
          </div>
        )}
        <Timeline lead={lead} fail={fail} busy={busy} setBusy={setBusy} />
      </div>
    </dialog>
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
    api<Activity[]>(path + '/activity', 'GET', undefined, controller.signal)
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
  const items = [
    ...(entries ?? []),
    ...lead.history
      .slice()
      .reverse()
      .map((h) => ({ ...h, kind: 'status' as const })),
  ].sort((a, b) => b.at.localeCompare(a.at))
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
              placeholder="What do you want to remember?"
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
            {item.kind === 'status'
              ? title(item.from) + ' → ' + title(item.to)
              : item.kind === 'note'
                ? 'Private note'
                : 'Enquiry updated'}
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
