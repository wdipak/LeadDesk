# LeadDesk operations

Sign in to the [inbox](https://leaddesk-swdz.onrender.com/admin) and open **Operations**. It checks the database, delivery service and report history every 30 seconds while open. **Refresh** checks immediately. On phones, **Summary** opens the daily report and **CSV** exports the filtered list.

## Find an enquiry

The [Lekha form](https://lekha-7qd.pages.dev/#enquiry) sends each enquiry to LeadDesk. Select **Inbox** to clear filters, refresh the list and search by email or phone. A match within 24 hours updates the same lead. It keeps its original position in the inbox. Open **Activity → Previous enquiry** for the earlier message and budget.

## Check a qualification

Changing a lead to **Qualified** automatically sends its details to the configured destination. The hosted version records the receipt in LeadDesk itself. It sends no customer message. Open the lead and look under **Qualification webhook**.

| What you see | What to do |
| --- | --- |
| Delivered | The destination accepted the delivery. If an external tool is missing the record, ask its owner to check it. |
| Queued or Retry scheduled | Leave the status alone. After a failure, LeadDesk waits 1 minute, then 5 minutes, then 30 minutes between attempts. A sleeping service catches up when it wakes. |
| Destination not configured or Setup needed | Ask the operator to check the delivery address. Queued deliveries resume when enabled. |
| Failed after all attempts | Open **Operations → Recent failures**. Expand a failure to see the delivery ID, times and results. For the latest delivery on a specific lead, open that lead and choose **View 4 attempts**. |

**Recent failures** shows the last three failures. For **Access denied**, ask the operator to check the receiving account’s permissions. For a connection or service error, ask them to check the receiving service. Share the ID and time privately so they can check whether the delivery arrived. Changing away from **Qualified** and back sends a new delivery and can create duplicates.

## Check yesterday’s report

Open **Daily summary → Yesterday**. It counts each lead first received between two midnights in India, using its current status and budget. Choose a nonzero count to see the leads behind it. Zero is valid. **Copy summary** copies only the date and totals. If the browser blocks copying, select the displayed text and copy it manually.

**Operations → Daily report** shows the last time a reporting tool successfully requested yesterday’s totals. Opening the dashboard summary leaves that time unchanged. If an expected report is missing, check the totals in **Daily summary → Yesterday** and share the last request time with the operator. Ask them to check the reporting tool and retry the request.

## If the site stops responding

After a monitoring alert or an unavailable status, retry once after a minute. If it still fails, tell the operator the time, action and visible error. Keep customer details, passwords and secret links out of the team channel.
