import { getPool, query } from "@/lib/db";

export class machineBookingRepository {
    async findAllMachineBooking() {
        const { rows } = await query(
            `SELECT booking_id, machine_id, start_date_time,
                end_date_time, user_id
         FROM "machine_booking" WHERE booking_active = true`
        );
        return rows;
    }

    async findUserBooking(userId) {
        const { rows } = await query(
            `SELECT b.user_id, b.booking_id, b.machine_id, b.start_date_time,
                b.end_date_time, b.booking_active, b.cancelled_at, b.refund_eligible, b.paid_amount,
                r.amount AS refund_amount, r.status AS refund_status, m.name AS machine_name
         FROM "machine_booking" b
         LEFT JOIN "machine" m ON m.machine_id = b.machine_id
         LEFT JOIN equipment_refund r ON r.booking_id = b.booking_id
         WHERE b.user_id = $1
         ORDER BY b.start_date_time DESC`,
            [userId]
        );

        return rows;
    }

    async findPendingCheckoutByBookingId({ bookingId, userId }) {
        const { rows } = await query(
            `SELECT booking_id, status, stripe_checkout_session_id
             FROM "machine_booking"
             WHERE booking_id = $1 AND user_id = $2
             LIMIT 1`,
            [Number(bookingId), Number(userId)]
        );
        return rows[0] || null;
    }


    async attachCheckoutSession({ sessionId, bookingIds }) {
        const { rowCount } = await query(
            `UPDATE "machine_booking"
             SET stripe_checkout_session_id = $1
             WHERE booking_id = ANY($2::int[])
               AND status = 'PENDING_PAYMENT'
               AND stripe_checkout_session_id IS NULL`,
            [sessionId, bookingIds.map(Number)]
        );
        return rowCount;
    }


    async expirePendingBookingsByIds({ bookingIds }) {
        const { rowCount } = await query(
            `UPDATE "machine_booking"
             SET status = 'EXPIRED',
                 booking_active = false,
                 refund_eligible = false
             WHERE booking_id = ANY($1::int[])
               AND status = 'PENDING_PAYMENT'`,
            [bookingIds.map(Number)]
        );
        return rowCount;
    }


    async expirePendingCheckout({ sessionId, userId }) {
        const client = await getPool().connect();
        try {
            await client.query("BEGIN");
            const result = await client.query(
                `UPDATE "machine_booking"
                 SET status = 'EXPIRED',
                     booking_active = false,
                     refund_eligible = false
                 WHERE stripe_checkout_session_id = $1
                   AND user_id = $2
                   AND status = 'PENDING_PAYMENT'
                 RETURNING booking_id`,
                [sessionId, Number(userId)]
            );
            await client.query("COMMIT");
            return result.rowCount;
        } catch (error) {
            await client.query("ROLLBACK");
            throw error;
        } finally {
            client.release();
        }
    }


    async createMachineBooking(booking) {
        const { rows } = await query(`
            INSERT INTO "machine_booking" (
                machine_id,
                start_date_time,
                end_date_time,
                user_id, refund_eligible, booking_active
            )
            VALUES ($1, $2, $3, $4, false, true)
            RETURNING booking_id, machine_id, start_date_time,
                      end_date_time, user_id
        `, [
            booking.machine_id,
            booking.start_date_time,
            booking.end_date_time,
            booking.user_id
        ]);
        return rows[0];
    }
}
export default machineBookingRepository;
