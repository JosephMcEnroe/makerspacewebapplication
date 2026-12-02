# Stripe testing developer reference

Detailed instructions retained from sections 10 and 11 of the client guide. The current card-only flow uses the seven events listed in section 8; the async-success handler is optional future support.

10 Local Stripe testing
This section is for the developer testing a local server. Use test keys, fresh test purchases, and the same Stripe test account throughout. Keep the CLI listener running while testing. Never replace a live production signing secret with a local listener secret.
Local configuration
In makerspacewebapplication/.env.local set APP_URL=http://localhost:3000, use the test STRIPE_SECRET_KEY, and set STRIPE_WEBHOOK_SECRET to the whsec_ value printed by the current CLI listener. The Dashboard endpoint and CLI listener have different signing secrets. Restart npm run dev after changing the file. Existing Checkout sessions keep their original return URL; create a new session after changing APP_URL.
Forward the required events
Install the Stripe CLI using the official instructions, run stripe login, and use the following PowerShell commands. Keep quotes around the event list and forwarding URL. The event array avoids one long command line.
stripe login
$events = @(
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "invoice.paid",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "refund.created",
  "refund.updated",
  "refund.failed"
) -join ","
stripe listen --events "$events" --forward-to "http://localhost:3000/api/stripe-webhook"
If local and deployed code share the same test database, an older Vercel webhook can fulfill a purchase before localhost and omit the new refund fields. Use an isolated local test database, or temporarily disable only the competing test-mode destination and restore it after testing. Do not disable a live destination.
Start purchases from http://localhost:3000/equipment. A new unedited paid booking outside 24 hours should have a refund preview; a successful webhook should save its paid amount and payment reference. A 200 alone does not repair older records. For signature errors, check the current CLI whsec_ value, restart Next.js, and check for shell environment variables overriding .env.local.
Stripe CLI setup
11 Deployment recovery and acceptance testing
Vercel configuration
Set APP_URL to the deployed origin, STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET for the intended Stripe environment, and a random server-only CRON_SECRET. Keep all secrets out of source control and browser code. Redeploy after changing Vercel environment variables.
The committed vercel.json schedules /api/cron/equipment-refunds daily at 08:00 UTC. Its Authorization header must be Bearer followed by CRON_SECRET. Cancellation normally attempts the refund immediately. Scheduled recovery reconciles queued/pending refunds after interrupted submissions; it does not undo a cancellation when the provider fails. The schedule runs on Vercel, not automatically under npm run dev.
Daily recovery processes a bounded batch. Monitor queued/pending work and processing errors; increase scheduling frequency on an appropriate hosting plan if the backlog requires it. Failed/action-required refunds need investigation and are not automatically replaced with another refund.
Test before enabling live sales
1. Make a fresh equipment purchase more than 24 hours away; confirm a matching app booking and refund amount, then cancel and verify one Stripe refund.
2. Test an hour inside 24 hours and a block spanning the cutoff; confirm the $0 or partial preview before cancellation.
3. Buy separated blocks in one Checkout and cancel one card; verify the other remains active and released capacity is available to another member.
4. Save an equipment edit, then cancel; verify it is non-refundable. Leaving the editor without saving must preserve eligibility.
5. Cancel from the staff member-management screen; verify the same policy and retained cancelled history.
6. Test duplicate confirmation and repeated webhook delivery; there must be at most one refund for a cancellation.
7. Inspect a controlled pending/failed refund and recovery run. Verify member/staff status, webhook delivery, and Vercel logs.
8. Verify memberships, day passes, room bookings, and financial reports still behave correctly. Reports should show refunds separately from the original collected payment.
Use Stripe test card 4242 4242 4242 4242 with a future expiry and test CVC. Verify exact 24-hour, daylight-saving, and rounding boundaries with controlled test data; use comfortably separated times for routine frontend checks. Apple Pay requires a supported configured device and Checkout environment.
Stripe refund test scenarios
Further reading
Stripe refunds
Stripe event setup

For the complete equipment acceptance matrix and database prerequisites, see makerspacewebapplication/EQUIPMENT_REFUNDS.md.
