import { useState } from "react";
import { useLanguage } from "../i18n/LanguageContext";
import { supabase } from "../lib/supabaseClient";
import { localizedText } from "../data/listings";
import { addDays, daysBetween, estimateTotal, formatDate, formatMoney, todayISO } from "../lib/bookings";
import { Modal } from "../design-system/components/overlays/Modal";
import { Field, Input } from "../design-system/components/forms/Input";
import { Button } from "../design-system/components/core/Button";
import { Icon } from "../design-system/components/core/Icon";

// The renter picks dates and sends a booking request. The host then accepts
// or declines it; only after acceptance do the chat, the exact address and
// real names unlock. `extendsBooking`: an accepted booking to extend, in
// which case the new request starts the day it ends.
export default function BookingRequestModal({ listing, extendsBooking, onClose, onSent }) {
  const { t, locale } = useLanguage();
  const today = todayISO();
  const fixedStart = extendsBooking?.end_date ?? null;
  const [startDate, setStartDate] = useState(fixedStart ?? "");
  const [endDate, setEndDate] = useState(fixedStart ? addDays(fixedStart, 30) : "");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const days = daysBetween(startDate, endDate);
  const total = estimateTotal(listing.price, startDate, endDate);
  const title = extendsBooking?.listing_title ?? localizedText(listing.title, locale);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!startDate || !endDate || days <= 0) {
      setError(t("booking.datesInvalid"));
      return;
    }
    setSubmitting(true);
    const { error: rpcError } = await supabase.rpc("request_booking", {
      p_listing_id: listing.id,
      p_start: startDate,
      p_end: endDate,
      p_extends: extendsBooking?.id ?? null,
    });
    setSubmitting(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setSent(true);
    onSent?.();
  };

  return (
    <Modal title={extendsBooking ? t("booking.extendTitle") : t("booking.requestTitle")} onClose={onClose}>
      {sent ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <Icon name="check-circle" style={{ fontSize: 40, color: "var(--brand)" }} />
          <p className="m-0" style={{ fontSize: "var(--text-lg)", fontWeight: "var(--weight-semibold)", color: "var(--text-strong)" }}>
            {t("booking.sentTitle")}
          </p>
          <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
            {t("booking.sentBody")}
          </p>
          <Button variant="primary" onClick={onClose}>{t("modal.close")}</Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <p className="m-0" style={{ fontSize: "var(--text-md)", fontWeight: "var(--weight-semibold)", color: "var(--text-strong)" }}>
            {title}
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("booking.startDate")}>
              <Input
                type="date"
                required
                min={today}
                value={startDate}
                disabled={Boolean(fixedStart)}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </Field>
            <Field label={t("booking.endDate")}>
              <Input
                type="date"
                required
                min={startDate ? addDays(startDate, 1) : addDays(today, 1)}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </Field>
          </div>

          {days > 0 && (
            <div
              className="flex items-center justify-between rounded-md p-3"
              style={{ background: "var(--surface-sunken)", fontSize: "var(--text-sm)" }}
            >
              <span style={{ color: "var(--text-muted)" }}>
                {t("booking.estimate", { days, price: formatMoney(listing.price, locale) })}
              </span>
              <strong style={{ color: "var(--text-strong)" }}>{formatMoney(total, locale)}</strong>
            </div>
          )}

          <p className="m-0 flex gap-2" style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
            <Icon name="lock" />
            <span>
              {extendsBooking
                ? t("booking.extendExplainer", { date: formatDate(fixedStart, locale) })
                : t("booking.explainer")}
            </span>
          </p>

          {error && <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--status-danger)" }}>{error}</p>}

          <Button type="submit" variant="primary" block disabled={submitting}>
            {t("booking.send")}
          </Button>
        </form>
      )}
    </Modal>
  );
}
