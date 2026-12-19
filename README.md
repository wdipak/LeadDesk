# LeadDesk

LeadDesk collects enquiries for Lekha, an Android bookkeeping app. The public React form runs on Cloudflare Pages. One Node.js service on Render hosts the private inbox, API and delivery worker. MongoDB stores leads, sessions and pending deliveries.

[Enquiry form](https://lekha-7qd.pages.dev/#enquiry) · [Admin sign-in](https://leaddesk-swdz.onrender.com/admin) · [Operations guide](OPERATIONS.md) · [Performance results](BENCHMARKS.md)

[Walkthrough](#try-the-workflow) · [Automated operations](#part-x-automated-operations) · [Login review](#part-3-login-review) · [Scaling](#part-4-scaling-leaddesk)

## Run locally

Use Node.js 24 and npm. The first run needs internet access to download MongoDB.

```sh
npm ci
npm run dev
```

Open the [form](http://localhost:5174/#enquiry) and [inbox](http://localhost:5173/admin) in separate tabs. Sign in with the email and password generated in `.local/dev.env`. The development server uses `.local/mongodb` by default and ignores the production `.env` file. Stop it with Ctrl+C.

| Command | What it checks |
| --- | --- |
| `npm test` | Vitest and Supertest run against an isolated temporary MongoDB replica set. |
| `npm run benchmark` | Runs the isolated [k6 workloads](BENCHMARKS.md). Install k6 first. |
| `npm run typecheck` | TypeScript checks the client, server, scripts and tests. |
| `npm run build` | Type-checks the project and builds the client and server into `dist/`. |
| `npm start` | Runs the built service with production settings. Use HTTPS for the dashboard cookie. |

## Try the workflow

1. Submit a fictional enquiry with a 10-digit Indian mobile number starting with 6–9. The form displays +91. Setup budget is an estimate from the visitor, and **Not sure yet** is a valid selection.
2. Send another message with the same email or phone. Refresh the inbox and search for the lead. Open **Activity → Previous enquiry** to compare the earlier message and budget.
3. Add a private note. Change **Status** to **Contacted**, then **Qualified**. Check the timestamps and the webhook result. Local delivery stays queued until a destination is configured.
4. Open **Daily summary → Today**. Use **Copy summary** for a breakdown without customer details, or select a nonzero count to inspect those leads. **Export CSV** downloads all matching pages. Earlier messages and private notes stay in the dashboard.
5. Choose **Operations** to see the next retry, the three most recent failures and the last successful report request.

## Part X. Automated operations

### X1 — SOP-07

18:30 team update

```text
Done: Deployed the Lekha enquiry form and LeadDesk inbox, verified duplicate and spam protection, tested webhook retries and daily reports | Blocked: none | Next: Review the first daily report against the inbox | Hours: 3
```

### X2 — A daily enquiry report

I’d automate the morning report so the team can plan follow-ups without passing around a CSV of customer details.

1. At 09:00 IST each day, a scheduled GitLab pipeline would run a small Node.js script.
2. The script would request `GET /api/cron/daily` with the secret header stored in a protected CI variable. It would check yesterday’s date in India and make sure the status and budget counts each add up to the total.
3. If the checks pass, it would email the team the date and counts, including days with zero enquiries. I’d use the report date to prevent duplicate emails on a retry.
4. I’d check unusual numbers in **Daily summary → Yesterday** and open the matching enquiries before deciding who needs a follow-up.
5. A failed job would alert me. If the email is missing by 09:15, I’d check the pipeline history and **Operations → Daily report** to see whether the request reached LeadDesk. I’d fix the failed step and rerun it that day.

### X3. Qualification and reporting

**What happens if the receiving service is down?** The [status change](server/store.ts) and the delivery record commit together. The [worker](server/delivery.ts) sends JSON to `WEBHOOK_URL` and retries after 1, 5 and 30 minutes. A restart leaves pending work in MongoDB. If the receiver saved a request but its reply was lost, the retry carries the same `Idempotency-Key` so the receiver can recognise it.

The hosted destination is LeadDesk’s own receipt endpoint. To see a failed delivery recover locally, run the following test. It sends a real POST to a temporary server, receives HTTP 401, advances the test clock by a minute and checks the successful HTTP 204 receipt.

```sh
npm test -- -t "delivers a real JSON POST" --reporter=verbose
```

**What does yesterday mean?** [GET /api/cron/daily](server/operations.ts) requires the `X-Cron-Secret` header set to `CRON_SECRET`. The report includes leads first received from midnight yesterday up to midnight today in India. Each lead appears once, under its current status and budget. A late status change can move a lead between groups without changing the total. Empty groups return zero.

The [operations guide](OPERATIONS.md) covers daily checks and recovery.

## How it works

The [form](site/EnquiryForm.tsx) and [API](server/routes.ts) share a [Zod schema](shared/leads.ts). The [store](server/store.ts) handles MongoDB queries and transactions.

- **Intake.** `POST /api/enquiries` validates all six fields. A filled honeypot gets a success response and saves nothing. The database counts five attempts per IP in a rolling hour, including invalid submissions and duplicates. Further attempts get HTTP 429 and a retry time.
- **Duplicates.** A transaction locks the normalized email and phone in a consistent order. A match on either within 24 hours of the last enquiry updates the lead and preserves its earlier message and budget. Status changes and notes leave that window alone. At exactly 24 hours a new lead is created. If the two identifiers match different active leads, the API returns 409 and changes neither.
- **Access.** `POST /api/login` uses [Passport Local](server/auth.ts) and salted scrypt to verify the configured administrator. The signed, HTTP-only session cookie expires after eight hours. Sessions live in MongoDB. Signing out destroys the session. Changing the admin credentials or signing secret invalidates existing cookies.
- **Inbox.** `GET /api/admin/leads` and `/api/admin/leads.csv` share search, budget, status and IST date filters. The [inbox](server/inbox.ts) shows newest first, 12 per page. A full Indian mobile number searches the indexed phone field. Shorter fragments match name, email or phone. The server streams CSV, escapes quotes and guards against spreadsheet formulas. The browser currently buffers the download.
- **Activity.** `PATCH /api/admin/leads/:id` records each real status transition and queues the qualification event in one transaction. The same lead path supports `GET /activity`, `POST /notes` and `GET /delivery`.
- **Reporting.** `GET /api/admin/overview` shows yesterday or today. Like the [daily endpoint](#x3-qualification-and-reporting), it counts leads first received in the selected India calendar day, grouped by current status and budget. Empty groups have zero counts.
- **Operations.** The protected [operations API](server/operations.ts) reads delivery state from MongoDB and checks the local worker. The server logs delivery attempts, generated reports, errors and requests taking at least 300 ms as JSON. The request ID links an HTTP response to a log entry. Request bodies, cookies and search terms stay out of these logs.

## Configuration and hosting

Local defaults require no setup. For overrides, copy [.env.example](.env.example) to `.env.local` for development or `.env` for production and restart. Keep credentials private.

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Production connection string with database name. Use an Atlas cluster or replica set with transactions. Leave blank locally for the managed development database. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Single dashboard login. Change these in the host settings and restart to rotate credentials. |
| `SESSION_SECRET` | Stable signing secret generated from at least 32 random bytes. |
| `CRON_SECRET` | Separate secret for the daily report header. |
| `WEBHOOK_URL` | The Render Blueprint resolves `/api/webhooks/qualified` against `RENDER_EXTERNAL_URL`. To use an external receiver, set a trusted absolute HTTPS URL instead. Local development also accepts localhost HTTP. Enabling delivery processes queued events. |
| `WEBHOOK_SECRET` | Render generates a separate bearer credential for the built-in receiver. This credential stays off external webhook requests. |
| `PORT`, `NODE_ENV`, `RENDER` | API port defaults to 3000. The launcher sets development mode. Render supplies the port and platform flag. |

To update the public site, run `npm run build:pages` and deploy only `dist/pages` to the Cloudflare Pages project `lekha` with `npx wrangler pages deploy dist/pages --project-name lekha --branch main`. The production form sends JSON without credentials. If a domain changes, update [the form](site/EnquiryForm.tsx), [Pages policy](site/public/_headers), [canonical link](site/index.html), dashboard links and [the API origin check](server/routes.ts) together. Local development proxies the form to the local API.

For Render, connect the repository as a Blueprint using [render.yaml](render.yaml). Allow the service to reach Atlas, enter a database URI with a database name, reviewer credentials and cron secret, and let Render generate the session and webhook secrets. Verify `/api/ready`, sign-in over HTTPS, distinct client IP limits and a synthetic qualification before sharing access. Send the reviewer credentials privately.

UptimeRobot checks the [hosted readiness endpoint](https://leaddesk-swdz.onrender.com/api/ready) every five minutes and sends email and mobile alerts. This is a readiness check. [Render Free services can sleep](https://render.com/docs/free), which can delay queued deliveries. Use an always-on instance when retry timing matters.

## Part 3. Login review

The sample route assumes a users collection. I kept this exercise separate from LeadDesk’s Passport implementation.

| Problem in the supplied handler | Fix |
| --- | --- |
| Missing bodies or invalid field types can fail before authentication. | Require bounded JSON and validate both fields. |
| Passing objects directly into a MongoDB filter allows query operators. | Accept only scalar strings and query by normalized email. |
| Untrimmed and inconsistently cased emails can miss valid records. | Use the same canonical email and unique index at registration and sign-in. |
| Direct password equality implies recoverable credentials and sends the password into the database query. | Store a unique salt and slow password hash per account, then verify in the application. |
| Returning the entire database document can expose credentials and internal fields. | Return only the success flag. |
| A raw user ID has no proof of authenticity if trusted as a credential. | Issue a fresh, signed, opaque session ID on successful login. |
| The cookie lacks explicit HttpOnly, Secure and SameSite protections. | Set all three and restrict its scope to the HTTPS host. |
| The handler shows no session expiry or revocation. | Enforce expiry server-side and destroy sessions on logout. |
| Echoing the email reflects personal input and the error assumes the password was wrong. | Give the same generic failure for an unknown email and an incorrect password. |
| A failed login returns HTTP 200. | Return 401 for invalid credentials. |
| No attempt limit is visible. | Apply a shared login quota before password verification. |
| No login CSRF protection is visible. | Require same-origin JSON and reject foreign origins. |
| Database failures have no defined response in this snippet. | Handle errors centrally and keep request bodies and credentials out of logs. |

### Corrected route

This example uses Express 5. I assume HTTPS behind a correctly configured proxy, an exact trusted browser origin, a shared rate limiter, a persistent session store with expiry, and a validated signing secret. Each user has a random 16-byte salt and a 64-byte scrypt digest, both stored as hex strings. Existing plaintext passwords need migration or reset. Protected routes must check the session and its deadline. Logout destroys it.

```js
import express from 'express'
import session from 'express-session'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'

const derive = promisify(scrypt)
const schema = z.object({
  email: z.string().trim().max(254).email().toLowerCase(),
  password: z.string().min(1).max(1024)
}).strict()
const fallback = { salt: randomBytes(16).toString('hex'), hash: randomBytes(64).toString('hex') }
const lifetime = 8 * 60 * 60 * 1000

export function installLogin(app, { users, store, secret, origin, limit }) {
  app.use(session({
    name: '__Host-session', store, secret, resave: false, saveUninitialized: false,
    cookie: { path: '/', secure: true, httpOnly: true, sameSite: 'strict', maxAge: lifetime }
  }))
  app.post('/api/login', limit, express.json({ limit: '8kb' }), async (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!req.secure || req.get('origin') !== origin || !req.is('application/json'))
      return res.sendStatus(403)
    const input = schema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Invalid login details' })

    const { email, password } = input.data
    const user = await users.findOne({ email }, { projection: { salt: 1, hash: 1 } })
    const { salt, hash } = user ?? fallback
    const actual = await derive(password, Buffer.from(salt, 'hex'), 64, {
      N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024
    })
    const expected = Buffer.from(hash, 'hex')
    if (expected.length !== actual.length || !timingSafeEqual(actual, expected) || !user)
      return res.status(401).json({ error: 'Incorrect email or password' })

    req.session.regenerate(err => {
      if (err) return next(err)
      req.session.userId = String(user._id)
      req.session.expiresAt = Date.now() + lifetime
      req.session.save(error => error ? next(error) : res.json({ ok: true }))
    })
  })
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.type === 'entity.parse.failed') return res.sendStatus(400)
    if (err.type === 'entity.too.large') return res.sendStatus(413)
    res.status(503).json({ error: 'Sign-in unavailable' })
  })
}
```

I used the [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html), [password storage recommendations](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [Express session API](https://expressjs.com/en/resources/middleware/session/) for this review.

## Part 4. Scaling LeadDesk

At 50,000 leads a day, intake averages 0.58 per second. The more immediate problem is searching 1.5 million records after a month. In my [local k6 run](BENCHMARKS.md) with one million leads, 20 concurrent inbox readers saw a p95 of 1,495 ms. Each request recomputed the same status counts.

I added compound indexes and shared count queries already in progress. That brought inbox p95 to 47 ms. A complete mobile number now uses the phone index and took 4 ms at p95. A partial email search still took 1,170 ms. That is the first query I’d fix with a substring search index. I’d also replace deep offsets with a creation time and ID cursor.

Twenty staff need individual accounts and protection against stale edits. I’d record who changed each lead, reject conflicting updates and monitor webhook queue age. Before sizing production, I’d replay mixed traffic bursts against the hosted database with a slow webhook receiver.

## With two more days

I’d spend the first day adding individual staff logins and recording who changed each lead. On the second day I’d test the substring index with real search patterns, benchmark larger exports and add a way to retry failed deliveries after checking the receiving tool.
