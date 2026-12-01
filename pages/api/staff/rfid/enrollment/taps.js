import { query } from "@/lib/db";
import { requireStaffApi } from "@/lib/staffAuth";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Use GET" });
  }

  try {
    if (!(await requireStaffApi(req, res))) return;
    const { rows } = await query(
      `SELECT tap_id::text, card_id, to_char(tapped_at, 'YYYY-MM-DD HH24:MI:SS') AS tapped_at
       FROM public.card_assignment_taps AS tap
       WHERE tap.claimed_at IS NULL
         AND tap.tapped_at BETWEEN
             (statement_timestamp() AT TIME ZONE 'America/New_York') - interval '10 minutes'
             AND (statement_timestamp() AT TIME ZONE 'America/New_York')
         AND NOT EXISTS (
             SELECT 1 FROM public.membership WHERE lower(rfid_id) = tap.card_id
         )
       ORDER BY tap.tapped_at DESC, tap.tap_id DESC
       LIMIT 20`
    );
    return res.status(200).json({ taps: rows });
  } catch (error) {
    console.error("Could not load RFID enrollment taps:", error.code);
    return res.status(500).json({ error: "Could not load recent card taps." });
  }
}
