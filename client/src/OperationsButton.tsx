import { AttemptHistory } from './AttemptHistory'
import { Panel } from './Panel'
import { useEffect, useState } from 'react'
import { Activity, CalendarClock, Database, LoaderCircle, Radio, RefreshCw, Webhook } from 'lucide-react'
import type { Operations, WorkerState } from '../../shared/health'
import { get } from './api'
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
        const result = await get<Operations>('/admin/operations', controller.signal)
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
          title="System status"
          close={() => {
            setOpen(false)
            setData(undefined)
            setError('')
          }}
        >
          {error && (
            <div role="alert" className="notice">
              Couldn’t check the system. {error}
            </div>
          )}
          {data && <Snapshot {...data} />}
          {!error && !data && (
            <div role="status" className="empty">
              <LoaderCircle className="spin" />
              Checking LeadDesk…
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

function systemStatus(
  database: Operations['database'],
  worker: WorkerState,
  deliveries: Operations['deliveries'],
) {
  if (database !== 'connected' || deliveries.failed > 0) return 'Needs attention'
  if (worker === 'delayed' || worker === 'stopped') return 'Needs attention'
  if (worker === 'disabled') return 'Setup needed'
  if (worker === 'starting') return 'Starting up'
  if (deliveries.retrying > 0) return 'Retry pending'
  return 'Healthy'
}

function webhookStatus(worker: WorkerState, deliveries: Operations['deliveries']) {
  if (worker === 'disabled') return 'Not set up'
  if (deliveries.failed) return deliveries.failed + ' failed'
  if (deliveries.retrying) return deliveries.retrying + ' retrying'
  if (deliveries.pending) return 'Queued'
  return 'Ready'
}

function reportStatus(lastReport: Operations['lastReport'], checkedAt: string) {
  if (!lastReport) return 'No requests yet'
  const dayMs = 24 * 60 * 60 * 1000
  const yesterday = new Date(Date.parse(checkedAt) - dayMs)
  // Format the date as YYYY-MM-DD to match the server.
  const dateInIndia = yesterday.toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' })
  if (lastReport.date === dateInIndia) return 'Ready'
  return 'Older report'
}

function deliveryHelp(worker: WorkerState, nextRetry: string | null) {
  if (worker === 'disabled') return 'Ask your admin to set up the webhook address.'
  if (worker === 'delayed' || worker === 'stopped') return 'Ask your admin to check the delivery service.'
  if (nextRetry) return 'Next try at ' + date(nextRetry, true) + '. This delivery still counts as pending.'
  return 'No retries are scheduled.'
}

function Snapshot({ database, worker, deliveries, lastReport, checkedAt, recentFailures }: Operations) {
  const { sent, pending, failed, nextRetry } = deliveries
  const title = systemStatus(database, worker, deliveries)
  const attention = title === 'Needs attention'
  return (
    <>
      <h2 className={attention ? 'attention' : ''}>{title}</h2>
      <p>Each time you mark a lead as Qualified, LeadDesk queues its details for delivery.</p>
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
          <p>Give your admin the delivery ID. Ask if it arrived before trying again.</p>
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
            Delivery service
          </dt>
          <dd>{worker === 'disabled' ? 'Off' : worker}</dd>
        </div>
        <div>
          <dt>
            <Webhook />
            Webhook
          </dt>
          <dd>{webhookStatus(worker, deliveries)}</dd>
        </div>
        <div>
          <dt>
            <CalendarClock />
            Daily report
          </dt>
          <dd>{reportStatus(lastReport, checkedAt)}</dd>
        </div>
      </dl>
      {lastReport && (
        <p className="run">
          Report for {reportDate(lastReport.date)} · Created {date(lastReport.at, true)}
        </p>
      )}
      <section className="delivery">
        <b>Delivery checks</b>
        {database !== 'connected' && <p>Ask your admin to check the database connection.</p>}
        <p>{deliveryHelp(worker, nextRetry)}</p>
        {!lastReport && <p>LeadDesk creates a daily report when a tool asks for it.</p>}
      </section>
    </>
  )
}
