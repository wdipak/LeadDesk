import type { Delivery } from '../../shared/leads'
import { date } from './format'

type History = Pick<Delivery, '_id' | 'attemptsLog'>

function failureReason(outcome: string) {
  if (outcome === 'HTTP 401' || outcome === 'HTTP 403') return 'Access denied'
  if (outcome === 'HTTP 429') return 'Too many requests'
  if (outcome.startsWith('HTTP 5')) return 'The receiving service had a problem'
  if (outcome.startsWith('HTTP 4')) return 'The receiving service rejected the delivery'
  return outcome
}

export function AttemptHistory({
  delivery,
  showOutcome = false,
}: {
  delivery: History
  showOutcome?: boolean
}) {
  const { _id, attemptsLog } = delivery
  const latest = attemptsLog.at(-1)
  if (!latest) return null
  return (
    <details className="attempts">
      <summary>
        {showOutcome
          ? failureReason(latest.outcome) + ' · ' + date(latest.at) + ' IST'
          : 'View ' + attemptsLog.length + ' attempts'}
      </summary>
      <p>
        Delivery ID <code>{_id}</code>
      </p>
      {attemptsLog.map(({ at, outcome }, i) => (
        <p key={i}>
          <time dateTime={at}>{date(at, true)}</time> · {outcome}
        </p>
      ))}
    </details>
  )
}
