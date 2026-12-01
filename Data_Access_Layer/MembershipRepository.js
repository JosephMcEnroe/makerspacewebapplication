import { getPool, query } from "@/lib/db";

export class membershipRepositry {
    async findAllMembership() {
        const { rows } = await query(
            `SELECT membership_id, user_id, role_of_membership, period_start_date, period_end_date, rfid_id, status
             FROM "membership"
             ORDER BY membership_id`
        );
        return rows;
    }

    async findUserMembership(userId) {
        const { rows } = await query(
            `SELECT membership_id, user_id, role_of_membership, period_start_date, period_end_date, rfid_id, status, stripe_subscription_id, auto_renew
             FROM "membership"
             WHERE user_id = $1`,
            [userId]
        );
        return rows[0] || null;
    }

    //Returns true if the user is an active member
    async isActiveMember(userId) {
        const { rows } = await query(
            `SELECT EXISTS (
                SELECT 1
                FROM "membership"
                WHERE user_id = $1
                  AND UPPER(TRIM(status::text)) = 'ACTIVE'
             ) AS is_member`,
            [userId]
        );
        return rows[0]?.is_member === true;
    }

    //Marks the user's membership ACTIVE for the given period (used by the Stripe webhook).
    //Creates the membership row if the user somehow doesn't have one yet.
    //autoRenew should be TRUE for monthly subscriptions and FALSE for day passes.
    async activateMembership(userId, periodStartDate, periodEndDate, stripeSubscriptionId = null, autoRenew = true) {
        const updated = await query(
            `UPDATE "membership"
             SET status = 'ACTIVE',
                 period_start_date = $2,
                 period_end_date = $3,
                 auto_renew = $5,
                 stripe_subscription_id = COALESCE($4, stripe_subscription_id)
             WHERE user_id = $1
             RETURNING membership_id, user_id, status, period_start_date, period_end_date, stripe_subscription_id, auto_renew`,
            [userId, periodStartDate, periodEndDate, stripeSubscriptionId, autoRenew]
        );
        if (updated.rows[0]) return updated.rows[0];

        const inserted = await query(
            `INSERT INTO "membership" (user_id, role_of_membership, period_start_date, period_end_date, rfid_id, status, stripe_subscription_id, auto_renew)
             VALUES ($1, 'MEMBER', $2, $3, NULL, 'ACTIVE', $4, $5)
             RETURNING membership_id, user_id, status, period_start_date, period_end_date, stripe_subscription_id, auto_renew`,
            [userId, periodStartDate, periodEndDate, stripeSubscriptionId, autoRenew]
        );
        return inserted.rows[0] || null;
    }

    //Updates the auto_renew flag for the user's membership
    async updateAutoRenew(userId, autoRenew) {
        const { rows } = await query(
            `UPDATE "membership"
             SET auto_renew = $2
             WHERE user_id = $1
             RETURNING membership_id, user_id, auto_renew, status`,
            [userId, autoRenew]
        );
        return rows[0] || null;
    }

    //Marks the user's membership is inactive
    async deactivateMembership(userId) {
        const { rows } = await query(
            `UPDATE "membership"
             SET status = 'INACTIVE',
                 auto_renew = FALSE
             WHERE user_id = $1
             RETURNING membership_id, user_id, status, auto_renew`,
            [userId]
        );
        return rows[0] || null;
    }

    //Staff update of a user's membership; creates the row if they don't have one yet
    async saveMembershipForUser(userId, membership) {
        const params = [
            userId,
            membership.role_of_membership,
            membership.period_start_date,
            membership.period_end_date,
            membership.status
        ];
        const updated = await query(
            `UPDATE "membership"
             SET role_of_membership = $2,
                 period_start_date = $3,
                 period_end_date = $4,
                 status = $5
             WHERE user_id = $1
             RETURNING membership_id, user_id, role_of_membership, period_start_date, period_end_date, rfid_id, status`,
            params
        );
        if (updated.rows[0]) return updated.rows[0];

        const inserted = await query(
            `INSERT INTO "membership" (user_id, role_of_membership, period_start_date, period_end_date, status)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING membership_id, user_id, role_of_membership, period_start_date, period_end_date, rfid_id, status`,
            params
        );
        return inserted.rows[0] || null;
    }

    async assignRfidFromTap(userId, tapId) {
        const client = await getPool().connect();
        try {
            await client.query("BEGIN");
            const tap = await client.query(
                `UPDATE public.card_assignment_taps
                 SET claimed_at = statement_timestamp() AT TIME ZONE 'America/New_York'
                 WHERE tap_id = $1 AND claimed_at IS NULL
                   AND tapped_at BETWEEN
                       (statement_timestamp() AT TIME ZONE 'America/New_York') - interval '10 minutes'
                       AND (statement_timestamp() AT TIME ZONE 'America/New_York')
                 RETURNING card_id`,
                [tapId]
            );
            if (!tap.rows.length) {
                await client.query("ROLLBACK");
                return null;
            }
            const result = await client.query(
                `UPDATE public.membership
                 SET rfid_id = $2
                 WHERE user_id = $1 AND NOT EXISTS (
                     SELECT 1 FROM public.membership WHERE lower(rfid_id) = $2
                 )
                 RETURNING membership_id, user_id, role_of_membership, period_start_date, period_end_date, rfid_id, status`,
                [userId, tap.rows[0].card_id]
            );
            await client.query(result.rows.length ? "COMMIT" : "ROLLBACK");
            return result.rows[0] || null;
        } catch (error) {
            await client.query("ROLLBACK");
            throw error;
        } finally {
            client.release();
        }
    }

    //Staff assigns (or clears) the RFID card on an existing membership
    async updateRfidForUser(userId, rfidId) {
        const { rows } = await query(
            `UPDATE "membership"
             SET rfid_id = $2
             WHERE user_id = $1
             RETURNING membership_id, user_id, role_of_membership, period_start_date, period_end_date, rfid_id, status`,
            [userId, rfidId]
        );
        return rows[0] || null;
    }

    async createMembership(membership) {
        const { rows } = await query(
            `INSERT INTO "membership" (
                user_id,
                role_of_membership,
                period_start_date,
                period_end_date,
                rfid_id,
                status
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING membership_id, user_id, role_of_membership, period_start_date, period_end_date, rfid_id, status`,
            [
                membership.user_id,
                membership.role_of_membership,
                membership.period_start_date,
                membership.period_end_date,
                membership.rfid_id,
                membership.status
            ]
        );
        return rows[0];
    }

    async updateMembership(membershipId, membership) {
        const { rows } = await query(
            `UPDATE "membership"
             SET user_id = $2,
                 role_of_membership = $3,
                 period_start_date = $4,
                 period_end_date = $5,
                 rfid_id = $6,
                 status = $7
             WHERE membership_id = $1
             RETURNING membership_id, user_id, cost`,
            [
                membershipId,
                membership.user_id,
                membership.role_of_membership,
                membership.period_start_date,
                membership.period_end_date,
                membership.rfid_id,
                membership.status
            ]
        );
        return rows[0] || null;
    }

    async deleteMembership(membershipId) {
        const { rowCount } = await query(
            `DELETE FROM "membership"
             WHERE membership_id = $1`,
            [membershipId]
        );
        return rowCount > 0;
    }
}
export default membershipRepositry;
