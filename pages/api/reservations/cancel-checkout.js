import { getSessionUser } from "@/lib/session";
import { verifyCsrfToken } from "@/lib/csrf";
import { getStripe } from "@/lib/stripeCatalog";
import { machineBookingRepository } from "@/Data_Access_Layer/machineBookingRepository";

const bookings = new machineBookingRepository();

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const user = await getSessionUser(req);
  if (!user) return res.status(401).json({ error: "Sign in to manage this checkout." });
  if (!verifyCsrfToken(req)) return res.status(403).json({ error: "Invalid or missing CSRF token." });

  const { booking_id: bookingId } = req.body || {};
  if (!/^\d+$/.test(String(bookingId || ""))) {
    return res.status(400).json({ error: "Invalid booking ID." });
  }

  try {
    const booking = await bookings.findPendingCheckoutByBookingId({ bookingId, userId: user.user_id });
    if (!booking) return res.status(404).json({ error: "Booking not found." });
    if (booking.status === "EXPIRED") {
      return res.status(200).json({ status: "expired", releasedCount: 0, message: "Checkout has already expired. The time slot is released." });
    }
    if (booking.status !== "PENDING_PAYMENT" || !booking.stripe_checkout_session_id) {
      return res.status(409).json({ error: "This booking is not an unpaid pending checkout." });
    }
    const sessionId = booking.stripe_checkout_session_id;
    const stripe = getStripe();
    let session = await stripe.checkout.sessions.retrieve(sessionId);
    const metadata = session.metadata || {};

    // Only a member's equipment checkout may be released through this endpoint.
    if (metadata.purchase_type !== "reservation"
      || metadata.reservation_type !== "equipment"
      || metadata.staff_user_id
      || metadata.user_id !== String(user.user_id)) {
      return res.status(404).json({ error: "Checkout not found." });
    }

    // Never release a booking if Stripe indicates payment has completed.
    if (session.payment_status === "paid" || session.status === "complete") {
      return res.status(409).json({ status: "paid", message: "This checkout was paid. Your reservation was not released." });
    }

    if (session.status === "open") {
      // Stripe can change the session state between retrieval and expiration.
      // If expiration races with another state change, re-check the session
      // rather than assuming the booking is safe to release.
      try {
        await stripe.checkout.sessions.expire(sessionId);
      } catch (expireError) {
        console.warn("Checkout session expiration request:", expireError.message);
      }
      session = await stripe.checkout.sessions.retrieve(sessionId);
    }

    if (session.status !== "expired" || session.payment_status === "paid") {
      return res.status(409).json({ error: "Checkout could not safely be canceled. Please check your reservations." });
    }

    const releasedCount = await bookings.expirePendingCheckout({ sessionId, userId: user.user_id });
    return res.status(200).json({
      status: "expired",
      releasedCount,
      message: releasedCount > 0
        ? "Checkout canceled and the pending time slot was released."
        : "Checkout has expired. No pending booking needed to be released.",
    });
  } catch (error) {
    console.error("Cancel abandoned reservation checkout:", error);
    return res.status(500).json({ error: "Could not safely cancel this checkout. Please try again." });
  }
}
