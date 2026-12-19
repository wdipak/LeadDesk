// Run through npm run benchmark. The harness owns the local replica set and API.
import http from 'k6/http'
import exec from 'k6/execution'
import { Rate } from 'k6/metrics'

const failed = new Rate('invalid_response')
const size = Number(__ENV.SIZE)
const origin = 'http://127.0.0.1:' + Number(__ENV.PORT) + '/api'
const budget = encodeURIComponent(__ENV.BUDGET)
const kind = __ENV.WORKLOAD
const dayRows = Math.min(50000, size)
const filter = 'budget=' + budget + '&status=qualified'
const paths = {
  inbox: '/admin/leads',
  deep: '/admin/leads?page=' + (Math.floor(size / 24) + 1),
  filter: '/admin/leads?' + filter,
  report: '/cron/daily',
  csv: '/admin/leads.csv?budget=' + budget + '&date=2026-12-18',
}

export default function () {
  const i = exec.scenario.iterationInTest
  const headers = kind === 'report' ? { 'X-Cron-Secret': __ENV.CRON } : { Cookie: __ENV.SESSION }
  if (kind === 'submit') {
    // Each group of five represents one visitor behind the harness's test proxy.
    const id = Number(__ENV.BATCH) * 100 + i
    const data = {
      name: 'Visitor ' + id,
      email: 'visitor' + id + '@example.test',
      phone: String(8000000000 + id),
      company: 'Synthetic',
      budget: __ENV.BUDGET,
      message: 'Please send a quote for the project.',
    }
    const r = http.post(origin + '/enquiries', JSON.stringify(data), {
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '192.0.2.' + (1 + Math.floor(id / 5)),
      },
    })
    failed.add(r.status !== 200 || !r.json('ok'))
    return
  }
  const path =
    kind === 'partial'
      ? '/admin/leads?q=' + encodeURIComponent('ad' + ((i * 7919) % size) + '@')
      : kind === 'search'
        ? '/admin/leads?q=' + (9000000000 + ((i * 7919) % size))
        : paths[kind]
  const res = http.get(origin + path, { headers, tags: { name: kind } })
  let ok = res.status === 200
  if (ok && kind === 'csv') ok = res.body.split('\r\n').length === dayRows / 5 + 2
  else if (ok && kind === 'report') ok = res.json('total') === dayRows
  else if (ok) {
    const result = res.json()
    const total = kind === 'filter' ? size / 20 : ['search', 'partial'].includes(kind) ? 1 : size
    ok = result.total === total && result.leads.length === Math.min(12, total)
  }
  failed.add(!ok)
}
