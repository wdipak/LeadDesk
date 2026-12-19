# LeadDesk operations

Sign in to the [inbox](https://leaddesk-swdz.onrender.com/admin) and open **Operations**. It checks the database, delivery service and report history every 30 seconds while open. **Refresh** checks immediately.

## Find an enquiry

The [Lekha form](https://lekha-7qd.pages.dev/#enquiry) sends each enquiry to LeadDesk. Select **Inbox** to clear filters, refresh the list and search by email or phone. A match within 24 hours updates the same lead. It keeps its original position in the inbox. Open **Activity → Previous enquiry** for the earlier message and budget.

## Check a qualification

Changing a lead to **Qualified** automatically sends its details to the configured destination. The hosted version records the receipt in LeadDesk itself. It sends no customer message. Open the lead and look under **Qualification webhook**.

| What you see | What to do |
| --- | --- |
| Delivered | The destination accepted the delivery. If an external tool is missing the record, ask its owner to check it. |
| Queued or Retry scheduled | Leave the status alone. After a failure, LeadDesk waits 1 minute, then 5 minutes, then 30 minutes between attempts. A sleeping service catches up when it wakes. |
| Destination not configured or Setup needed | Ask the operator to check the delivery address. Queued deliveries resume when enabled. |
| Failed after all attempts | Expand **View 4 attempts**. Share the delivery ID and attempt times privately with the operator so they can check the destination before resending. |

Changing away from **Qualified** and back sends a new delivery. Avoid doing this to retry. **Operations** counts retries as pending. If it says **Needs attention**, share the failed check and time with the operator.

## Check yesterday’s report

Open **Daily summary → Yesterday**. It counts each lead first received between two midnights in India, using its current status and budget. Choose a nonzero count to see the leads behind it. Zero is valid.

The report runs when a reporting tool requests it. **Operations → Daily report** shows the last successful request. Opening the summary does not run the automation.

## If the site stops responding

After a monitoring alert or an unavailable status, retry once after a minute. If it still fails, tell the operator the time, action and visible error. Keep customer details, passwords and secret links out of the team channel.
