import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { useLanguage } from "../i18n/LanguageContext";
import { supabase } from "../lib/supabaseClient";
import { pseudonym } from "../lib/displayName";
import { bookingsEndingSoon, formatDate, formatMoney } from "../lib/bookings";
import { Button } from "../design-system/components/core/Button";
import { Icon } from "../design-system/components/core/Icon";
import BookingStatusBadge from "../components/BookingStatusBadge";
import { EmptyState } from "../design-system/components/overlays/EmptyState";

const UNLOCKED = ["accepted", "completed"];

// The renter's bookings. Real host name and exact address appear only once
// the host has accepted.
export default function MyBookingsPage({ onOpenChat, onExtend, refreshKey }) {
  const { t, locale } = useLanguage();
  const { user } = useAuth();
  const [bookings, setBookings] = useState(null);
  const [addresses, setAddresses] = useState({});
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error: loadError } = await supabase
      .from("bookings")
      .select("*")
      .eq("guest_id", user.id)
      .order("start_date", { ascending: false });
    if (loadError) {
      setError(loadError.message);
      setBookings([]);
      return;
    }
    setBookings(data);
    const listingIds = [...new Set(data.filter((b) => UNLOCKED.includes(b.status)).map((b) => b.listing_id))];
    if (listingIds.length) {
      const { data: rows } = await supabase
        .from("listing_addresses")
        .select("listing_id, address")
        .in("listing_id", listingIds);
      setAddresses(Object.fromEntries((rows ?? []).map((r) => [r.listing_id, r.address])));
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const handleWithdraw = async (booking) => {
    if (!window.confirm(t("booking.withdrawConfirm"))) return;
    const { error: rpcError } = await supabase.rpc("cancel_booking_request", { p_booking_id: booking.id });
    if (rpcError) setError(rpcError.message);
    load();
  };

  if (!user) return null;
  const endingSoon = new Set(bookingsEndingSoon(bookings ?? []).map((b) => b.id));

  return (
    <div className="article-page" style={{ maxWidth: 860 }}>
      <h1 className="mb-1 mt-0" style={{ fontSize: "var(--text-3xl)", fontWeight: "var(--weight-bold)", color: "var(--text-strong)" }}>
        {t("booking.myBookings")}
      </h1>
      <p className="mb-6 mt-0" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
        {t("booking.myBookingsIntro")}
      </p>

      {error && <p style={{ fontSize: "var(--text-sm)", color: "var(--status-danger)" }}>{error}</p>}

      {bookings === null ? (
        <EmptyState icon="hourglass-split">…</EmptyState>
      ) : bookings.length === 0 ? (
        <EmptyState icon="calendar" title={t("booking.noBookings")} />
      ) : (
        <div className="flex flex-col" style={{ gap: "var(--space-3)" }}>
          {bookings.map((b) => {
            const unlocked = UNLOCKED.includes(b.status);
            return (
              <div
                key={b.id}
                className="flex flex-col gap-2 rounded-lg p-4"
                style={{
                  border: `var(--border-width-${endingSoon.has(b.id) ? "strong" : "hairline"}) solid ${endingSoon.has(b.id) ? "var(--border-brand)" : "var(--border-subtle)"}`,
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0" style={{ fontSize: "var(--text-md)", fontWeight: "var(--weight-semibold)", color: "var(--text-strong)" }}>
                    {b.listing_title}
                  </h3>
                  <BookingStatusBadge status={b.status} />
                </div>
                <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
                  {formatDate(b.start_date, locale)} – {formatDate(b.end_date, locale)} · {formatMoney(b.total_amount, locale)}
                </p>
                <p className="m-0 flex items-center gap-2" style={{ fontSize: "var(--text-sm)", color: "var(--text-body)" }}>
                  <Icon name="person" />
                  {unlocked ? b.host_name : pseudonym(b.host_id)}
                </p>
                <p className="m-0 flex items-center gap-2" style={{ fontSize: "var(--text-sm)", color: "var(--text-body)" }}>
                  <Icon name="geo-alt" />
                  {unlocked
                    ? addresses[b.listing_id] ?? t("booking.addressNotAdded")
                    : t("booking.addressAfterBooking")}
                </p>

                {endingSoon.has(b.id) && (
                  <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--brand)", fontWeight: "var(--weight-semibold)" }}>
                    {t("booking.reminder", { title: b.listing_title, date: formatDate(b.end_date, locale) })}
                  </p>
                )}

                <div className="mt-1 flex flex-wrap gap-2">
                  {unlocked && (
                    <Button variant="outline" size="sm" icon="envelope" onClick={() => onOpenChat(b.listing_id, b.guest_id)}>
                      {t("booking.openChat")}
                    </Button>
                  )}
                  {b.status === "accepted" && (
                    <Button variant={endingSoon.has(b.id) ? "primary" : "outline"} size="sm" icon="calendar-plus" onClick={() => onExtend(b)}>
                      {t("booking.extend")}
                    </Button>
                  )}
                  {b.status === "pending" && (
                    <Button variant="ghost" size="sm" onClick={() => handleWithdraw(b)}>
                      {t("booking.withdraw")}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
