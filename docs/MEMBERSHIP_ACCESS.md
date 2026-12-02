# Membership and booking access

## Self-service and staff

- Creating or changing a room, studio, equipment, or class reservation requires an active membership or valid day pass at request time. Members can book beyond their current paid period within the normal booking window.
- Eligibility requires a stored status of `ACTIVE` and a current membership period. Status matching ignores case and surrounding spaces. Missing dates are open-ended. Invalid dates deny access. A date-only end includes that whole day in `America/New_York`. A timestamp end is exclusive.
- Ineligible requests return HTTP 403 with `MEMBERSHIP_REQUIRED`. The booking UI reads `user.membershipActive` from `/api/auth/checkC`. The server checks membership independently before the waiver check on self-service creation.
- Staff can book for inactive members. Expired members can still view or cancel existing reservations and purchase membership. Expiration after Checkout starts does not prevent fulfillment of a completed payment.

## RFID check-in

Every tap checks current membership independently. Equipment and studio taps also require a current matching reservation. Staff-created bookings do not bypass these checks.

Look for entrance decisions in `check_in_history`, equipment decisions in `machine_usage`, and studio decisions in `room_usage`.

Start with [membership eligibility](../lib/membershipEligibility.js), [self-service booking](../pages/api/reservations/create.js), [staff booking](../pages/api/staff/reservations/index.js), and [RFID resource checks](../lib/rfidAccess.js).
