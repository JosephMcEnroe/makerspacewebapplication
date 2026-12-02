# Equipment cancellations and refunds

## Rules

- Each unstarted purchased hour qualifies if it starts at least **24 elapsed hours** after confirmation. Exactly 24 hours qualifies. A booking can receive a partial refund. Cleanup time is not an extra purchased hour.
- The server allocates the actual USD payment across purchased hours, including the effects of discounts and tax. Saving an edit clears refund eligibility. Zero-dollar bookings and legacy bookings without verified paid amounts and payment references cannot produce a monetary refund.
- Staff-created equipment bookings use Stripe Checkout and follow the same refund rules as member bookings.
- Confirmation rechecks the signed preview and returns a fresh preview if it changed or expired. Cancellation marks the booking inactive and retains it in history. The slot is released and other blocks from the same payment stay active.

## Database prerequisites

Verify these fields in PostgreSQL. The app does not provision or backfill them.

| Table | Required fields |
| --- | --- |
| `machine_booking` | `booking_active`, `cancelled_at` (timestamp with time zone), `cancelled_by` (user reference), `paid_amount` (USD numeric), and `refund_eligible` (boolean, default false). |
| `payment` | `stripe_checkout_session_id` and `stripe_payment_intent_id`, alongside the original amount and legacy invoice reference. |
| `equipment_refund` | Identity primary key, unique booking reference, payment reference, nonnegative amount, status, and a unique nullable Stripe refund ID. |

## Processing and recovery

Cancellation and the approved refund record commit before the Stripe call. When a payment record exists, the refund starts as `queued` or `not_required`. The service locks by payment and uses a stable Stripe idempotency key and refund metadata. A repeated confirmation returns the existing cancellation outcome.

Refund webhooks and [scheduled recovery](../pages/api/cron/equipment-refunds.js) reconcile current Stripe state. Recovery checks up to ten `queued` or `pending` records per run. Failed, canceled, or action-required refunds need review. An unallocated manual Dashboard refund can block further automatic refunds for that payment. The original payment amount remains in the ledger.

## Smoke tests

| Scenario | Expected result |
| --- | --- |
| Eligible, late, and mixed hours | Full, zero-dollar, and partial previews match the purchased hours. |
| Abandoned or failed edit versus saved edit | Eligibility survives the abandoned or failed edit. A saved edit makes the booking non-refundable. |
| Staff cancellation and separate blocks | The staff actor is recorded, other blocks stay active, and the canceled slot is available again. |
| Duplicate confirmation or webhook delivery | One cancellation and at most one Stripe refund. |
| Interrupted or failed submission | Cancellation stays saved. Recovery reconciles queued or pending work, and failed refunds require review. |

Start with [refund calculation](../lib/equipmentRefundPolicy.js), [refund processing](../lib/equipmentRefundService.js), and the [Stripe test setup](Stripe_Testing_Developer_Reference.md).
