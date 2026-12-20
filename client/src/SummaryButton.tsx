import { useEffect, useState } from 'react'
import { ArrowRight, ChartColumn, Copy, Check, ChevronRight, LoaderCircle } from 'lucide-react'
import { StatusBadge } from './InboxControls'
import { Panel } from './Panel'
import { budgets, statuses, type Overview, type Status } from '../../shared/leads'
import { get } from './api'
import { reportDate, summaryText } from './format'

type Period = 'yesterday' | 'today'
export type View = (date: string, status?: Status, budget?: string) => void

export function SummaryButton({ fail, view }: { fail: (error: unknown) => string; view: View }) {
  const [period, setPeriod] = useState<Period>()
  const [data, setData] = useState<Overview>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  function choose(day: Period) {
    if (period === day) return
    setError('')
    setData(undefined)
    setPeriod(day)
  }
  useEffect(() => {
    if (!period) return
    const request = new AbortController()
    get<Overview>('/admin/overview?period=' + period, request.signal)
      .then((result) => {
        if (!request.signal.aborted) setData(result)
      })
      .catch((e) => {
        if (!request.signal.aborted) setError(fail(e))
      })
    return () => request.abort()
  }, [period, fail, retry])
  return (
    <>
      <button className="outline" aria-label="Daily summary" onClick={() => choose('yesterday')}>
        <ChartColumn /> <span className="full-label">Daily summary</span>
        <span className="short-label">Summary</span>
      </button>
      {period && (
        <Panel className="summary" title="Daily summary" close={() => setPeriod(undefined)}>
          <div className="period" role="group" aria-label="Reporting day">
            {(['yesterday', 'today'] as const).map((p) => (
              <button key={p} aria-pressed={period === p} onClick={() => choose(p)}>
                {p === 'today' ? 'Today' : 'Yesterday'}
              </button>
            ))}
          </div>
          {error && (
            <div className="notice" role="alert">
              {error}{' '}
              <button
                onClick={() => {
                  setError('')
                  setRetry((r) => r + 1)
                }}
              >
                Try again
              </button>
            </div>
          )}
          {!error && !data && (
            <div className="empty" role="status">
              <LoaderCircle className="spin" /> Loading summary…
            </div>
          )}
          {data && (
            <Report
              {...data}
              period={period}
              view={(...args) => {
                setPeriod(undefined)
                view(...args)
              }}
            />
          )}
        </Panel>
      )}
    </>
  )
}

function Report({ report, webhook, period, view }: Overview & { period: Period; view: View }) {
  const { total, date, byStatus, byBudget } = report
  const [copy, setCopy] = useState<'ready' | 'copied' | 'manual'>('ready')
  async function copyReport() {
    try {
      await navigator.clipboard.writeText(summaryText(report))
      setCopy('copied')
    } catch {
      setCopy('manual')
    }
  }
  return (
    <>
      <h2 aria-live="polite">
        {total} {total === 1 ? 'enquiry' : 'enquiries'} {period}
      </h2>
      <p>{reportDate(date)} · IST</p>
      <div className="report-actions">
        {total > 0 && (
          <button className="view-day" onClick={() => view(date)}>
            {total === 1 ? 'View lead' : 'View leads'} <ArrowRight />
          </button>
        )}
        <button className="quiet" onClick={copyReport} aria-live="polite">
          {copy === 'copied' ? (
            <>
              <Check /> Copied
            </>
          ) : (
            <>
              <Copy /> Copy summary
            </>
          )}
        </button>
      </div>
      {copy === 'manual' && (
        <label>
          Copy these totals
          <textarea
            readOnly
            rows={6}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            value={summaryText(report)}
          />
        </label>
      )}
      {total > 0 ? (
        <>
          <h3>Current status</h3>
          {statuses.map((s) => (
            <button key={s} className="report-row" disabled={!byStatus[s]} onClick={() => view(date, s)}>
              <StatusBadge status={s} />
              <b>{byStatus[s]}</b>
              <ChevronRight />
            </button>
          ))}
          <h3>Budget</h3>
          {budgets.map((b) => (
            <button
              key={b}
              className="report-row"
              disabled={!byBudget[b]}
              onClick={() => view(date, undefined, b)}
            >
              <span>{b}</span>
              <meter value={byBudget[b]} max={total} aria-label={b} />
              <b>{byBudget[b]}</b>
              <ChevronRight />
            </button>
          ))}
        </>
      ) : (
        <p className="empty-report">No enquiries came in {period}. Choose the other day to see its totals.</p>
      )}
      <section className="delivery">
        <b>Qualification webhook · {webhook.enabled ? 'On' : 'Not set up'}</b>
        <p>
          All dates · {webhook.pending} pending · {webhook.failed} failed
        </p>
        {!webhook.enabled && <p>Ask your admin to add a webhook address.</p>}
        {webhook.failed > 0 && <p>Open Operations to see which deliveries failed.</p>}
      </section>
    </>
  )
}
