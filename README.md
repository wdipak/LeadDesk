# LeadDesk

When someone fills in the form on the Lekha website, their message goes to a private inbox. You can see who got in touch, what they need and when you last followed up.

[Enquiry form](https://lekha-7qd.pages.dev/#enquiry) · [Admin dashboard](https://leaddesk-swdz.onrender.com/admin) · [Operations guide](OPERATIONS.md) · [Speed tests](BENCHMARKS.md)

[GitLab](https://gitlab.com/wdipak/leaddesk) is the main repository. Render runs the app from its `main` branch. There’s also a [private copy on GitHub](https://github.com/wdipak/LeadDesk).

## Run it on your computer

Install Node.js 24 and npm. If you already have the code, open the project folder and start with `npm ci`.

```sh
git clone https://gitlab.com/wdipak/leaddesk.git
cd leaddesk
npm ci
npm run dev
```

The first run downloads MongoDB and sets up a local database. Keep the terminal open while you use the app.

1. Open the [local form](http://localhost:5174/#enquiry) and send a test enquiry.
2. Open the [local inbox](http://localhost:5173/admin). Use the email and password in `.local/dev.env`. LeadDesk creates this file for you.
3. Send another message with the same email or phone. Refresh the inbox and look under **Activity → Previous enquiry** to see the first message.

Press Ctrl+C to stop the app. Your local data stays in `.local/mongodb`. Run `npm test` to check the app with a separate, temporary database.

## How it works

**Sending an enquiry.** The [React form](site/EnquiryForm.tsx) and [Express server](server/routes.ts) both [check all six fields](shared/leads.ts). If a bot fills in the hidden field, LeadDesk skips the enquiry. Each IP address gets five attempts in any 60 minutes.

**Repeat messages.** If the email or phone matches a lead from the past 24 hours, [LeadDesk updates that lead](server/store.ts) and saves the earlier message and budget. The 24 hours start again with each enquiry. If the email matches one lead and the phone matches another, both stay unchanged.

**Managing leads.** One admin can sign in for eight hours. The [inbox](server/inbox.ts) shows the newest leads first. Search by name, email or phone, then filter by budget or status. **Export CSV** downloads every matching lead, including those on later pages. Each lead has private notes and a record of when its status changed.

**Marking a lead as Qualified.** LeadDesk automatically sends the lead’s details to `WEBHOOK_URL` as a JSON message. This is called a webhook. If delivery fails, the [delivery service](server/delivery.ts) waits 1 minute, then 5 minutes, then 30 minutes between tries. It reuses the delivery ID so the receiver can spot a repeat. The hosted app records the receipt itself.

**Yesterday’s totals.** A reporting tool can call [`GET /api/cron/daily`](server/operations.ts) with the `X-Cron-Secret` header. LeadDesk counts each lead first received yesterday in India, grouped by its current status and budget. The report runs when requested. See [Operations](OPERATIONS.md) for help with reports and deliveries.

## Settings

You can run the app locally without changing any settings. To use your own values, copy [.env.example](.env.example) to `.env.local`. For a live site, set these values on the host or in a private `.env` file. Keep passwords and secrets out of Git.

| Variable | What to enter |
| --- | --- |
| `MONGODB_URI` | A MongoDB connection string that includes the database name. Use a replica set or sharded cluster so related changes can be saved together. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The email and password for the dashboard. |
| `SESSION_SECRET` | A random value of at least 32 characters. LeadDesk uses it to check that the sign-in cookie hasn’t been changed. |
| `CRON_SECRET` | The value the reporting tool sends in `X-Cron-Secret`. Use a different value from the password and session secret. |
| `WEBHOOK_URL` | The HTTPS address that receives qualified leads. Locally you can use HTTP on localhost or leave this blank to keep deliveries waiting. |
| `WEBHOOK_SECRET` | A separate secret for the built-in receiver. Render creates it for you. |
| `PORT`, `NODE_ENV` | The server uses port 3000 by default. `npm run dev` sets the app to development mode. |

## How the live site runs

`npm run build` checks the TypeScript code and builds both sites. [Render](render.yaml) runs `npm start` for the dashboard and API. On Render, LeadDesk uses `RENDER_EXTERNAL_URL` to turn `/api/webhooks/qualified` into a full address. Cloudflare Pages serves the public form from `dist/pages`.

## Scaling to 50,000 leads a day and 20 staff

**I’d expect search to slow down first.** At 50,000 new leads a day, we’d have 1.5 million leads in a month.

Say I remember only part of a customer’s email address. LeadDesk may have to check every lead to find a match. In [tests on my computer](BENCHMARKS.md) with a million leads, that search took about a second. Looking up a full phone number took just a few milliseconds.

I’d build a search index, like the index at the back of a book. It would help LeadDesk jump straight to likely matches. I’d then repeat the test with 20 people searching at once.

I’d also give each person their own login so we can see who changed a lead. If two people edit the same lead, I’d ask the second person to review the first person’s changes before saving. That way, nobody loses their work by mistake.

## With two more days

I kept this version focused on one business and one inbox. My next goal would be to let a second business set up LeadDesk and start taking enquiries without a developer.

### Day one — Let a business set up its own inbox

I’d give each business a private space and move Lekha into the first one. Owners could invite managers and sales staff, add a logo, choose budget ranges and preview their form on a phone. They could share a link or put the form on their website. Each lead would show which form and campaign brought them in.

I’d send the same phone number to two businesses. Each should get its own lead. I’d update one lead and check that the other stays unchanged. Each team should only see its own records in searches, downloads and reports.

### Day two — Follow a lead through to a sale

I’d let each team choose the stages on its sales board. Staff would take turns getting new leads and start each morning with a list of people to call. Managers could pass overdue calls to someone else, see how quickly the team replies and check which campaigns lead to sales.

When a lead changes hands, AI could sum up the earlier messages and draft a reply for the next person to review. I’d test this by handing over an overdue call, marking the lead **Won** and checking that the right campaign gets credit for exactly one sale.
