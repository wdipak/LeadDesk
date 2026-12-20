# LeadDesk operations

Sign in to the [dashboard](https://leaddesk-swdz.onrender.com/admin). Open **Operations** to see whether the database and delivery service are working. The panel checks again every 30 seconds while it’s open. Use **Refresh** to check now.

## I can’t find an enquiry

Select **Inbox** to clear the filters. Refresh the list and search by email or phone. If someone uses the same email or phone within 24 hours, their new message replaces the one on the lead. The lead stays in its original place in the inbox. Open **Activity → Previous enquiry** to read the earlier message.

## Did the qualified lead go through?

When you mark a lead **Qualified**, LeadDesk sends its details to the address set up by your admin. The hosted version sends the details back to LeadDesk and records a receipt. The customer doesn’t get a message.

Open the lead and look under **Qualification webhook**.

| What you see | What to do |
| --- | --- |
| Delivered | The receiving service accepted the details. If you can’t find them there, ask its owner to check the time shown on the lead. |
| Queued or Retry scheduled | Leave the status alone. After a failed try, LeadDesk waits 1 minute, then 5 minutes, then 30 minutes between tries. If the server goes to sleep, it catches up when it wakes. |
| No webhook address yet or Setup needed | Ask your admin to check the address. LeadDesk will send waiting deliveries once the address is set up. |
| Failed after all attempts | Open **Operations → Recent failures**. Select a delivery to see its ID, times and results. You can also open the lead and select **View 4 attempts**. |

**Recent failures** shows the last three failed deliveries. For **Access denied**, ask your admin to check whether LeadDesk has permission to send. For a connection error, ask them to check whether the receiving service is online.

Check whether the details arrived before trying again. Changing the status away from **Qualified** and back sends a new delivery. The receiver could get the same lead twice.

## How do I check yesterday’s numbers?

Open **Daily summary → Yesterday**. On a phone, choose **Summary**. You’ll see leads that first came in yesterday, from midnight to midnight in India. The totals use each lead’s current status and budget. For example, if you qualified a lead today that arrived yesterday, it counts as **Qualified** in yesterday’s report.

Select any count above zero to see the leads behind it. **Copy summary** copies the date and totals without customer details. If copying is blocked, select the text and copy it yourself.

**Operations → Daily report** shows the last successful request from a reporting tool. Opening the dashboard doesn’t request a report. If you see **No requests yet** or **Older report** when you expected a new one, ask your admin to check when the tool last ran and whether its request succeeded.

## The site won’t open

Try again in a minute. If it still fails, tell your admin when it happened, what you tried and what the error said. Keep passwords, private links and customer details out of shared messages.
