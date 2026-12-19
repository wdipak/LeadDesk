import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Inbox,
  LoaderCircle,
  LockKeyhole,
  CircleAlert,
  CalendarDays,
  NotebookPen,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import {
  budgets,
  statuses,
  type Activity,
  type Delivery,
  type Lead,
  type Page,
  type Status,
} from '../../shared/leads'
import { api, ApiError, problem } from './api'
import { SummaryButton, reportDate } from './SummaryButton'
import { OperationsButton } from './OperationsButton'
import './admin.css'

const date = (iso: string, long = false) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: long ? 'numeric' : undefined,
    hour: 'numeric',
    minute: '2-digit',
    second: long ? '2-digit' : undefined,
    timeZone: 'Asia/Kolkata',
  }) + (long ? ' IST' : '')
const title = (s: Status) => s[0]!.toUpperCase() + s.slice(1)

export function Admin() {
  const [state, setState] = useState<'checking' | 'in' | 'out' | 'offline'>('checking')
  useEffect(() => {
    const abort = new AbortController()
    api('/admin/session', 'GET', undefined, abort.signal)
      .then(() => setState('in'))
      .catch((e) => {
        if (!abort.signal.aborted) setState(e.status === 401 ? 'out' : 'offline')
      })
    return () => abort.abort()
  }, [])
  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) setState('out')
    return problem(e)
  }, [])
  if (state === 'in')
    return (
      <main>
        <Dashboard fail={fail} logout={() => setState('out')} />
      </main>
    )
  return (
    <main className="wrap login">
      {state === 'out' ? (
        <Login onSuccess={() => setState('in')} />
      ) : state === 'offline' ? (
        <div role="alert">
          Couldn’t connect. <button onClick={() => location.reload()}>Try again</button>
        </div>
      ) : (
        <LoaderCircle className="spin" aria-label="Checking session" />
      )}
    </main>
  )
}
function Login({ onSuccess }: { onSuccess: () => void }) {
  const [show, setShow] = useState(false)
  const [caps, setCaps] = useState(false)
  const [lockedUntil, setLockedUntil] = useState(0)
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!lockedUntil) return
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) setLockedUntil(0)
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [lockedUntil])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || lockedUntil) return
    setBusy(true)
    setError('')
    const fields = new FormData(e.currentTarget)
    try {
      await api('/login', 'POST', { email: fields.get('email'), password: fields.get('password') })
      onSuccess()
    } catch (err) {
      if (err instanceof ApiError && err.status === 429 && err.retryAfter > 0) {
        setLockedUntil(Date.now() + err.retryAfter * 1000)
      } else setError(problem(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="login-card" onSubmit={submit} onInput={() => setError('')}>
      <div className="login-mark" aria-hidden="true" />
      <h1>
        Welcome back<span>.</span>
      </h1>
      <p>Sign in to your LeadDesk inbox.</p>
      <label htmlFor="email">Email address</label>
      <div className="credential">
        <Mail />
        <input
          id="email"
          name="email"
          type="email"
          maxLength={254}
          required
          autoComplete="username"
          autoCapitalize="none"
          placeholder="you@company.com"
        />
      </div>
      <label htmlFor="password">Password</label>
      <div className="credential password">
        <LockKeyhole />
        <input
          id="password"
          type={show ? 'text' : 'password'}
          name="password"
          maxLength={1024}
          required
          autoComplete="current-password"
          placeholder="Enter your password"
          onKeyDown={(e) => setCaps(e.getModifierState('CapsLock'))}
          onKeyUp={(e) => setCaps(e.getModifierState('CapsLock'))}
          onBlur={() => setCaps(false)}
        />
        <button
          type="button"
          aria-label={show ? 'Hide password' : 'Show password'}
          onClick={() => setShow(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {caps && <small role="status">Caps Lock is on</small>}
      {error && (
        <small role="alert">
          <CircleAlert />
          {error}
        </small>
      )}
      {lockedUntil > 0 && (
        <small role="alert">
          <CircleAlert />
          Too many sign-in attempts. Please wait.
        </small>
      )}
      <button className="primary" disabled={busy || !!lockedUntil}>
        {lockedUntil ? (
          <span role="timer">
            Try again in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </span>
        ) : busy ? (
          <>
            Signing in <LoaderCircle className="spin" />
          </>
        ) : (
          <>
            Sign in <ArrowRight />
          </>
        )}
      </button>
    </form>
  )
}

type Fail = (error: unknown) => string
function Dashboard({ fail, logout }: { fail: Fail; logout: () => void }) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [day, setDay] = useState('')
  const [budget, setBudget] = useState('')
  const [status, setStatus] = useState<Status | ''>('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Page>()
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, select] = useState<Lead>()
  const [exporting, setExporting] = useState(false)
  const params = new URLSearchParams()
  if (day) params.set('date', day)
  if (q) params.set('q', q)
  if (budget) params.set('budget', budget)
  if (status) params.set('status', status)
  const query = params.toString()
  useEffect(() => {
    const timer = setTimeout(() => {
      if (q !== text.trim()) {
        setQ(text.trim())
        setPage(1)
      }
    }, 240)
    return () => clearTimeout(timer)
  }, [text, q])
  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    setError('')
    api<Page>('/admin/leads?page=' + page + '&' + query, 'GET', undefined, abort.signal)
      .then((data) => {
        if (abort.signal.aborted) return
        if (!data.leads.length && page > 1) setPage(page - 1)
        else setData(data)
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          setError(fail(e))
          setData(undefined)
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false)
      })
    return () => abort.abort()
  }, [query, refresh, page, fail])
  async function exportList() {
    setExporting(true)
    try {
      const res = await fetch('/api/admin/leads.csv?' + query)
      if (!res.ok) throw new ApiError(res.status, 'Export failed. Please try again.')
      const file = await res.blob()
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = 'leaddesk.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (e) {
      setError(fail(e))
    } finally {
      setExporting(false)
    }
  }
  async function signOut() {
    try {
      await api('/admin/logout', 'POST', {})
      logout()
    } catch (e) {
      setError(fail(e))
    }
  }
  const pages = data && Math.ceil(data.total / data.pageSize)
  const all = data && Object.values(data.counts).reduce((a, b) => a + b, 0)
  function clear() {
    setDay('')
    setText('')
    setQ('')
    setStatus('')
    setBudget('')
    setPage(1)
  }
  return (
    <div className="wrap dashboard">
      <div className="row dash-title">
        <h1>
          Lead inbox<span>.</span>
        </h1>
        <div className="admin-actions">
          <SummaryButton
            fail={fail}
            view={(date, status, budget = '') => {
              clear()
              setDay(date)
              setStatus(status ?? '')
              setBudget(budget)
              setRefresh((r) => r + 1)
            }}
          />
          <OperationsButton fail={fail} />
          <button onClick={signOut} className="quiet" aria-label="Sign out" title="Sign out">
            <LogOut />
            <span>Sign out</span>
          </button>
        </div>
      </div>
      <section className="list" aria-label="Enquiries">
        {day && (
          <div className="date-filter row">
            <span>
              <CalendarDays />
              Received {reportDate(day)} · IST
            </span>
            <button
              onClick={() => {
                setDay('')
                setPage(1)
              }}
              aria-label="Remove date filter"
            >
              <X />
            </button>
          </div>
        )}
        <div className="tools">
          <div className="search">
            <Search />
            <input
              type="search"
              maxLength={254}
              placeholder="Search name, email or phone"
              aria-label="Search leads"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div className="select budget-filter">
            <select
              aria-label="Filter budget"
              value={budget}
              onChange={(e) => {
                setBudget(e.target.value)
                setPage(1)
              }}
            >
              <option value="">All budgets</option>
              {budgets.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
            <ChevronDown />
          </div>
          <div className="select status-filter">
            <select
              aria-label="Filter status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as Status | '')
                setPage(1)
              }}
            >
              <option value="">All leads ({all ?? '–'})</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {title(s)} ({data?.counts[s] ?? '–'})
                </option>
              ))}
            </select>
            <ChevronDown />
          </div>
          <button
            className="square"
            aria-label="Refresh leads"
            title="Refresh leads"
            disabled={loading}
            onClick={() => setRefresh((r) => r + 1)}
          >
            <RefreshCw className={loading ? 'spin' : ''} />
          </button>
          <button
            className="primary"
            onClick={exportList}
            disabled={!data?.total || loading || exporting || q !== text.trim()}
          >
            {exporting ? <LoaderCircle className="spin" /> : <Download />} Export CSV
          </button>
        </div>
        <div className="tabs">
          {(['', ...statuses] as const).map((s) => (
            <button
              key={s}
              aria-pressed={status === s}
              onClick={() => {
                setStatus(s)
                setPage(1)
              }}
            >
              {s ? title(s) : 'All leads'} <span>{(s ? data?.counts[s] : all) ?? '–'}</span>
            </button>
          ))}
        </div>
        {error && (
          <div className="notice" role="alert">
            {error} <button onClick={() => setRefresh((r) => r + 1)}>Reload</button>
          </div>
        )}
        <div aria-busy={loading}>
          {data && data.total > 0 ? (
            <>
              <div className="grid-row headings">
                <span>Lead</span>
                <span>Company</span>
                <span>Budget</span>
                <span>Status</span>
                <span>Received (IST)</span>
              </div>
              {data.leads.map((l) => (
                <button className="grid-row lead" key={l._id} onClick={() => select(l)}>
                  <span className="person">
                    <span aria-hidden="true" className="avatar">
                      {l.name
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((word) => word[0])
                        .join('')
                        .toUpperCase()}
                    </span>
                    <span>
                      {l.name}
                      <em>{l.email}</em>
                    </span>
                  </span>
                  <span>{l.company}</span>
                  <span>{l.budget}</span>
                  <span className={'badge ' + l.status}>{title(l.status)}</span>
                  <span>{date(l.createdAt)}</span>
                  <ChevronRight />
                </button>
              ))}
              <div className="row pages">
                <span>
                  {(page - 1) * data.pageSize + 1}–{(page - 1) * data.pageSize + data.leads.length} of{' '}
                  {data.total}
                </span>
                <div>
                  <button
                    className="square"
                    disabled={page === 1 || loading}
                    aria-label="Previous page"
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft />
                  </button>
                  Page {page} of {pages}
                  <button
                    className="square"
                    disabled={page === pages || loading}
                    aria-label="Next page"
                    onClick={() => setPage(page + 1)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>
            </>
          ) : loading ? (
            <div className="empty">
              <LoaderCircle className="spin" />
              Loading enquiries…
            </div>
          ) : (
            !error && (
              <div className="empty">
                <Inbox />
                <h2>{query ? 'No matching leads' : 'No enquiries yet'}</h2>
                {query ? (
                  <button className="outline" onClick={clear}>
                    Clear filters
                  </button>
                ) : (
                  <p>New enquiries will appear here.</p>
                )}
              </div>
            )
          )}
        </div>
      </section>
      {selected && (
        <Details
          lead={selected}
          close={() => select(undefined)}
          fail={fail}
          update={(next) => {
            select(next)
            setRefresh((r) => r + 1)
          }}
        />
      )}
    </div>
  )
}

function Details({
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
        <h3>Project budget</h3>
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
              placeholder="What should the team follow up on?"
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
