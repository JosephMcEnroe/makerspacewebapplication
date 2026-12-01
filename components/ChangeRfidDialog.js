import { useEffect, useRef, useState } from "react";
import { staffRequest } from "@/lib/staffApi";
import styles from "@/styles/StaffPages.module.css";

// Staff/admin modal for replacing (or clearing) a member's RFID card
export default function ChangeRfidDialog({ memberId, memberName, currentRfid, onClose, onSaved }) {
  const [rfid, setRfid] = useState(currentRfid ?? "");
  const [manualEntry, setManualEntry] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [taps, setTaps] = useState([]);
  const [selectedTap, setSelectedTap] = useState(null);
  const [tapError, setTapError] = useState("");
  const [loadingTaps, setLoadingTaps] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const dialog = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; element.close(); };
  }, []);

  useEffect(() => {
    if (manualEntry) {
      input.current?.focus();
      input.current?.select();
    }
  }, [manualEntry]);

  useEffect(() => {
    const controller = new AbortController();
    let timer;

    async function refreshTaps() {
      try {
        const response = await fetch("/api/staff/rfid/enrollment/taps", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Could not load recent card taps.");
        const result = await response.json();
        if (controller.signal.aborted) return;
        setTaps(result.taps);
        setTapError("");
      } catch {
        if (!controller.signal.aborted) setTapError("Could not load recent card taps. Retrying…");
      } finally {
        if (!controller.signal.aborted) {
          setLoadingTaps(false);
          timer = setTimeout(refreshTaps, 3000);
        }
      }
    }

    refreshTaps();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [refreshVersion]);

  const canSave = !busy && (selectedTap !== null || (manualEntry && rfid.trim() !== (currentRfid ?? "")));

  async function save(event) {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError("");
    try {
      const result = await staffRequest(`/api/staff/members/${memberId}`, "PATCH", {
        rfid: selectedTap ? { tap_id: selectedTap.tap_id } : { rfid_id: rfid },
      });
      onSaved(result.membership.rfid_id);
    } catch (err) {
      setError(err.message);
      setBusy(false);
      if (selectedTap && err.status === 409) {
        setSelectedTap(null);
        setRefreshVersion(version => version + 1);
      }
    }
  }

  return (
    <dialog ref={dialog} className={styles.modal} aria-labelledby="change-rfid-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <form onSubmit={save}>
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}>Member access</span>
            <h2 id="change-rfid-title" className={styles.modalTitle}>Change RFID card</h2>
          </div>
          <button type="button" className={styles.modalClose} aria-label="Close" disabled={busy} onClick={onClose}>×</button>
        </header>
        <div className={styles.modalBody}>
          <p className={styles.modalText}>
            Tap a card at the enrollment reader and select it below to assign it to {memberName}.
          </p>
          <fieldset className={styles.tapFieldset} disabled={busy}>
            <legend>Recent card taps</legend>
            {tapError && <p role="status">{tapError}</p>}
            {loadingTaps && <p role="status">Loading recent card taps…</p>}
            {!loadingTaps && !tapError && !taps.length && <p>Waiting for a card tap.</p>}
            <div className={styles.tapList}>
              {(selectedTap && !taps.some(tap => tap.tap_id === selectedTap.tap_id)
              ? [selectedTap, ...taps] : taps).map(tap => (
                <label key={tap.tap_id} className={styles.tapRow}>
                  <input type="radio" name="enrollment-tap" checked={selectedTap?.tap_id === tap.tap_id}
                    onChange={() => {
                      setSelectedTap(tap);
                      setManualEntry(false);
                    }} />
                  <span className={styles.tapDetails}>
                    <span className={styles.tapCardId}>{tap.card_id}</span>
                    <span>{tap.tapped_at} ET</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className={styles.manualEntry}>
            {manualEntry ? (
              <label className={styles.field}>
                RFID card number
                <input ref={input} className={styles.input} value={rfid}
                  onChange={(event) => setRfid(event.target.value)}
                  placeholder="Enter the card ID" maxLength={64} autoComplete="off" disabled={busy} />
                {currentRfid && <span>Clear the card ID to remove the current card.</span>}
              </label>
            ) : (
              <button type="button" className={styles.manualEntryButton} disabled={busy}
                onClick={() => {
                  setSelectedTap(null);
                  setManualEntry(true);
                }}>
                or enter manually
              </button>
            )}
          </div>
          {error && <p className={styles.error} role="alert" style={{ marginTop: "1rem", marginBottom: 0 }}>{error}</p>}
        </div>
        <footer className={styles.modalFooter}>
          <button type="button" className={styles.secondaryBtn} disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className={styles.primaryBtn} disabled={!canSave}>
            {busy ? "Saving…" : "Save RFID"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
