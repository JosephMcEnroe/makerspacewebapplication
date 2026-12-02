# Reservation checkout

## Booking paths

| Booking | Backend behavior |
| --- | --- |
| Hourly room | Saves directly to PostgreSQL. A room-level transaction lock protects the overlap check and insert. No Stripe payment is collected. |
| Class | Enrolls directly. The server locks the class row and checks whether it is upcoming, whether the member is already enrolled, and whether a spot is available. |
| Equipment | Creates temporary `PENDING_PAYMENT` rows before opening Stripe Checkout. A machine-level lock protects the overlap check. Consecutive hours are merged, and cleanup time is not billed separately. |
| Monthly studio | Checks availability and charges upfront for one to twelve calendar months. The webhook creates the reservations after payment. There is no temporary studio hold, so concurrent sessions can select overlapping months. |

Staff use the same paid flows for equipment and studios. The selected member owns the payment and booking. The staff return page checks the session against the initiating staff account.

## Pricing and database setup

- Equipment needs an active fixed, one-time USD hourly price. Match `machine.stripe_machine_id` to Stripe product metadata `equipment_id`. Multiple machines can share a rate key while retaining separate availability.
- Studios need an active fixed monthly rate. Match `room.stripe_room_id` to Stripe product metadata `room_id`. A one-time price or a fixed recurring price with a one-month interval can supply the rate. The rental itself is a one-time purchase.
- The database needs a nullable `payment.membership_id` and the Stripe Checkout Session and PaymentIntent fields. See the [refund schema notes](EQUIPMENT_REFUNDS.md#database-prerequisites). The reservation migration previously referenced by this guide is absent from the repo. Verify the target schema with the database owner.
- See [Stripe testing](Stripe_Testing_Developer_Reference.md) for environment values and webhook events.

## Confirmation and recovery

The return page polls for fulfillment. A signed webhook confirms equipment holds or inserts studio reservations and records the payment. A valid zero-dollar Checkout also fulfills. A per-session PostgreSQL lock serializes fulfillment and the ledger row is reused on replay.

Equipment Checkout setup failures attempt to release pending holds. A Stripe expiration event releases unpaid holds. If payment arrives after all matching holds expired, fulfillment keeps the slots released and records refund work.

Paid studio edits must preserve the purchased month count. Saving an equipment edit clears refund eligibility. See [equipment refunds](EQUIPMENT_REFUNDS.md) for cancellation behavior.

Start with [booking and holds](../lib/reservationBookingCheckout.js), [fulfillment](../lib/reservationCheckout.js), and [reservation edits](../pages/api/reservations/update.js).
