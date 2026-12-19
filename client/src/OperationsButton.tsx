import { AttemptHistory } from './AttemptHistory'
import { Panel } from './Panel'
import { useEffect, useState } from 'react'
import { Activity, CalendarClock, Database, LoaderCircle, Radio, RefreshCw, Webhook } from 'lucide-react'
import type { Operations } from '../../shared/health'
import { api } from './api'
import { date, reportDate } from './format'

export function OperationsButton({ fail }: { fail: (e: unknown) => string }) {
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
      <button className="outline" onClick={() => setOpen(true)}>
        <Activity />
        Operations
      </button>
      {open && (
        <Panel
          className="operations"
          title="System operations"
          close={() => {
            setOpen(false)
            setData(undefined)
            setError('')
          }}
        >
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
              <span>{data && 'Checked ' + date(data.checkedAt, true)}</span>
              <button className="quiet" disabled={loading} onClick={() => setRefresh((x) => x + 1)}>
                <RefreshCw className={loading ? 'spin' : ''} /> Refresh
              </button>
            </div>
          )}
        </Panel>
      )}
    </>
  )
}

function Snapshot({ database, worker, deliveries, lastReport, checkedAt, recentFailures }: Operations) {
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
      <h2 className={attention ? 'attention' : ''}>{title}</h2>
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
      {recentFailures.length > 0 && (
        <section className="failures">
          <strong>Recent failures</strong>
          <p>Share the delivery ID with the operator. Check whether it arrived before sending again.</p>
          {recentFailures.map((event) => (
            <AttemptHistory key={event._id} delivery={event} showOutcome />
          ))}
        </section>
      )}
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
              : failed
                ? failed + ' failed'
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
          Report for {reportDate(lastReport.date)} generated {date(lastReport.at, true)}.
        </p>
      )}
      <section className="delivery">
        <b>Delivery checks</b>
        {database !== 'connected' && <p>Ask the operator to check the database connection.</p>}
        {worker === 'disabled' ? (
          <p>Ask your operator to configure the webhook destination.</p>
        ) : worker === 'delayed' || worker === 'stopped' ? (
          <p>Ask the operator to check the background worker.</p>
        ) : nextRetry ? (
          <p>Next retry due {date(nextRetry, true)}. Retries are included in Pending.</p>
        ) : (
          <p>No retries are scheduled.</p>
        )}
        {!lastReport && <p>The daily report runs when the reporting tool requests it.</p>}
      </section>
    </>
  )
}
