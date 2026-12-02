import { useState } from "react";
import { useAuthContext } from "@/context/AuthContext";
import styles from "./WaiverCard.module.css";

export default function WaiverCard({ initiallySigned }) {
  const { user, setUser } = useAuthContext();
  const [signed, setSigned] = useState(initiallySigned);
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [hasOpenedPDF, setHasOpenedPDF] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const csrfResponse = await fetch("/api/auth/csrf");
      const { csrfToken } = await csrfResponse.json();
      const response = await fetch("/api/account/waiver", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
        body: JSON.stringify({ agreed, signature }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save your waiver.");
      setSigned(true);
      // Hides the "complete your waiver" banner
      if (user) setUser({ ...user, waiverSigned: true });
    } catch (err) {
      setError(err.message || "Could not save your waiver.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id="waiver" className={styles.card} aria-labelledby="waiver-title">
      <div className={styles.header}>
        <h2 id="waiver-title" className={styles.cardTitle}>Liability Waiver</h2>
        <span className={signed ? styles.statusSigned : styles.statusPending}>
          {signed ? "Completed" : "Not completed"}
        </span>
      </div>

      {signed ? (
        <p className={styles.signedText}>
          Thanks! Your waiver is on file. Contact staff if you need to make changes.
        </p>
      ) : (
        <form onSubmit={handleSubmit}>
          <p className={styles.intro}>
            You need to complete{" "}
            <a
              className={styles.waiverLink}
              href="/waiver/Waiver.pdf"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="this waiver (PDF, opens in a new tab)"
              onClick={() => setHasOpenedPDF(true)}
            >
              this waiver
            </a>{" "}
            before using the studio.
          </p>

          <label className={styles.checkboxRow}>
            <input type="checkbox" checked={agreed} disabled={!hasOpenedPDF} onChange={(event) => setAgreed(event.target.checked)} />
            I have read and agree to the liability waiver.
          </label>

          <label htmlFor="waiverSignature" className={styles.label}>Type your full name to sign</label>
          <input
            id="waiverSignature"
            className={styles.input}
            value={signature}
            onChange={(event) => setSignature(event.target.value)}
            autoComplete="name"
            maxLength={120}
            required
          />

          {error && <p className={styles.error} role="alert">{error}</p>}

          <button type="submit" className={styles.signBtn} disabled={!agreed || !signature.trim() || saving}>
            {saving ? "Saving…" : "Sign Waiver"}
          </button>
        </form>
      )}
    </section>
  );
}
