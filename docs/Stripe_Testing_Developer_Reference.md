# Stripe testing for developers

## Run locally

Use a Stripe sandbox and preferably an isolated test database. If local and deployed webhooks share a test database, a competing handler can fulfill a payment before your local server does.

1. Set `APP_URL=http://localhost:3000` and the sandbox `STRIPE_SECRET_KEY` in local `.env.local`.
2. Open a PowerShell terminal and start the Stripe CLI listener.

   ```powershell
   stripe login
   $events = @(
     'checkout.session.completed',
     'checkout.session.async_payment_succeeded',
     'checkout.session.expired',
     'invoice.paid',
     'customer.subscription.updated',
     'customer.subscription.deleted',
     'refund.created',
     'refund.updated',
     'refund.failed'
   ) -join ','
   stripe listen --events "$events" --forward-to 'http://localhost:3000/api/stripe-webhook'
   ```

3. Set local `STRIPE_WEBHOOK_SECRET` to the listener's signing secret. The deployed endpoint has a different signing secret. Keep the listener running and restart `npm run dev` after changing the file.
4. Start a fresh Checkout session in the app. Existing sessions retain their original return URL. Use test card `4242 4242 4242 4242` with a future expiry and test CVC.

## What to verify

- **Equipment:** Complete a new payment and check the booking and ledger amount. Test an abandoned Checkout and confirm expiration releases the hold.
- **Refunds:** Use the [refund smoke tests](EQUIPMENT_REFUNDS.md#smoke-tests). Compare the app status and amount with Stripe. Use controlled test data for exact cutoff and rounding checks.
- **Regressions:** Verify monthly studio Checkout, direct hourly rooms, memberships and day passes, and the admin financial report. Replay a payment webhook and confirm it does not duplicate bookings or ledger rows.

## Troubleshooting and deployment

- **Webhook HTTP 400:** Check the active listener or endpoint signing secret. Check for shell environment variables overriding `.env.local`, then restart the app.
- **Webhook HTTP 200 with unexpected app state:** Check the event type, Checkout Session ID, payment status, and server logs. Confirm the expected booking and payment directly.
- **Refund recovery on Vercel:** Set the deployed `APP_URL`, Stripe keys for the same environment, and a server-only `CRON_SECRET`, then redeploy. The [Vercel config](../vercel.json) schedules daily recovery at 08:00 UTC. The endpoint expects `Authorization: Bearer <CRON_SECRET>`. The Vercel schedule does not run under `npm run dev`.

Run `npm test -- --run` for repository tests. Verify real webhook delivery and scheduled recovery separately in a deployed test environment.

Start with the [webhook handler](../pages/api/stripe-webhook.js), [checkout notes](RESERVATION_CHECKOUT.md), and [recovery endpoint](../pages/api/cron/equipment-refunds.js).
