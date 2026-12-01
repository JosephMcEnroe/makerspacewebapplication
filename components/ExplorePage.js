import MembershipRequiredDialog from "./MembershipRequiredDialog";
import Head from "next/head";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { useAuthContext } from "@/context/AuthContext";
import ResourceCard from "./ReservationProductCard";

import WeeklyAvailability from "./WeeklyAvailability";
import MonthlyAvailability from "./MonthlyAvailability";
import ClassDetailsModal from "./ClassDetailsModal";
import WaiverRequiredDialog from "./WaiverRequiredDialog";
import { isMonthlyStudioResource } from "@/lib/resourceGroups";

import styles from "./ExplorePage.module.css";

export default function ExplorePage({
  title,
  intro,
  bookingWindow,
  resourceType,
  items,
}) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuthContext();
  const needsMembership = !!user?.id && user.membershipActive !== true;
  const [showMembershipPrompt, setShowMembershipPrompt] = useState(false);
  // Reservations need a signed waiver (the reservation APIs enforce this too)
  const needsWaiver = user?.waiverSigned === false;
  const [showWaiverPrompt, setShowWaiverPrompt] = useState(false);
  const [selectedResource, setSelectedResource] = useState(() => {
    const requestedResourceId = String(router.query.resourceId || "");
    const item = items.find((candidate) => !candidate.unavailable && (
      String(candidate.resourceId) === requestedResourceId
      || candidate.alternatives?.some((alternative) => String(alternative.resourceId) === requestedResourceId)
    ));
    return item && requestedResourceId ? { ...item, initialResourceId: requestedResourceId } : item || null;
  });
  const [bookingError, setBookingError] = useState("");
  const [checkoutCancelMessage, setCheckoutCancelMessage] = useState("");
  const [checkoutCancelError, setCheckoutCancelError] = useState("");
  const [checkoutCancelLoading, setCheckoutCancelLoading] = useState(false);

  useEffect(() => {
    if (resourceType !== "equipment" || router.query.canceled !== "true") return;
    const sessionId = router.query.session_id;
    if (typeof sessionId !== "string" || !sessionId.startsWith("cs_")) {
      setCheckoutCancelMessage("Checkout canceled. We couldn't verify the checkout session, so please check your reservations.");
      return;
    }

    let cancelled = false;
    const releasePendingCheckout = async () => {
      setCheckoutCancelLoading(true);
      setCheckoutCancelMessage("");
      setCheckoutCancelError("");
      try {
        const csrfResponse = await fetch("/api/auth/csrf");
        const csrfData = await csrfResponse.json();
        if (!csrfResponse.ok || !csrfData.csrfToken) throw new Error("Could not verify this request. Please refresh and try again.");

        const response = await fetch("/api/reservations/cancel-checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-csrf-token": csrfData.csrfToken },
          body: JSON.stringify({ session_id: sessionId }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || result.error || "We couldn't release the pending reservation.");
        if (!cancelled) setCheckoutCancelMessage(result.message || "Checkout canceled. The pending time slot has been released.");
      } catch (error) {
        if (!cancelled) setCheckoutCancelError(error.message || "We couldn't verify the canceled checkout. Please check your reservations.");
      } finally {
        if (!cancelled) setCheckoutCancelLoading(false);
      }
    };
    releasePendingCheckout();
    return () => { cancelled = true; };
  }, [resourceType, router.query.canceled, router.query.session_id]);
  const available = items.filter((item) => !item.unavailable);
  const unavailable = items.filter((item) => item.unavailable);

  const confirmReservation = async (periods, bookingResource = selectedResource) => {
    if (!user?.id) throw new Error("Please sign in before making a reservation.");
    setBookingError("");

    if (resourceType === "classes") {
      let classCsrfResponse;
      try {
        classCsrfResponse = await fetch("/api/auth/csrf");
      } catch {
        throw new Error("Could not connect to the reservation service. Please try again.");
      }
      const classCsrfData = await classCsrfResponse.json();
      if (!classCsrfResponse.ok || !classCsrfData.csrfToken) {
        throw new Error("Could not verify the reservation request. Please try again.");
      }
      let classResponse;
      try {
        classResponse = await fetch("/api/reservations/class", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-csrf-token": classCsrfData.csrfToken },
          body: JSON.stringify({ resourceId: selectedResource.resourceId }),
        });
      } catch {
        throw new Error("Could not connect to the reservation service. Please try again.");
      }
      let classResult;
      try {
        classResult = await classResponse.json();
      } catch {
        throw new Error("The reservation service returned an invalid response.");
      }
      if (classResult.code === "MEMBERSHIP_REQUIRED") { setShowMembershipPrompt(true); return; }
      if (!classResponse.ok) throw new Error(classResult.error || "Could not reserve this class.");
      setSelectedResource(null);
      setBookingError("");
      await router.replace({ pathname: "/reservations", query: { type: resourceType, reservationId: [classResult.reservationId] } });
      return;
    }

    let csrfResponse;
    try {
      csrfResponse = await fetch("/api/auth/csrf");
    } catch {
      throw new Error("Could not connect to the reservation service. Please try again.");
    }
    let csrfData;
    try {
      csrfData = await csrfResponse.json();
    } catch {
      throw new Error("Could not verify the reservation request. Please try again.");
    }
    if (!csrfResponse.ok || !csrfData.csrfToken) {
      throw new Error("Could not verify the reservation request. Please try again.");
    }

    const startsAndEnds = resourceType === "rooms" && isMonthlyStudioResource(selectedResource || {})
      ? periods.map(({ start, end }) => ({ start, end }))
      : periods.map(({ date, startMinute, endDate: endDateKey, endMinute }) => {
        const wallTime = (day, minute) => day + 'T' + String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0') + ':00';
        return { start: wallTime(date, startMinute), end: wallTime(endDateKey, endMinute) };
      });
    let response;
    try {
      response = await fetch("/api/reservations/create", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfData.csrfToken },
        body: JSON.stringify({ type: resourceType, resourceId: bookingResource.resourceId, periods: startsAndEnds }),
      });
    } catch {
      throw new Error("Could not connect to the reservation service. Please try again.");
    }
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error("The reservation service returned an invalid response.");
    }
    if (result.code === "MEMBERSHIP_REQUIRED") { setShowMembershipPrompt(true); return; }
    if (!response.ok) throw new Error(result.error || "Could not create the reservation.");
    if (resourceType === "rooms" && isMonthlyStudioResource(bookingResource || {}) && !result.url) {
      throw new Error("Checkout did not return a redirect URL. Please try again.");
    }

    if (resourceType === "rooms" && result.url) {
      window.location.assign(result.url);
      return;
    }
    if (resourceType === "rooms") {
      setSelectedResource(null);
      await router.replace({ pathname: "/reservations", query: { type: resourceType, reservationId: result.reservationIds || [] } });
      return;
    }
    if (!result.url) throw new Error("Checkout did not return a redirect URL.");
    window.location.assign(result.url);
  };

  const isMonthlyStudio = resourceType === "rooms" && isMonthlyStudioResource(selectedResource || {});
  const Availability = isMonthlyStudio ? MonthlyAvailability : WeeklyAvailability;
  return (
    <div className={styles.page}>
      <Head>
        <title>{title} - The Crafty Studio</title>
        <meta name="description" content={intro} />
      </Head>

      <header className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.intro}>{intro}</p>
        <p className={styles.bookingWindow}>{bookingWindow}</p>
      </header>

      {router.query.canceled === "true" && resourceType === "equipment" && (
        <p role={checkoutCancelError ? "alert" : "status"}>
          {checkoutCancelLoading ? "Verifying canceled checkout and releasing the time slot…" : checkoutCancelError || checkoutCancelMessage || "Checkout canceled."}
        </p>
      )}
      {bookingError && <p role="alert">{bookingError}</p>}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Available for Reservation</h2>
        {available.length > 0 ? (
          <>
            <div className={styles.grid}>
              {available.map((item) => (
                <ResourceCard
                  key={item.id ?? item.name}
                  {...item}
                  onSelect={() => {
                    setBookingError("");
                    if (authLoading) return;
                    if (!user?.id) { router.push("/login"); return; }
                    if (needsMembership) { setShowMembershipPrompt(true); return; }
                    setSelectedResource(item);
                  }}
                />
              ))}
            </div>
            <p className={styles.countNote}>
              {available.length} {available.length === 1 ? "option" : "options"} open for booking
            </p>
          </>
        ) : (
          <p className={styles.emptyText}>Nothing available right now — check back soon.</p>
        )}
      </section>

      {unavailable.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            Currently Unavailable{" "}
            <span className={styles.sectionHint}>(not currently bookable)</span>
          </h2>
          <div className={styles.grid}>
            {unavailable.map((item) => <ResourceCard key={item.id ?? item.name} {...item} />)}
          </div>
        </section>
      )}

      {selectedResource && !authLoading && !needsMembership && !showMembershipPrompt && resourceType === "classes" && (
        <ClassDetailsModal
          classItem={selectedResource}
          onClose={() => setSelectedResource(null)}
          onReserve={() => {
            if (!needsWaiver) return confirmReservation();
            setSelectedResource(null);
            setShowWaiverPrompt(true);
          }}
        />
      )}

      {/* Rooms/equipment: ask for the waiver instead of opening the booking screen */}
      {!authLoading && !needsMembership && !showMembershipPrompt && (showWaiverPrompt || (selectedResource && resourceType !== "classes" && needsWaiver)) && (
        <WaiverRequiredDialog
          onClose={() => {
            setShowWaiverPrompt(false);
            setSelectedResource(null);
          }}
        />
      )}

      {!authLoading && (showMembershipPrompt || (selectedResource && needsMembership)) && <MembershipRequiredDialog onClose={() => { setShowMembershipPrompt(false); setSelectedResource(null); }} />}

      {selectedResource && !authLoading && !needsMembership && !showMembershipPrompt && resourceType !== "classes" && !needsWaiver && (
        <Availability
          showPricing={!!user?.id}
          confirmLabel={isMonthlyStudio ? "Continue to payment" : resourceType === "classes" ? "Confirm Reservation" : "Create Reservation"}
          resource={selectedResource}
          type={resourceType}
          initialDate={selectedResource.scheduledDate || undefined}
          unavailableIntervals={selectedResource.unavailableIntervals}
          initialResourceId={selectedResource.initialResourceId}
          onClose={() => setSelectedResource(null)}
          onConfirm={confirmReservation}
        />
      )}
    </div>
  );
}
