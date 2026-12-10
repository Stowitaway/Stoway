import { useLanguage } from "../i18n/LanguageContext";
import { Badge } from "../design-system/components/core/Badge";

const VARIANT = { pending: "warning", accepted: "success", completed: "success", rejected: "danger" };

export default function BookingStatusBadge({ status }) {
  const { t } = useLanguage();
  return <Badge variant={VARIANT[status] ?? "light"}>{t(`booking.status.${status}`)}</Badge>;
}
