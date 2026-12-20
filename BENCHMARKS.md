# LeadDesk benchmarks

Measured on 20 December 2026 with k6 2.4.0. The live check measures response times over HTTPS. The local tests use synthetic data to show how the API behaves as the inbox grows. All times are in **milliseconds**. About 95% of requests finished within the reported p95 time.

## Live API on Render

The [hosted app](https://leaddesk-swdz.onrender.com/admin) ran commit `486843f` on Render Free in Singapore, backed by MongoDB Atlas. The inbox was empty. All 120 timed reads passed their status and response checks.

| GET endpoint | Median | p95 |
| --- | ---: | ---: |
| Readiness · `/api/ready` | 166.4 | 210.6 |
| Inbox · `/api/admin/leads` | 230.3 | 247.2 |
| Yesterday’s summary · `/api/admin/overview` | 231.2 | 257.9 |
| Operations · `/api/admin/operations` | 295.1 | 441.3 |

One client signed in, warmed each endpoint once, then made 30 reads per endpoint in rotating order with a 400 ms pause between requests. Timings include network transfer and server work. They exclude sign-in, connection setup, browser rendering and cold starts. This small sample tells us how a warm service responded to one user. Production capacity under load remains untested.

## V0 and V1 at one million leads

These labels identify two Git snapshots for this comparison.

- **V0** · `ce09cd5` — first commit with the [benchmark harness](scripts/benchmark.mjs).
- **V1** · `486843f` — code deployed on Render at the time of the check.

The two timing columns show **p95 for run 1 / run 2**. Run 1 tested V0 then V1. Run 2 reversed the order. Each version used a fresh local replica set per run. Both versions use the same [inbox queries](server/inbox.ts).

| Workload | Virtual users | Requests per run | V0 p95 | V1 p95 |
| --- | ---: | ---: | ---: | ---: |
| First inbox page | 20 | 40 | 116.5 / 55.9 | 49.1 / 79.9 |
| Page 41,667 | 5 | 20 | 648.9 / 505.6 | 455.4 / 528.1 |
| Budget + status | 5 | 20 | 17.6 / 20.5 | 10.3 / 12.3 |
| Full mobile number | 1 | 10 | 9.2 / 1.8 | 1.4 / 5.1 |
| Partial email | 1 | 10 | 2,383.1 / 997.6 | 1,034.1 / 1,058.0 |
| Daily report | 2 | 20 | 49.6 / 32.0 | 39.9 / 39.1 |
| CSV export | 1 | 10 | 105.4 / 104.5 | 194.2 / 172.1 |
| New enquiry | 10 | 100 | 27.3 / 17.8 | 75.6 / 25.3 |

The faster version for the first inbox page changed when I reversed the test order. CSV exports were slower on V1 in both runs. With only ten exports per run, I’d repeat that test over a longer period before attributing the difference to a code change.

## Where V1 slows down

| Leads | First page p95 | Full mobile p95 | Partial email p95 |
| ---: | ---: | ---: | ---: |
| 1,000 | 38.4 / 37.6 | 2.3 / 1.7 | 5.4 / 2.5 |
| 50,000 | 23.2 / 22.9 | 1.4 / 1.3 | 46.7 / 46.0 |
| 500,000 | 27.1 / 25.5 | 1.2 / 4.1 | 472.7 / 971.5 |
| 1,000,000 | 49.1 / 79.9 | 1.4 / 5.1 | 1,034.1 / 1,058.0 |

An exact mobile lookup can use the phone index. In both V1 runs, MongoDB’s execution plan examined one document for that lookup. A substring search for the same digits across name, email and phone scanned 1,000,100 documents, including the 100 new submissions. The partial email workload above uses a different search term per request.

I’d test a substring index first. For deep pages, I’d replace the offset with a cursor using the last lead’s creation time and ID.

## Local test conditions

- Apple M5, 10 CPU cores, 16 GB RAM, Node.js 24.24.0 and MongoDB 8.3.16 with a 1 GB WiredTiger cache. The API and database ran on the same machine.
- The [k6 workloads](scripts/load.js) ran in short bursts with a shared admin session. Twenty virtual users simulate concurrent requests to one inbox. The search and export samples are small enough that one slow response can affect p95.
- Each dataset spreads leads evenly across four statuses and five budgets, with 50,000 leads per simulated day. At one million leads, the daily report covers 50,000 leads and the filtered CSV contains 10,000 rows.
- The submission test uses 20 synthetic client IPs with five submissions each. All 3,680 local requests passed across the two versions, two runs and four dataset sizes. Each batch created exactly 100 new leads. Seeding, login and webhook delivery are outside the timed workloads.

## Reproduce the local tests

Use Node.js 24 and make sure k6 is on your PATH. Run these commands in a clean copy of either commit.

```sh
npm ci
npm run benchmark
```

For a shorter run, use `npm run benchmark -- 50000`. The harness starts its own API and database on loopback. It writes k6 summaries, `results.json` and `plans.json` to `.local/measurements/`. Save those files before repeating the run. The command never contacts the live API.
