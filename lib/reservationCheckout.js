import { businessTime } from "./businessTime";
import { getCalendarMonthCount, getCalendarMonthSelection, isMonthlyPeriod, ROOM_BOOKING_ADVANCE_DAYS } from "./monthlyReservation";
import { countEquipmentReservationHours, hasReservationBuffer, isValidEquipmentReservation, isValidReservationPeriod, mergeAdjacentReservationPeriods } from "./reservationPeriods";
import { getPool } from "./db";
import { allocateCents, dollars } from "./equipmentRefundPolicy";
import { processEquipmentRefund } from "./equipmentRefundService";

export function validateCheckoutPeriods(type, periods, now = Date.now()) {
  if (!["rooms", "equipment"].includes(type) || !Array.isArray(periods) || !periods.length || periods.length > 21) throw new Error("Choose valid reservation times.");
  if (type === "rooms") {
    if (!getCalendarMonthSelection(periods) && (periods.length !== 1 || !isMonthlyPeriod(periods[0]))) throw new Error("Choose a valid one-to-twelve-month room rental.");
  } else if (periods.some(p => !(type === "equipment" ? isValidEquipmentReservation(type, p) : isValidReservationPeriod(type, p)))
    || (type === "equipment" ? !hasReservationBuffer(mergeAdjacentReservationPeriods(periods), 15) : !hasReservationBuffer(periods, 15))) {
    throw new Error(type === "rooms" ? "Choose a valid monthly room reservation." : "Choose valid machine reservation slots.");
  }
  const advance = type === "rooms" ? ROOM_BOOKING_ADVANCE_DAYS : 31;
  if (periods.some(p => !Number.isFinite(businessTime(p.start)) || !Number.isFinite(businessTime(p.end))
    || businessTime(p.start) <= now || businessTime(p.start) > now + advance * 86400000)) throw new Error(`Choose a future start within ${advance} days.`);
  const monthSelection = type === "rooms" ? getCalendarMonthSelection(periods) : null;
  const normalized = type === "equipment" ? mergeAdjacentReservationPeriods(periods)
    : monthSelection && !(periods.length === 1 && getCalendarMonthCount(periods[0].start, periods[0].end) > 1)
      ? monthSelection.periods : periods;
  return normalized.map(({ start, end }) => ({ start, end }));
}

export function bookingColumns(type) {
  return type === "rooms"
    ? { table: '"room_reservation"', id: "reservation_id", resource: "room_id", start: "start_date", end: "end_date", status: "AND (status IS NULL OR LOWER(status) NOT LIKE 'cancel%')" }
    : { table: '"machine_booking"', id: "booking_id", resource: "machine_id", start: "start_date_time", end: "end_date_time", status: "AND booking_active = true" };
}

export function reservationMetadata(type, resourceId, userId, periods) {
  return { purchase_type: "reservation", reservation_type: type, resource_id: String(resourceId), user_id: String(userId),
    period_count: String(periods.length), ...Object.fromEntries(periods.map((p, i) => [`period_${i}`, `${p.start}|${p.end}`])) };
}

export function decodeReservation(session) {
  const m = session.metadata;
  if (!m || m.purchase_type !== "reservation" || !["rooms", "equipment"].includes(m.reservation_type)
    || !/^\d+$/.test(m.resource_id) || !/^\d+$/.test(m.user_id) || !/^\d+$/.test(m.period_count)) throw new Error("Invalid reservation metadata.");
  const count = Number(m.period_count);
  if (count < 1 || count > (m.reservation_type === "rooms" ? 12 : 21)) throw new Error("Invalid reservation period count.");
  const periods = Array.from({ length: count }, (_, i) => {
    const [start, end] = (m[`period_${i}`] || "").split("|");
    return { start, end };
  });
  const monthSelection = m.reservation_type === "rooms" ? getCalendarMonthSelection(periods) : null;
  if (m.reservation_type === "rooms" && (!monthSelection || (periods.length > 1 && monthSelection.count !== count))) throw new Error("Invalid selected room months.");
  // A delayed webhook must still fulfill a valid payment after its rental start.
  const firstStart = Math.min(...periods.map(p => businessTime(p.start)));
  validateCheckoutPeriods(m.reservation_type, periods, firstStart - 1);
  const normalizedPeriods = m.reservation_type === "equipment" ? mergeAdjacentReservationPeriods(periods)
    : monthSelection && !(periods.length === 1 && getCalendarMonthCount(periods[0].start, periods[0].end) > 1)
      ? monthSelection.periods : periods;
  return { type: m.reservation_type, resourceId: Number(m.resource_id), userId: Number(m.user_id), periods: normalizedPeriods };
}

export async function fulfillReservation(session) {
  if (!["paid", "no_payment_required"].includes(session.payment_status)) return;
  const { type, resourceId, userId, periods } = decodeReservation(session);
  const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  if (type === "equipment" && (session.currency !== "usd" || (!paymentIntentId && session.amount_total !== 0) || !Number.isSafeInteger(session.amount_total) || session.amount_total < 0)) {
    throw new Error("Equipment fulfillment requires a verified USD payment");
  }
  const allocations = type === "equipment" ? allocateCents(session.amount_total,
    periods.map(period => countEquipmentReservationHours([period]))) : [];
  const c = bookingColumns(type);
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`reservation:${session.id}`]);
    // The ledger survives cancellations that delete machine bookings.
    const recorded = await client.query(
      `SELECT payment_id
      FROM "payment"
      WHERE stripe_invoice_id = $1`,
      [session.id]
    );

    const paymentId = recorded.rowCount
    ? recorded.rows[0].payment_id
    : (
        await client.query(
          `INSERT INTO "payment" (
            user_id, membership_id, amount, payment_date, payment_method,
            stripe_invoice_id, stripe_checkout_session_id, stripe_payment_intent_id
          )
          VALUES ($1, NULL, $2, NOW(), 'stripe', $3::text, $3::text, $4)
          RETURNING payment_id`,
          [userId, dollars(session.amount_total || 0), session.id, paymentIntentId || null]
        )
      ).rows[0].payment_id;
    // if (!recorded.rowCount) {
      
      //Temporarily hold to test equipment checkout for runtime bug
      // const existing = await client.query(`SELECT 1 FROM ${c.table} WHERE stripe_checkout_session_id = $1`, [session.id]);
      // if (!existing.rowCount) {
      //   // Holds and checkout-time availability races are intentionally deferred.
      //   for (const [index, p] of periods.entries()) {
      //     await client.query(`INSERT INTO ${c.table} (user_id, ${c.resource}, ${c.start}, ${c.end}, stripe_checkout_session_id${type === "rooms" ? ", status" : ", paid_amount, refund_eligible, booking_active"})
      //       VALUES ($1, $2, $3, $4, $5${type === "rooms" ? ", 'upcoming'" : ", $6, true, true"})`,
      //     [userId, resourceId, p.start, p.end, session.id, ...(type === "equipment" ? [dollars(allocations[index])] : [])]);
      //   }
      // }

      //Replacement of the old existing portion for runtime bug fix
      const existing = await client.query(
        `SELECT
            ${type === "equipment" ? "booking_id AS id, start_date_time, end_date_time, status" : "reservation_id AS id, NULL AS status"}
        FROM ${c.table}
        WHERE stripe_checkout_session_id = $1`,
        [session.id]
      );

      const pendingHolds = existing.rows.filter(
        row => row.status === "PENDING_PAYMENT"
      );

      const expiredHolds = existing.rows.filter(
        row => row.status === "EXPIRED"
      );

      const confirmedHolds = existing.rows.filter(
        row => row.status === "CONFIRMED"
      );

      const unexpectedHolds = existing.rows.filter(
        row => !["PENDING_PAYMENT", "EXPIRED", "CONFIRMED"].includes(row.status)
      );

      const matchedPeriods = new Set();
      const expiredBookingAllocations = expiredHolds.map((booking) => {
        const periodIndex = periods.findIndex(
          period =>
            new Date(period.start).getTime() === new Date(booking.start_date_time).getTime() &&
            new Date(period.end).getTime() === new Date(booking.end_date_time).getTime()
        );

        if (periodIndex === -1) {
          throw new Error("Could not match an expired booking to its payment allocation.");
        }

        if(matchedPeriods.has(periodIndex)) {
          throw new Error("Multiple expired bookings matched the same payment period.");
        }

        matchedPeriods.add(periodIndex);

        return {
          bookingId: booking.id,
          amount: dollars(allocations[periodIndex]),
        };
      });

      //safety check
      if(type === "equipment") {
        if(existing.rows.length !== periods.length) {
          throw new Error("Equipment hold count does not match checkout periods.");
        }

        const hasPending = pendingHolds.length > 0;
        const hasExpired = expiredHolds.length > 0;
        const hasConfirmed = confirmedHolds.length > 0;
        const hasUnexpected = unexpectedHolds.length > 0;

        if (
          hasUnexpected ||
          (hasPending && hasExpired) ||
          (hasConfirmed && (hasPending || hasExpired))
        ) {
          throw new Error("Equipment holds have inconsistent statuses.");
        }
      }

      if (type === "equipment" && pendingHolds.length === periods.length) {
        //Confirm the existing equipment holds instead of creating duplicates.
        for (const [index, p] of periods.entries()) {
          const updated = await client.query(
            `UPDATE "machine_booking"
             SET status = 'CONFIRMED',
                 paid_amount = $6,
                 refund_eligible = true,
                 booking_active = true
             WHERE stripe_checkout_session_id = $1
               AND machine_id = $2
               AND start_date_time = $3
               AND end_date_time = $4
               AND user_id = $5
               AND status = 'PENDING_PAYMENT'`,
              [session.id, resourceId, p.start, p.end, userId, dollars(allocations[index]),]
          );

          if(updated.rowCount !== 1) {
            throw new Error("Could not confirm the existing equipment payment hold.");
          }
        }
      } else if (!existing.rowCount && type === "equipment") {
        //A paid equipment checkout must have a hold created before payment.
        //Do not create a booking here if that hold is missing.

        throw new Error("Equipment payment hold not found for paid checkout.");
      } else if (!existing.rowCount) {
        for (const [index, p] of periods.entries()) {
          await client.query(
            `INSERT INTO ${c.table} (user_id, ${c.resource}, ${c.start}, ${c.end}, 
            stripe_checkout_session_id${type === "rooms" ? ", status" : ", paid_amount, refund_eligible, booking_active"}) 
            VALUES ($1, $2, $3, $4, $5${type === "rooms" ? ", 'upcoming'" : ", $6, true, true"})`,
            [userId, resourceId, p.start, p.end, session.id, ...(type === "equipment" ? [dollars(allocations[index])] : [])]
          );
        }
      }

      if (type === "equipment" && expiredHolds.length === periods.length) {
        for (const booking of expiredBookingAllocations) {
          const refund = await client.query(
            `INSERT INTO equipment_refund (booking_id, payment_id, amount, status)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (booking_id) DO NOTHING
            RETURNING refund_id`,
            [
              booking.bookingId,
              paymentId,
              booking.amount,
              cents(booking.amount) > 0 ? "queued" : "not_required",
            ]
          );
        }
      }
    // }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { 
    client.release(); 
  }

  if (type === "equipment") {
    const recoveryRefunds = await getPool().query(
      `SELECT r.refund_id
      FROM equipment_refund r
      JOIN payment p ON p.payment_id = r.payment_id
      WHERE p.stripe_checkout_session_id = $1
        AND r.status IN ('queued', 'pending')`,
      [session.id]
    );

    for(const refund of recoveryRefunds.rows) {
      await processEquipmentRefund(refund.refund_id);
    }
  }
}

export async function expireEquipmentReservation(session) {
  const { type } = decodeReservation(session);

  //Only equipment reservation use temporary payment holds.
  if(type !== "equipment") return;
  const client = await getPool().connect();

  try{
    await client.query("BEGIN");

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      [`reservation:${session.id}`]
    );

    const result = await client.query(
      `UPDATE "machine_booking"
       SET status = 'EXPIRED',
           booking_active = false,
           refund_eligible = false
       WHERE stripe_checkout_session_id = $1
         AND status = 'PENDING_PAYMENT'`,
      [session.id]
    );

    await client.query("COMMIT");

    console.log(
      `[reservation] Expired ${result.rowCount} unpaid equipment hold(s) for session ${session.id}`
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

}
