# LeadDesk

LeadDesk collects enquiries from the Lekha website in a private inbox. Search by name, email or phone, filter by budget and status, add notes, and export matching leads as CSV.

[Enquiry form](https://lekha-7qd.pages.dev/#enquiry) · [Admin dashboard](https://leaddesk-swdz.onrender.com/admin) · [Operations guide](OPERATIONS.md) · [Benchmarks](BENCHMARKS.md)

The primary repository is on [GitLab](https://gitlab.com/wdipak/leaddesk). Render deploys from its `main` branch. The [GitHub copy](https://github.com/wdipak/LeadDesk) shares the same commit history.

## Run locally

Use Node.js 24 and npm. If you cloned from GitHub, start with `npm ci` in the project folder. The first run downloads MongoDB and starts a local replica set.

```sh
git clone https://gitlab.com/wdipak/leaddesk.git
cd leaddesk
npm ci
npm run dev
```

Open the [enquiry form](http://localhost:5174/#enquiry) and [dashboard](http://localhost:5173/admin). Sign in with the credentials generated in `.local/dev.env`. Local data persists in `.local/mongodb`.

Run `npm test` to check validation, duplicate handling, rate limits, authentication, exports, webhook retries and daily reports against a temporary database.

## How it works

- **Enquiries** — The [React form](site/EnquiryForm.tsx) and [Express API](server/routes.ts) share [validation rules](shared/leads.ts). A honeypot catches bots. Each IP gets five submission attempts per rolling hour.
- **Duplicates** — If the email or phone matches an enquiry from the past 24 hours, [LeadDesk updates the lead](server/store.ts) and keeps the previous message and budget. If the two identifiers match different leads, the API returns `409` and leaves both unchanged.
- **Inbox** — A single administrator signs in with an eight-hour session stored in MongoDB. The [inbox and CSV export](server/inbox.ts) share filters. The inbox shows the newest leads first and records each status change with a timestamp.
- **Qualification** — Moving a lead to **Qualified** queues a JSON POST to `WEBHOOK_URL`. The [worker](server/delivery.ts) retries after 1, 5 and 30 minutes using the same event ID. The hosted app sends these events to its own receiver. Local events stay queued until a destination is configured.
- **Daily report** — [`GET /api/cron/daily`](server/operations.ts) requires the `X-Cron-Secret` header. On request, it counts leads first received yesterday in India, grouped by current status and budget. **Operations** shows the last successful request and recent delivery failures.

## Configuration

Local development works without an environment file. To override defaults, copy [.env.example](.env.example) to `.env.local`. For production, set the variables on the host or use a private `.env` file.

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string with a database name. Transactions require a replica set or sharded cluster. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Dashboard sign-in credentials. |
| `SESSION_SECRET` | Random signing secret of at least 32 characters. |
| `CRON_SECRET` | Secret sent in the daily report header. Use distinct values for the password and both secrets. |
| `WEBHOOK_URL` | HTTPS destination for qualified leads. Development also accepts HTTP on localhost. |
| `WEBHOOK_SECRET` | Separate secret for the built-in Render receiver. The blueprint generates it automatically. |
| `PORT`, `NODE_ENV` | The API defaults to port 3000. The development launcher sets development mode. |

## Deployment

Run `npm run build` to type-check and build the app. [Render](render.yaml) runs `npm start` to serve the dashboard and API over HTTPS. When Render sets `RENDER=true`, LeadDesk uses `RENDER_EXTERNAL_URL` to resolve `/api/webhooks/qualified`. Cloudflare Pages serves the public form from `dist/pages`.

## Scaling to 50,000 leads a day and 20 staff

I’d address partial searches first. At 50,000 leads a day, the inbox grows by 1.5 million records every 30 days, even though intake averages just 0.58 leads per second.

In [two local runs](BENCHMARKS.md) with one million leads, the first inbox page took 49–80 ms at p95 with 20 concurrent readers. Even with a single reader, partial email searches took 1.03–1.06 seconds at p95. A full mobile number uses an index, while a fragment can require scanning the entire collection. I’d test a substring index and replace deep page offsets with a cursor based on creation time and lead ID.

With 20 staff, I’d give each person an account, record who changed each lead and reject edits based on stale data. I’d also test traffic bursts against the hosted database and monitor the oldest pending webhook during receiver outages.

## With two more days

I kept this release focused on one business and one inbox. My two-day goal would be for a second business to set up LeadDesk, publish a form and run its sales pipeline without a developer.

### Day one — Let a business onboard itself

I’d give each business a private workspace, migrate Lekha into the first one and let owners invite managers and sales reps. Owners could brand a form, choose budget ranges, preview it on mobile and publish it as a hosted link or website embed. Each enquiry would carry the form and campaign it came from.

I’d test isolation by submitting the same phone number to two businesses. Each should get its own lead. A repeat enquiry should update only the right workspace, and neither team should see the other’s records in search, exports or reports.

### Day two — Take a lead from first contact to a sale

I’d add a pipeline board with configurable stages and distribute new leads among reps in rotation. Each rep would start the day with a list of callbacks due. Managers could reassign overdue leads and compare response times and conversion rates by campaign.

For handoffs, I’d use AI to summarize the enquiry history and draft a reply for the next rep to review. I’d test the full flow by reassigning an overdue lead, marking it **Won** after the follow-up and checking that the right campaign gets credit for exactly one sale.
