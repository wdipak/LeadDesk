import { useEffect, useRef, useState } from 'react'
import { Activity, CalendarClock, Database, LoaderCircle, Radio, RefreshCw, Webhook, X } from 'lucide-react'
import type { Operations } from '../../shared/health'
import { api } from './api'
import { reportDate } from './SummaryButton'

function time(iso: string) {
  return (
    new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      timeZone: 'Asia/Kolkata',
    }) + ' IST'
  )
}

export function OperationsButton({ fail }: { fail: (e: unknown) => string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<Operations>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    let timer: number
    async function load() {
      setLoading(true)
      try {
        const result = await api<Operations>('/admin/operations', 'GET', undefined, controller.signal)
        if (controller.signal.aborted) return
        setError('')
        setData(result)
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(fail(e))
          setData(undefined)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
          timer = window.setTimeout(load, 30000)
        }
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [open, refresh, fail])

  return (
    <>
      <button
        className="outline"
        onClick={() => {
          setOpen(true)
          dialog.current?.showModal()
        }}
      >
        <Activity />
        Operations
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="operations-title"
        onClose={() => {
          setOpen(false)
          setData(undefined)
          setError('')
        }}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
      >
        <div className="details operations">
          <div className="row">
            <strong id="operations-title">System operations</strong>
            <button className="square" aria-label="Close operations" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          {error ? (
            <div role="alert" className="notice">
              Status unavailable. {error}
            </div>
          ) : data ? (
            <Snapshot {...data} />
          ) : (
            <div role="status" className="empty">
              <LoaderCircle className="spin" />
              Checking services…
            </div>
          )}
          {(data || error) && (
            <div className="row checked">
              <span>{data && 'Checked ' + time(data.checkedAt)}</span>
              <button className="quiet" disabled={loading} onClick={() => setRefresh((x) => x + 1)}>
                <RefreshCw className={loading ? 'spin' : ''} /> Refresh
              </button>
            </div>
          )}
        </div>
      </dialog>
    </>
  )
}

function Snapshot({ database, worker, deliveries, lastReport, checkedAt }: Operations) {
  const { sent, pending, failed, retrying, nextRetry } = deliveries
  const attention = database !== 'connected' || worker === 'delayed' || worker === 'stopped' || failed > 0
  const title = attention
    ? 'Needs attention'
    : worker === 'disabled'
      ? 'Setup needed'
      : worker === 'starting'
        ? 'Starting up'
        : retrying
          ? 'Retry pending'
          : 'Healthy'
  const yesterday = new Date(Date.parse(checkedAt) - 86400000).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Kolkata',
  })
  return (
    <>
      <h2 className={attention ? 'attention' : ''}>
        {title}
        <span>.</span>
      </h2>
      <p>Qualification deliveries · All dates</p>
      <dl className="totals">
        <div>
          <dt>Delivered</dt>
          <dd>{sent.toLocaleString('en-IN')}</dd>
        </div>
        <div>
          <dt>Pending</dt>
          <dd>{pending.toLocaleString('en-IN')}</dd>
        </div>
        <div>
          <dt>Failed</dt>
          <dd className={failed ? 'attention' : ''}>{failed.toLocaleString('en-IN')}</dd>
        </div>
      </dl>
      <dl className="services">
        <div>
          <dt>
            <Database />
            Database
          </dt>
          <dd>{database}</dd>
        </div>
        <div>
          <dt>
            <Radio />
            Background worker
          </dt>
          <dd>{worker === 'disabled' ? 'Off' : worker}</dd>
        </div>
        <div>
          <dt>
            <Webhook />
            Webhook
          </dt>
          <dd>
            {worker === 'disabled'
              ? 'Not configured'
              : retrying
                ? retrying + ' retrying'
                : pending
                  ? 'Queued'
                  : 'Ready'}
          </dd>
        </div>
        <div>
          <dt>
            <CalendarClock />
            Daily report
          </dt>
          <dd>{!lastReport ? 'No runs yet' : lastReport.date === yesterday ? 'Generated' : 'Earlier run'}</dd>
        </div>
      </dl>
      {lastReport && (
        <p className="run">
          Report for {reportDate(lastReport.date)} generated {time(lastReport.at)}.
        </p>
      )}
      <section className="delivery">
        <b>{attention || worker === 'disabled' ? 'Action needed' : 'Delivery checks'}</b>
        {failed > 0 && <p>Ask the operator to check failed deliveries before resending anything.</p>}
        {database !== 'connected' && <p>Ask the operator to check the database connection.</p>}
        {worker === 'disabled' ? (
          <p>Ask your operator to configure the webhook destination.</p>
        ) : worker === 'delayed' || worker === 'stopped' ? (
          <p>Ask the operator to check the background worker.</p>
        ) : nextRetry ? (
          <p>Next retry due {time(nextRetry)}. Retries are included in Pending.</p>
        ) : (
          !attention && <p>No retries are scheduled.</p>
        )}
        {!lastReport && <p>The daily report runs when the reporting tool requests it.</p>}
      </section>
    </>
  )
}
