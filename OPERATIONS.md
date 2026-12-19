# LeadDesk operations

## Check the system

Open **Dashboard → Operations**. The panel refreshes every 30 seconds while open. Use **Refresh** to check immediately.

- **Healthy** means the database and delivery worker are responding and no failed or retrying deliveries were found. Check the daily report separately.
- **Setup needed** means delivery is off. Ask the operator to confirm the destination.
- **Retry pending** shows the next attempt. Retries are part of the pending count.
- **Needs attention** means a check failed or a delivery ran out of retries. Give the operator the displayed status and time.
- If status is unavailable, try again in a minute. A missing check does not mean zero failures.

## When someone submits an enquiry

Open **Dashboard** and refresh the inbox. A repeat email or phone number within 24 hours updates the existing lead. Open the lead and expand **Activity → Previous enquiry** to read the earlier message. The inbox date stays at the first submission. Private notes stay with the lead.

## When you mark a lead Qualified

The default Render setup sends a request to LeadDesk’s own receiver and records the first receipt. Delivered confirms that round trip. No external CRM is connected unless the operator changes the destination. Open the lead and check **Qualification webhook**.

| What you see | What to do |
| --- | --- |
| Delivered | The other tool accepted the request. If the record is missing there, ask its owner to check processing. |
| Queued or Retry scheduled | Leave the status alone. LeadDesk retries after 1, 5 and 30 minutes. A sleeping service catches up once it wakes. |
| Destination not configured | Ask the operator to confirm the correct destination before enabling it. Waiting leads will be sent there. |
| Failed after all attempts | Open the attempt history. Give the operator the lead reference and attempt times privately so they can check the receiving tool before resending. |

Changing the status away from Qualified and back creates another delivery. Avoid doing this to fix a failure. **Daily summary** shows pending and failed deliveries across all dates.

## Each morning

Open **Daily summary → Yesterday**. It covers midnight to midnight in India. Each lead is counted once using its first enquiry date and its current status and budget. Choose a count to inspect those leads. Select **Today** to check new activity.

## If the dashboard stops responding

On a monitoring alert, open the site and retry once after a minute. If it still fails, send the operator the time, the action you tried and any visible error. Keep passwords, customer messages and secret links out of the team channel.
