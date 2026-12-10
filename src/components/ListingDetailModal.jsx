import { useEffect, useState } from "react";
import { ROOM_TYPES, localizedText } from "../data/listings";
import { useLanguage } from "../i18n/LanguageContext";
import { Icon } from "../design-system/components/core/Icon";
import { IconButton } from "../design-system/components/core/IconButton";
import { Button } from "../design-system/components/core/Button";
import { Tag } from "../design-system/components/core/Tag";
import { Badge } from "../design-system/components/core/Badge";
import { PriceStamp } from "../design-system/components/core/PriceStamp";
import { FavoriteButton } from "../design-system/components/listings/FavoriteButton";
import ReportModal from "./ReportModal";
import { languageName, useTranslatedListing } from "../lib/translate";

const ROOM_ICON = { cellar: "house-down", garage: "car-front-fill", storage: "door-closed" };

export default function ListingDetailModal({
  listing,
  onClose,
  onRequest,
  isFavorite,
  onToggleFavorite,
}) {
  const { t, locale } = useLanguage();
  const [photoIndex, setPhotoIndex] = useState(0);
  const [showReport, setShowReport] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const text = useTranslatedListing(
    localizedText(listing.title, locale),
    localizedText(listing.description, locale),
    locale,
  );

  const type = ROOM_TYPES.find((rt) => rt.value === listing.type);
  const hasPhotos = listing.photos?.length > 0;
  const photos = hasPhotos ? listing.photos : [];
  const hasMultiplePhotos = photos.length > 1;

  const goPrev = () =>
    setPhotoIndex((i) => (i - 1 + photos.length) % photos.length);
  const goNext = () => setPhotoIndex((i) => (i + 1) % photos.length);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
      if (hasMultiplePhotos && e.key === "ArrowLeft") {
        setPhotoIndex((i) => (i - 1 + photos.length) % photos.length);
      }
      if (hasMultiplePhotos && e.key === "ArrowRight") {
        setPhotoIndex((i) => (i + 1) % photos.length);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [hasMultiplePhotos, photos.length, onClose]);

  return (
    <div className="sw-modal__scrim" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="sw-modal sw-modal--lg"
        style={{ maxHeight: "90vh" }}
      >
        <div
          className="relative flex items-center justify-center"
          style={{ aspectRatio: "4 / 3", background: "var(--surface-muted)" }}
        >
          {hasPhotos ? (
            <img src={photos[photoIndex]} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className={`sw-roomicon--${type?.value}`} style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon name={ROOM_ICON[type?.value] || "box"} style={{ fontSize: 56 }} />
            </div>
          )}

          <span className="absolute right-3 top-3">
            <IconButton icon="x-lg" variant="onimage" label={t("modal.close")} onClick={onClose} />
          </span>
          <span className="absolute left-3 top-3">
            <FavoriteButton active={isFavorite} onToggle={() => onToggleFavorite(listing)} />
          </span>

          {hasMultiplePhotos && (
            <>
              <span className="absolute left-3 top-1/2 -translate-y-1/2">
                <IconButton icon="chevron-left" variant="onimage" label={t("modal.previousPhoto")} onClick={goPrev} />
              </span>
              <span className="absolute right-3 top-1/2 -translate-y-1/2">
                <IconButton icon="chevron-right" variant="onimage" label={t("modal.nextPhoto")} onClick={goNext} />
              </span>
              <span className="absolute bottom-3 left-3">
                <Badge variant="overlay">{photoIndex + 1} / {photos.length}</Badge>
              </span>
            </>
          )}
        </div>

        <div className="flex flex-col gap-3" style={{ padding: "var(--pad-modal-y) var(--pad-modal-x)", overflowY: "auto" }}>
          <div className="flex items-start justify-between gap-3">
            <h2 className="m-0" style={{ fontSize: "var(--text-xl)", fontWeight: "var(--weight-bold)", color: "var(--text-strong)" }}>
              {showOriginal ? text.originalTitle : text.title}
            </h2>
            <PriceStamp amount={listing.price} unit={t("perMonth")} size="lg" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Tag icon="geo-alt-fill">{listing.neighbourhood ? `${listing.neighbourhood}, ${listing.city}` : listing.city}</Tag>
            <Tag>{t(`roomTypes.${type?.value}`)}</Tag>
            <Tag>{listing.size} m²</Tag>
          </div>

          <p className="m-0" style={{ fontSize: "var(--text-md)", color: "var(--text-body)", whiteSpace: "pre-line" }}>
            {showOriginal ? text.originalDescription : text.description}
          </p>

          {text.translated && (
            <p className="m-0 flex items-center gap-2" style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
              <Icon name="translate" />
              {showOriginal
                ? t("translation.showingOriginal")
                : t("translation.translatedFrom", { language: languageName(text.source, locale) })}
              {" · "}
              <button
                type="button"
                onClick={() => setShowOriginal((v) => !v)}
                style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--brand)", textDecoration: "underline", fontSize: "inherit" }}
              >
                {showOriginal ? t("translation.showTranslation") : t("translation.showOriginal")}
              </button>
            </p>
          )}

          <div
            className="mt-2 flex items-center justify-end pt-3"
            style={{ borderTop: "var(--border-width-hairline) solid var(--border-subtle)" }}
          >
            <Button variant="primary" onClick={() => onRequest(listing)}>
              {t("request")}
            </Button>
          </div>

          <button
            type="button"
            onClick={() => setShowReport(true)}
            className="self-start"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "none",
              border: "none",
              padding: 0,
              cursor: "pointer",
              color: "var(--text-muted)",
              fontSize: "var(--text-xs)",
            }}
          >
            <Icon name="flag" /> {t("report.button")}
          </button>
        </div>
      </div>

      {showReport && (
        <ReportModal
          targetType="listing"
          targetId={listing.id}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
}
