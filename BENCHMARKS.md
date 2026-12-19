# LeadDesk performance

At 50,000 leads per day the average intake is **0.58 requests per second**. The dataset grows by 1.5 million rows in 30 days and 18.25 million in a year. My first bottleneck was inbox reads. With one million rows, each simultaneous page request was counting every status again.

These figures come from the earlier local single-inbox benchmark. The current harness uses the Lekha collections. Production performance on Render and Atlas can differ.

## What changed

I ran the same k6 workloads before and after changing the inbox queries. The table shows HTTP p95 in milliseconds at one million leads. Lower is better.

| Workload | Before | After |
| --- | ---: | ---: |
| Inbox, 20 concurrent users | 1,494.7 | 47.2 |
| Page 41,667, five concurrent users | 1,017.2 | 463.5 |
| Budget and status | 199.2 | 15.2 |
| Full mobile number | 1,491.2 | 4.1 |
| Email fragment | 1,687.9 | 1,169.8 |

- I added compound indexes on status and on budget plus status, both ending in creation time and ID. Concurrent page requests with identical filters share the same in-flight count queries. A local write advances the revision, and completed counts are discarded. This avoids a cache expiry delay. Each server coordinates its own reads.
- A complete Indian mobile number now uses equality on the phone index. Previously the server searched all three fields with regular expressions. The two paths have different semantics for a name or email containing a full phone number. A shorter fragment still searches all three fields.
- For text search I used one MongoDB match followed by a facet for rows and counts. **Partial search still missed the 500 ms target** at one million. I would evaluate a substring index with representative queries next. I would use a creation time and ID cursor for deep navigation.

### Query evidence

The harness also runs MongoDB `explain("executionStats")` for a known mobile number. The final sample included the 100 newly submitted leads. Both filters found one match.

| Filter | Documents examined | Index keys examined | Execution time |
| --- | ---: | ---: | ---: |
| Literal substring over name, email and phone | 1,000,100 | 0 | 906 ms |
| Phone equality | 1 | 1 | <1 ms |

## Targets and reliability

- **HTTP response p95 under 300 ms** was met for submissions, reports, exports, first pages, budget/status filters and full phone lookups at every size. Deep pagination exceeded 300 ms at one million and partial email search exceeded it from 500,000.
- **Dashboard p95 under 500 ms** was met in every optimized sample except the million-row partial search.
- **Legitimate request failures under 1%**. All 920 requests in the optimized run passed the HTTP and response-content checks. Each group of 100 submissions also produced exactly 100 distinct stored leads.
- **Zero duplicate leads in the contention tests**. Four simultaneous identical POSTs through two API instances sharing a database created one lead and three revisions. The two instances shared the IP quota. A separate six-request race admitted five and rejected one.
- **Zero lost webhook events in the tested failures**. A rejected POST survived reopening the store and kept its original event ID. Two concurrent qualifications and an abandoned lease produced one event, reclaimed once by competing workers. Four connection failures left a visible failed event. Delivery is at least once. The receiver must deduplicate by event ID.

The contention, quota and webhook results come from [integration tests](tests/leads.test.ts) with controlled time and simulated receiver failures. They are separate from k6. The lease test models a crash after acceptance. It does not kill an operating system process.

## Test conditions

I ran k6 2.4.0, Node 24.24.0 and MongoDB 8.3.16 on the same Apple M5 Mac with 10 CPU cores and 16 GB of memory. The tier was local development, with a one-node WiredTiger replica set configured for a 1 GB cache. No Render, Atlas, TLS or internet latency was involved.

The [harness](scripts/benchmark.mjs) starts the compiled Express app on a random loopback port, signs in once, and grows a temporary database in batches. The fixture distributes four statuses and five budgets evenly, with 50,000 records per IST day, short messages, unique contact keys and empty status histories. Seeding is outside the timed requests.

The [k6 script](scripts/load.js) runs one workload at a time with a fixed number of iterations and no think time. Admin requests share the test session. The 20-user case models concurrent requests, not 20 separate logins. The test proxy represents 20 synthetic visitors per write burst with five submissions each. The normal quota and transaction logic run throughout.

- Inbox pages contain 12 leads. Deep pagination skips roughly half the database. The combined filter selects one budget and Qualified.
- Search uses different known numbers and email fragments, each with one match.
- The daily endpoint reads up to 50,000 leads from yesterday. CSV downloads one budget for that date, including all matching pages. That is 200 rows at 1,000 leads and 10,000 rows at every larger size. The script checks the line count.
- The worker is disabled in k6. This test does not measure webhook throughput, full-database exports or steady-state production capacity. Caches are not reset between workloads. These short bursts have small sample sizes, especially the ten-request searches and CSVs. Repeat under a sustained mixed workload on the target tier before setting service objectives.

## Measured results

Each row gives the **median / p95 in milliseconds**, followed by **requests per second** for that burst. Rates include client-side iteration overhead. VUs are virtual users. Each scale ran 230 requests with zero failed checks.

### 1,000 leads

| Workload | VUs | Requests | Median / p95 (ms) | Req/s |
| --- | ---: | ---: | ---: | ---: |
| Inbox | 20 | 40 | 9.5 / 37.9 | 934.3 |
| Deep page | 5 | 20 | 4.8 / 6.9 | 848.5 |
| Budget + status | 5 | 20 | 2.9 / 4.5 | 1,425.4 |
| Full phone | 1 | 10 | 0.9 / 1.5 | 857.1 |
| Partial email | 1 | 10 | 1.9 / 2.7 | 453.1 |
| Daily report | 2 | 20 | 1.6 / 38.2 | 366.0 |
| CSV | 1 | 10 | 3.3 / 6.5 | 243.8 |
| Submit | 10 | 100 | 15.2 / 22.2 | 590.6 |

### 50,000 leads

| Workload | VUs | Requests | Median / p95 (ms) | Req/s |
| --- | ---: | ---: | ---: | ---: |
| Inbox | 20 | 40 | 8.9 / 23.7 | 1,604.7 |
| Deep page | 5 | 20 | 20.8 / 23.8 | 227.1 |
| Budget + status | 5 | 20 | 1.9 / 3.1 | 2,061.6 |
| Full phone | 1 | 10 | 0.9 / 1.4 | 904.6 |
| Partial email | 1 | 10 | 44.9 / 45.6 | 22.2 |
| Daily report | 2 | 20 | 31.9 / 35.2 | 60.2 |
| CSV | 1 | 10 | 80.4 / 96.8 | 11.2 |
| Submit | 10 | 100 | 14.7 / 16.8 | 669.7 |

### 500,000 leads

| Workload | VUs | Requests | Median / p95 (ms) | Req/s |
| --- | ---: | ---: | ---: | ---: |
| Inbox | 20 | 40 | 25.9 / 28.6 | 729.5 |
| Deep page | 5 | 20 | 193.2 / 210.5 | 25.1 |
| Budget + status | 5 | 20 | 5.1 / 6.7 | 862.9 |
| Full phone | 1 | 10 | 1.0 / 1.5 | 853.5 |
| Partial email | 1 | 10 | 429.1 / 433.7 | 2.3 |
| Daily report | 2 | 20 | 31.6 / 33.3 | 62.5 |
| CSV | 1 | 10 | 78.2 / 84.4 | 11.8 |
| Submit | 10 | 100 | 13.8 / 16.1 | 703.4 |

### 1,000,000 leads

| Workload | VUs | Requests | Median / p95 (ms) | Req/s |
| --- | ---: | ---: | ---: | ---: |
| Inbox | 20 | 40 | 46.6 / 47.2 | 404.6 |
| Deep page | 5 | 20 | 427.4 / 463.5 | 11.5 |
| Budget + status | 5 | 20 | 14.0 / 15.2 | 365.7 |
| Full phone | 1 | 10 | 3.2 / 4.1 | 289.7 |
| Partial email | 1 | 10 | 863.8 / 1,169.8 | 1.1 |
| Daily report | 2 | 20 | 31.3 / 36.5 | 62.2 |
| CSV | 1 | 10 | 82.9 / 129.4 | 10.1 |
| Submit | 10 | 100 | 13.8 / 18.8 | 701.0 |

## Reproduce

Install Node 24, npm and Grafana k6 on your PATH. From the repository root run the following commands.

```sh
npm ci
npm test
npm run benchmark
```

For a smaller run, use `npm run benchmark -- 50000` to stop after 1,000 and 50,000 leads. The harness accepts only the four dataset sizes. It creates its own database and credentials and shuts down the replica set on completion. It never reads the app's database URI. The latest per-workload k6 summaries, `results.json` and `plans.json` go to `.local/measurements/`. The command benchmarks the current implementation. The before column records the original local run.
