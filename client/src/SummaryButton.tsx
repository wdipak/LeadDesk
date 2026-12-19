import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChartColumn, ChevronRight, LoaderCircle, X } from 'lucide-react'
import { budgets, statuses, type Overview, type Status } from '../../shared/leads'
import { api } from './api'

type Period = 'yesterday' | 'today'
type View = (date: string, status?: Status, budget?: string) => void

export function reportDate(date: string) {
  return new Date(date + 'T00:00:00+05:30').toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
}

export function SummaryButton({ fail, view }: { fail: (error: unknown) => string; view: View }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [period, setPeriod] = useState<Period>()
  const [data, setData] = useState<Overview>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  function choose(p: Period) {
    if (period === p) return
    setError('')
    setData(undefined)
    setPeriod(p)
  }
  useEffect(() => {
    if (!period) return
    const request = new AbortController()
    api<Overview>('/admin/overview?period=' + period, 'GET', undefined, request.signal)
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
      <button
        className="outline"
        onClick={() => {
          choose('yesterday')
          dialog.current?.showModal()
        }}
      >
        <ChartColumn /> Daily summary
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="summary-title"
        onClose={() => setPeriod(undefined)}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
      >
        <div className="details summary">
          <div className="row">
            <strong id="summary-title">Daily summary</strong>
            <button className="square" aria-label="Close summary" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          <div className="period" role="group" aria-label="Reporting day">
            {(['yesterday', 'today'] as const).map((p) => (
              <button key={p} aria-pressed={period === p} onClick={() => choose(p)}>
                {p === 'today' ? 'Today' : 'Yesterday'}
              </button>
            ))}
          </div>
          {error ? (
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
          ) : !data || !period ? (
            <div className="empty" role="status">
              <LoaderCircle className="spin" /> Loading summary…
            </div>
          ) : (
            <Report
              {...data}
              period={period}
              view={(...args) => {
                dialog.current?.close()
                view(...args)
              }}
            />
          )}
        </div>
      </dialog>
    </>
  )
}

function Report({ report, webhook, period, view }: Overview & { period: Period; view: View }) {
  const { total, date, byStatus, byBudget } = report
  return (
    <>
      <h2 aria-live="polite">
        {total} {total === 1 ? 'enquiry' : 'enquiries'} {period}
      </h2>
      <p>{reportDate(date)} · IST</p>
      {total > 0 ? (
        <>
          <button className="view-day" onClick={() => view(date)}>
            {total === 1 ? 'View lead' : 'View all ' + total + ' leads'} <ArrowRight />
          </button>
          <h3>Current status</h3>
          {statuses.map((s) => (
            <button key={s} className="report-row" disabled={!byStatus[s]} onClick={() => view(date, s)}>
              <span className={'badge ' + s}>{s}</span>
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
        <p className="empty-report">
          No new leads were received {period}. Switch days to check the other report.
        </p>
      )}
      <section className="delivery">
        <b>Qualification webhook · {webhook.enabled ? 'Configured' : 'Not configured'}</b>
        <p>
          All dates · {webhook.pending} pending · {webhook.failed} failed
        </p>
        {!webhook.enabled && <p>Ask your operator to configure the webhook destination.</p>}
        {webhook.failed > 0 && (
          <p>Some deliveries ran out of retries. Ask your operator to check the delivery logs.</p>
        )}
      </section>
    </>
  )
}
