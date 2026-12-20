# How fast is LeadDesk?

I ran two kinds of tests on 20 December 2026. I checked how quickly the live site answered one person. Then I used made-up enquiries on my computer to see what happens as the inbox grows.

**The slowest task was searching with part of an email address.** With a million leads, that took about a second in both V1 tests. Searching with a full phone number took just a few milliseconds.

## How to read the numbers

Times are in milliseconds (ms). There are 1,000 ms in a second. Lower times are faster.

- **Median** is the middle time when you sort the results from fastest to slowest.
- **p95** gives an idea of the slower requests. A p95 of 250 ms means about 95% of the requests finished within a quarter of a second.

## The live site

The [app on Render](https://leaddesk-swdz.onrender.com/admin) was running version `486843f` in Singapore on the free plan, with MongoDB Atlas. The inbox was empty. All 120 timed requests returned the expected results.

| GET endpoint | Median | p95 |
| --- | ---: | ---: |
| Readiness · `/api/ready` | 166.4 | 210.6 |
| Inbox · `/api/admin/leads` | 230.3 | 247.2 |
| Yesterday’s summary · `/api/admin/overview` | 231.2 | 257.9 |
| Operations · `/api/admin/operations` | 295.1 | 441.3 |

I signed in and made one practice request to each address before timing it. I then made 30 requests to each, changing the order and pausing 400 ms between requests.

The times include the trip to the server and back. They leave out signing in, opening a connection, waking up a sleeping server and drawing the page in a browser. This test can’t tell us how the live site would handle a busy team.

## V0 and V1 with one million test leads

I picked two versions you can find in Git.

- **V0** · `ce09cd5` — the first version that included the [speed test](scripts/benchmark.mjs).
- **V1** · `486843f` — the version running on Render when I tested the live site.

I tested both on my computer, starting with a fresh database each time. I ran V0 first in the first round and V1 first in the second round. The two numbers in each timing column are **round 1 / round 2**. Virtual users are simulated visitors making requests at the same time.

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

Both versions use the same [code to load the inbox](server/inbox.ts). Each was faster in one round. V1 took longer to export a CSV in both rounds, but I’d repeat the test with more than ten downloads per round before drawing a conclusion.

## Why some searches take longer

| Leads | First page p95 | Full mobile p95 | Partial email p95 |
| ---: | ---: | ---: | ---: |
| 1,000 | 38.4 / 37.6 | 2.3 / 1.7 | 5.4 / 2.5 |
| 50,000 | 23.2 / 22.9 | 1.4 / 1.3 | 46.7 / 46.0 |
| 500,000 | 27.1 / 25.5 | 1.2 / 4.1 | 472.7 / 971.5 |
| 1,000,000 | 49.1 / 79.9 | 1.4 / 5.1 | 1,034.1 / 1,058.0 |

I tried looking up the same phone number two ways. With the full number, MongoDB used its phone index and checked just one record. When I asked it to look for those digits anywhere in a name, email or phone number, it checked all 1,000,100 records. That includes the 100 leads added during the test.

I’d try an index that can find parts of words. I’d also change how LeadDesk loads later pages. LeadDesk could start from the last lead you saw. That would save it from counting past half a million leads to find the next page.

## What I tested on my computer

- I used an Apple M5 with 10 CPU cores and 16 GB of memory, Node.js 24.24.0, MongoDB 8.3.16 and k6 2.4.0. MongoDB had 1 GB of memory set aside for frequently used data.
- The [test script](scripts/load.js) used one signed-in account. To test a busy inbox, it sent requests from 20 simulated users at once.
- I split the test leads evenly across four statuses and five budgets. Each full day had 50,000 enquiries. With a million leads, yesterday’s report covered 50,000 leads and the CSV for one budget included 10,000 rows.
- I sent five enquiries from each of 20 test IP addresses. Every batch created exactly 100 leads. Across both versions, both rounds and all four inbox sizes, all 3,680 requests passed. These times exclude setup and sign-in. The test didn’t send webhooks.

## Run the tests yourself

Install Node.js 24 and k6. Open a copy of the version you want to test and run these commands.

```sh
npm ci
npm run benchmark
```

For a shorter test, use `npm run benchmark -- 50000`. The script starts its own server and database on your computer. It never contacts the live site. You’ll find the timings in `.local/measurements/results.json` and the number of records MongoDB checked in `.local/measurements/plans.json`. Save a copy before running the test again.
