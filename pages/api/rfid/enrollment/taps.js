import { query } from "@/lib/db";
import { authenticateReader } from "@/lib/rfidAccess";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Use POST" });
  }
  if (!authenticateReader(req, res)) return;

  const input = req.body?.card_id;
  const cardId = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (!cardId || [...cardId].length > 64 || cardId.includes("\0")) {
    return res.status(400).json({ error: "Provide a card ID of 1 to 64 characters." });
  }

  try {
    await query("INSERT INTO public.card_assignment_taps (card_id) VALUES ($1)", [cardId]);
    return res.status(201).json({ ok: true });
  } catch (error) {
    console.error("Could not record RFID enrollment tap:", error.code);
    return res.status(500).json({ error: "Could not record the tap." });
  }
}
