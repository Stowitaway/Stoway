// Small shared helpers for booking requests. Dates are plain "YYYY-MM-DD"
// strings, as stored in the database.

export const REMINDER_DAYS = 7;

export function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(startISO, endISO) {
  if (!startISO || !endISO) return 0;
  return Math.round((new Date(`${endISO}T00:00:00Z`) - new Date(`${startISO}T00:00:00Z`)) / 86_400_000);
}

// Same formula as request_booking in the database: monthly price, pro rata
// per day over a 30-day month.
export function estimateTotal(monthlyPrice, startISO, endISO) {
  const days = daysBetween(startISO, endISO);
  return days > 0 ? Math.round(monthlyPrice * days / 30 * 100) / 100 : 0;
}

export function formatDate(iso, locale) {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${iso}T00:00:00Z`));
}

export function formatMoney(amount, locale) {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(amount);
}

// Accepted bookings ending within REMINDER_DAYS that haven't been extended yet.
export function bookingsEndingSoon(bookings) {
  const today = todayISO();
  const limit = addDays(today, REMINDER_DAYS);
  const extended = new Set(
    bookings
      .filter((b) => b.extends_booking_id && ["pending", "accepted"].includes(b.status))
      .map((b) => b.extends_booking_id),
  );
  return bookings.filter(
    (b) => b.status === "accepted" && b.end_date >= today && b.end_date <= limit && !extended.has(b.id),
  );
}
