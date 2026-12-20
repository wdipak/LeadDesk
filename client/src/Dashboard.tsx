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
import { get, ApiError } from './api'
import type { View } from './SummaryButton'
import { Details } from './Details'
import { date, initials, reportDate, title } from './format'

export function Dashboard({
  fail,
  header,
}: {
  fail: (error: unknown) => string
  header: (view: View, clear: () => void) => ReactNode
}) {
  const [searchInput, setSearchInput] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [day, setDay] = useState('')
  const [budget, setBudget] = useState('')
  const [status, setStatus] = useState<Status | ''>('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Page>()
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, selectLead] = useState<Lead>()
  const [exporting, setExporting] = useState(false)
  const params = new URLSearchParams()
  if (day) params.set('date', day)
  if (searchTerm) params.set('q', searchTerm)
  if (budget) params.set('budget', budget)
  if (status) params.set('status', status)
  const query = params.toString()
  // Wait for a pause in typing before searching.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchTerm !== searchInput.trim()) {
        setSearchTerm(searchInput.trim())
        setPage(1)
      }
    }, 240)
    return () => clearTimeout(timer)
  }, [searchInput, searchTerm])
  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    setError('')
    get<Page>('/admin/leads?page=' + page + '&' + query, abort.signal)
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
      if (!res.ok) throw new ApiError(res.status, 'Couldn’t download the CSV. Please try again.')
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
  const offset = data ? (page - 1) * data.pageSize : 0
  const all = data && Object.values(data.counts).reduce((sum, count) => sum + count, 0)
  const waitingForSearch = searchTerm !== searchInput.trim()
  const statusOptions = [
    { value: '', label: 'All leads', count: all },
    ...statuses.map((value) => ({ value, label: title(value), count: data?.counts[value] })),
  ]

  function filterByStatus(value: string) {
    const match = statuses.find((status) => status === value)
    setStatus(match ?? '')
    setPage(1)
  }

  function refreshLeads() {
    setRefresh((current) => current + 1)
  }

  function showReportLeads(day: string, status?: Status, budget = '') {
    clear()
    setDay(day)
    setStatus(status ?? '')
    setBudget(budget)
    refreshLeads()
  }

  function clear() {
    setDay('')
    setSearchInput('')
    setSearchTerm('')
    setStatus('')
    setBudget('')
    setPage(1)
  }
  return (
    <>
      {header(showReportLeads, clear)}
      <main className="wrap dashboard" id="inbox">
        <div className="row dash-title">
          <h1>Lead inbox</h1>
          <div className="admin-actions">
            <button
              className="square"
              aria-label="Refresh leads"
              title="Refresh leads"
              disabled={loading}
              onClick={refreshLeads}
            >
              <RefreshCw className={loading ? 'spin' : ''} />
            </button>
            <button
              className="primary"
              aria-label="Export CSV"
              title="Export CSV"
              onClick={exportList}
              disabled={!data?.total || loading || exporting || waitingForSearch}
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
            {statusOptions.map((option) => (
              <button
                key={option.value}
                aria-pressed={status === option.value}
                onClick={() => filterByStatus(option.value)}
              >
                {option.label} <span>{option.count ?? '–'}</span>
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
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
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
                onChange={(event) => filterByStatus(event.target.value)}
              >
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} ({option.count ?? '–'})
                  </option>
                ))}
              </select>
              <ChevronDown />
            </div>
          </div>
          {error && (
            <div className="notice" role="alert">
              {error} <button onClick={refreshLeads}>Reload</button>
            </div>
          )}
          <div aria-busy={loading}>
            {data && data.total > 0 && (
              <>
                <div className="grid-row headings">
                  <span>Lead</span>
                  <span>Company</span>
                  <span>Budget</span>
                  <span>Status</span>
                  <span>Received (IST)</span>
                </div>
                {data.leads.map((lead) => (
                  <button className="grid-row lead" key={lead._id} onClick={() => selectLead(lead)}>
                    <span className="person">
                      <span aria-hidden="true" className="avatar">
                        {initials(lead.name)}
                      </span>
                      <span>
                        {lead.name}
                        <em>{lead.email}</em>
                      </span>
                    </span>
                    <span>{lead.company}</span>
                    <span>{lead.budget}</span>
                    <span className={'badge ' + lead.status}>{title(lead.status)}</span>
                    <span>{date(lead.createdAt)}</span>
                    <ChevronRight />
                  </button>
                ))}
                <div className="row pages">
                  <span>
                    {offset + 1}–{offset + data.leads.length} of {data.total}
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
            )}
            {!data?.total && loading && (
              <div className="empty">
                <LoaderCircle className="spin" />
                Loading enquiries…
              </div>
            )}
            {!data?.total && !loading && !error && (
              <div className={query ? 'empty' : 'empty empty-inbox'}>
                {query && <SearchX />}
                <h2>{query ? 'No leads match these filters' : 'No enquiries yet'}</h2>
                {query ? (
                  <button className="outline" onClick={clear}>
                    Clear filters
                  </button>
                ) : (
                  <>
                    <p>You’ll see new enquiries here when someone fills in the Lekha form.</p>
                    <a className="outline" href="https://lekha-7qd.pages.dev/#enquiry">
                      View enquiry form <ArrowUpRight />
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
        {selected && (
          <Details
            lead={selected}
            close={() => selectLead(undefined)}
            fail={fail}
            update={(next) => {
              selectLead(next)
              refreshLeads()
            }}
          />
        )}
      </main>
    </>
  )
}
