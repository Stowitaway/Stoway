import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { localizedText } from "../data/listings";
import { supabase } from "../lib/supabaseClient";
import { pseudonym } from "../lib/displayName";
import { formatDate, formatMoney } from "../lib/bookings";
import BookingStatusBadge from "../components/BookingStatusBadge";
import { useLanguage } from "../i18n/LanguageContext";
import { Button } from "../design-system/components/core/Button";
import { IconButton } from "../design-system/components/core/IconButton";
import { EmptyState } from "../design-system/components/overlays/EmptyState";

// Incoming booking requests. The renter stays under a random display name
// until the host accepts; accepting shares both real names and the exact
// address, and opens a chat.
function BookingRequests({ onOpenChat }) {
  const { t, locale } = useLanguage();
  const { user } = useAuth();
  const [bookings, setBookings] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from("bookings")
      .select("*")
      .eq("host_id", user.id)
      .order("created_at", { ascending: false });
    if (loadError) setError(loadError.message);
    setBookings(data ?? []);
  }, [user.id]);

  useEffect(() => {
    load();
  }, [load]);

  const respond = async (booking, accept) => {
    if (!accept && !window.confirm(t("booking.declineConfirm"))) return;
    setError("");
    setBusyId(booking.id);
    const { error: rpcError } = await supabase.rpc("respond_to_booking", {
      p_booking_id: booking.id,
      p_accept: accept,
    });
    setBusyId(null);
    if (rpcError) setError(rpcError.message);
    await load();
  };

  if (!bookings || bookings.length === 0) {
    return error ? <p style={{ fontSize: "var(--text-sm)", color: "var(--status-danger)" }}>{error}</p> : null;
  }

  const pendingCount = bookings.filter((b) => b.status === "pending").length;

  return (
    <section className="mb-10">
      <h2 className="mb-3 mt-0 flex items-center gap-2" style={{ fontSize: "var(--text-xl)", fontWeight: "var(--weight-bold)", color: "var(--text-strong)" }}>
        {t("booking.requestsTitle")}
        {pendingCount > 0 && (
          <span
            className="inline-flex items-center justify-center"
            style={{ minWidth: 24, height: 24, padding: "0 6px", borderRadius: "var(--radius-pill)", background: "var(--brand)", color: "var(--text-inverse)", fontSize: "var(--text-xs)" }}
          >
            {pendingCount}
          </span>
        )}
      </h2>
      {error && <p style={{ fontSize: "var(--text-sm)", color: "var(--status-danger)" }}>{error}</p>}
      <div className="flex flex-col" style={{ gap: "var(--space-3)" }}>
        {bookings.map((b) => {
          const unlocked = b.status === "accepted" || b.status === "completed";
          return (
            <div
              key={b.id}
              className="flex flex-wrap items-center gap-3 rounded-lg p-3"
              style={{
                border: `var(--border-width-${b.status === "pending" ? "strong" : "hairline"}) solid ${b.status === "pending" ? "var(--border-brand)" : "var(--border-subtle)"}`,
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <strong style={{ fontSize: "var(--text-md)", color: "var(--text-strong)" }}>
                    {unlocked ? b.guest_name : pseudonym(b.guest_id)}
                  </strong>
                  <BookingStatusBadge status={b.status} />
                  {b.extends_booking_id && (
                    <span style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>{t("booking.extensionLabel")}</span>
                  )}
                </div>
                <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
                  {b.listing_title} · {formatDate(b.start_date, locale)} – {formatDate(b.end_date, locale)} · {formatMoney(b.total_amount, locale)}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {b.status === "pending" && (
                  <>
                    <Button variant="outline" size="sm" disabled={busyId === b.id} onClick={() => respond(b, false)}>
                      {t("booking.decline")}
                    </Button>
                    <Button variant="primary" size="sm" disabled={busyId === b.id} onClick={() => respond(b, true)}>
                      {t("booking.accept")}
                    </Button>
                  </>
                )}
                {unlocked && (
                  <Button variant="outline" size="sm" icon="envelope" onClick={() => onOpenChat(b.listing_id, b.guest_id)}>
                    {t("booking.openChat")}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function StowkeeperDashboard({ listings, onAddListing, onEditListing, onDeleteListing, onOpenChat }) {
  const { t, locale } = useLanguage();

  return (
    <div className="article-page" style={{ maxWidth: 960 }}>
      <BookingRequests onOpenChat={onOpenChat} />

      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="m-0" style={{ fontSize: "var(--text-3xl)", fontWeight: "var(--weight-bold)", color: "var(--text-strong)" }}>
            {t("stowkeeper.dashboardTitle")}
          </h1>
          <p className="m-0 mt-1" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
            {t("stowkeeper.dashboardIntro")}
          </p>
        </div>
        <Button variant="primary" icon="plus-lg" onClick={onAddListing}>
          {t("stowkeeper.addListing")}
        </Button>
      </div>

      {listings.length === 0 ? (
        <EmptyState
          icon="box-seam"
          title={t("stowkeeper.noListings")}
          action={
            <Button variant="outline" onClick={onAddListing}>
              {t("stowkeeper.addListing")}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col" style={{ gap: "var(--space-3)" }}>
          {listings.map((listing) => (
            <div
              key={listing.id}
              className="flex items-center gap-4 rounded-lg p-3"
              style={{ border: "var(--border-width-hairline) solid var(--border-subtle)" }}
            >
              <div
                className="shrink-0 overflow-hidden rounded-md"
                style={{ width: 88, height: 66, background: "var(--surface-muted)" }}
              >
                {listing.photos?.[0] && (
                  <img src={listing.photos[0]} alt="" className="h-full w-full object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="m-0 truncate" style={{ fontSize: "var(--text-md)", fontWeight: "var(--weight-semibold)", color: "var(--text-strong)" }}>
                  {localizedText(listing.title, locale)}
                </h3>
                <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
                  {listing.neighbourhood ? `${listing.neighbourhood}, ${listing.city}` : listing.city} · {listing.size} m² · €{listing.price}{t("perMonth")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <IconButton icon="pencil" variant="outline" label={t("stowkeeper.edit")} onClick={() => onEditListing(listing)} />
                <IconButton icon="trash" variant="outline" label={t("stowkeeper.delete")} onClick={() => onDeleteListing(listing)} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
