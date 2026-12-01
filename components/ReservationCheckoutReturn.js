
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Head from "next/head";
import styles from "@/styles/ReservationCheckoutReturn.module.css";

export default function ReservationCheckoutReturn({ staff = false }) {
  const router = useRouter();
  const statusEndpoint = staff
    ? "/api/staff/reservations/checkout-status"
    : "/api/reservations/checkout-status";

  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [autoCheckStopped, setAutoCheckStopped] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;

    let canceled = false;
    let timer;
    let attempts = 0;

    const MAX_ATTEMPTS = 20;
    const RETRY_DELAY = 3000;

    setAutoCheckStopped(false);

    function scheduleRetry() {
      if (canceled) return;

      if (attempts < MAX_ATTEMPTS) {
        timer = setTimeout(poll, RETRY_DELAY);
      } else {
        setAutoCheckStopped(true);
      }
    }

    async function poll() {
      if (canceled) return;

      attempts++;

      try {
        const response = await fetch(
          `${statusEndpoint}?session_id=${encodeURIComponent(
            router.query.session_id || ""
          )}`
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "Could not load reservation status.");
        }

        if (canceled) return;

        setResult(data);
        setError("");

        // Continue polling only while the reservation is processing.
        if (data.status === "processing") {
          scheduleRetry();
        }
      } catch (err) {
        if (canceled) return;

        setError(err.message || "Could not load reservation status.");

        // Retry temporary errors instead of stopping immediately.
        scheduleRetry();
      }
    }

    poll();

    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [
    router.isReady,
    router.query.session_id,
    retry,
    statusEndpoint,
  ]);

  const confirmed = !error && result?.status === "confirmed";

  const title = error
    ? "Unable to check reservation"
    : confirmed
    ? staff
      ? "Reservation confirmed"
      : "You're booked!"
    : result?.status === "expired"
    ? "Checkout expired"
    : result?.status === "unpaid"
    ? "Complete your payment"
    : staff
    ? "Processing"
    : "Confirming your reservation";

  return (
    <main className={styles.page}>
      <Head>
        <title>{title} | The Crafty Studio</title>
      </Head>

      <section className={styles.card} aria-labelledby="checkout-title">
        <div
          className={`${styles.icon} ${confirmed ? styles.confirmed : ""}`}
          aria-hidden="true"
        >
          {confirmed ? (
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m5 12 4 4L19 6" />
            </svg>
          ) : (
            <span>!</span>
          )}
        </div>

        <p className={styles.eyebrow}>Reservation checkout</p>

        <h1 id="checkout-title" className={styles.title}>
          {title}
        </h1>

        {error ? (
          <p className={styles.message} role="alert">
            {error}
          </p>
        ) : (
          <p className={styles.message} role="status">
            {confirmed
              ? "Payment received. Your reservation is confirmed and ready to view."
              : result?.status === "expired"
              ? "Checkout expired. No reservation was created."
              : result?.status === "unpaid"
              ? "Payment has not completed. Your reservation is not confirmed."
              : "Your payment is being processed. Reservation confirmation may take a moment."}
          </p>
        )}

        {autoCheckStopped && !confirmed && (
          <p className={styles.note} role="status">
            Automatic status checking has stopped. You can manually refresh
            your reservation status below.
          </p>
        )}

        <div className={styles.actions}>
          {result?.checkoutUrl && (
            <a className={styles.secondaryButton} href={result.checkoutUrl}>
              Continue payment
            </a>
          )}

          <Link
            className={styles.primaryButton}
            href={
              staff
                ? confirmed
                  ? `/members/${result.memberId}`
                  : "/staff/reservations/new"
                : {
                    pathname: "/reservations",
                    query: result
                      ? {
                          type: result.type,
                          reservationId: result.reservationIds,
                        }
                      : {},
                  }
            }
          >
            {staff
              ? confirmed
                ? "View member record"
                : "Back to staff reservations"
              : "View reservations"}{" "}
            <span aria-hidden="true">→</span>
          </Link>

          {!confirmed && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setRetry((n) => n + 1)}
            >
              Refresh status
            </button>
          )}
        </div>

        {confirmed && (
          <>
            {result.type === "equipment" &&
              result.reservationTimes?.length > 0 && (
                <ul className={styles.note}>
                  {result.reservationTimes.map((period, index) => (
                    <li key={`${period.start}-${index}`}>
                      Machine reservation: {period.time} (15 minutes reserved
                      at the end for staff cleanup).
                    </li>
                  ))}
                </ul>
              )}

            {!staff && (
              <p className={styles.note}>
                You can review your booked times and manage your reservations
                from your account.
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
