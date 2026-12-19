import { useEffect, useState, type ReactNode } from 'react'
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  SearchX,
  ArrowUpRight,
  SlidersHorizontal,
  LoaderCircle,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { budgets, statuses, type Lead, type Page, type Status } from '../../shared/leads'
import { api, ApiError } from './api'
import type { View } from './SummaryButton'
import { Details } from './Details'
import { date, reportDate, title } from './format'
type Fail = (error: unknown) => string
export function Dashboard({
  fail,
  header,
}: {
  fail: Fail
  header: (view: View, clear: () => void) => ReactNode
}) {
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
    <>
      {header((date, status, budget = '') => {
        clear()
        setDay(date)
        setStatus(status ?? '')
        setBudget(budget)
        setRefresh((r) => r + 1)
      }, clear)}
      <main className="wrap dashboard" id="inbox">
        <div className="row dash-title">
          <h1>Lead inbox</h1>
          <div className="admin-actions">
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
              aria-label="Export CSV"
              title="Export CSV"
              onClick={exportList}
              disabled={!data?.total || loading || exporting || q !== text.trim()}
            >
              {exporting ? <LoaderCircle className="spin" /> : <Download />}{' '}
              <span>
                <span className="full-label">Export </span>CSV
              </span>
            </button>
          </div>
        </div>
        <section className="list" aria-label="Enquiries">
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
                placeholder="Name, email or phone"
                aria-label="Search leads"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            <div className="select budget-filter">
              <SlidersHorizontal />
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
                <div className={query ? 'empty' : 'empty empty-inbox'}>
                  {query && <SearchX />}
                  <h2>{query ? 'No matching leads' : 'No enquiries yet'}</h2>
                  {query ? (
                    <button className="outline" onClick={clear}>
                      Clear filters
                    </button>
                  ) : (
                    <>
                      <p>New Lekha enquiries will appear here.</p>
                      <a className="outline" href="https://lekha-7qd.pages.dev/#enquiry">
                        View enquiry form <ArrowUpRight />
                      </a>
                    </>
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
      </main>
    </>
  )
}
