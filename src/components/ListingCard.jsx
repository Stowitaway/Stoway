import { ListingCard as DSListingCard } from "../design-system/components/listings/ListingCard";
import { IconButton } from "../design-system/components/core/IconButton";
import { Icon } from "../design-system/components/core/Icon";
import { Tag } from "../design-system/components/core/Tag";
import { PriceStamp } from "../design-system/components/core/PriceStamp";
import { FavoriteButton } from "../design-system/components/listings/FavoriteButton";
import { localizedText } from "../data/listings";
import { useLanguage } from "../i18n/LanguageContext";
import { useTranslatedListing } from "../lib/translate";

const ROOM_ICON = { cellar: "house-down", garage: "car-front-fill", storage: "door-closed" };

function placeLabel(listing) {
  return listing.neighbourhood ? `${listing.neighbourhood}, ${listing.city}` : listing.city;
}

// The listing picked on the map: full width, photo beside the details, so it
// stands out clearly from the grid below it.
// `compact`: the smaller version shown floating over the expanded map.
function FeaturedListingCard({ listing, title, description, compact, onOpen, onRequest, isFavorite, onToggleFavorite, onClose }) {
  const { t } = useLanguage();
  const photo = listing.photos?.[0];

  return (
    <article
      id={`listing-${listing.id}`}
      className="flex flex-col overflow-hidden sm:flex-row"
      style={{
        borderRadius: "var(--radius-card)",
        background: "var(--surface-card)",
        boxShadow: "0 0 0 var(--ring-width) var(--border-brand), var(--shadow-md)",
      }}
    >
      <div
        className={`relative shrink-0 ${compact ? "sm:w-48" : "sm:w-2/5"}`}
        style={{ aspectRatio: compact ? undefined : "4 / 3", minHeight: compact ? 140 : undefined, background: "var(--surface-muted)" }}
      >
        <button
          type="button"
          onClick={() => onOpen(listing)}
          className="absolute inset-0 h-full w-full"
          style={{ border: "none", padding: 0, cursor: "pointer", background: "none" }}
        >
          {photo ? (
            <img src={photo} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className={`sw-roomicon--${listing.type} flex h-full w-full items-center justify-center`}>
              <Icon name={ROOM_ICON[listing.type] || "box"} style={{ fontSize: 44 }} />
            </span>
          )}
        </button>
        <span className="absolute right-2 top-2">
          <FavoriteButton active={isFavorite} onToggle={() => onToggleFavorite(listing)} />
        </span>
      </div>

      <div className={`flex min-w-0 flex-1 flex-col gap-2 ${compact ? "p-3" : "p-4"}`}>
        <div className="flex items-start justify-between gap-2">
          <h3
            className="m-0"
            style={{ fontSize: compact ? "var(--text-md)" : "var(--text-lg)", fontWeight: "var(--weight-bold)", color: "var(--text-strong)", cursor: "pointer" }}
            onClick={() => onOpen(listing)}
          >
            {title}
          </h3>
          {onClose && (
            <span className="shrink-0">
              <IconButton icon="x-lg" size="sm" label={t("modal.close")} onClick={onClose} />
            </span>
          )}
        </div>
        {compact ? (
          <p className="m-0" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
            {[placeLabel(listing), t(`roomTypes.${listing.type}`), `${listing.size} m²`].join(" · ")}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Tag icon="geo-alt-fill">{placeLabel(listing)}</Tag>
            <Tag>{t(`roomTypes.${listing.type}`)}</Tag>
            <Tag>{listing.size} m²</Tag>
          </div>
        )}
        <p className={`m-0 ${compact ? "line-clamp-2" : "line-clamp-3"}`} style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
          {description}
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1">
          <PriceStamp amount={listing.price} unit={t("perMonth")} size={compact ? undefined : "lg"} />
          <div className="flex gap-2">
            <button type="button" className="sw-btn sw-btn--outline sw-btn--sm" onClick={() => onOpen(listing)}>
              {t("viewListing")}
            </button>
            <button type="button" className="sw-btn sw-btn--primary sw-btn--sm" onClick={() => onRequest(listing)}>
              {t("request")}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function ListingCard({
  listing,
  highlighted,
  featured = false,
  compact = false,
  onClose,
  onOpen,
  onRequest,
  isFavorite,
  onToggleFavorite,
}) {
  const { t, locale } = useLanguage();
  const { title, description } = useTranslatedListing(
    localizedText(listing.title, locale),
    localizedText(listing.description, locale),
    locale,
  );

  if (featured) {
    return (
      <FeaturedListingCard
        listing={listing}
        title={title}
        description={description}
        compact={compact}
        onOpen={onOpen}
        onRequest={onRequest}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <DSListingCard
        id={`listing-${listing.id}`}
        title={title}
        neighbourhood={placeLabel(listing)}
        typeLabel={t(`roomTypes.${listing.type}`)}
        type={listing.type}
        size={listing.size}
        price={listing.price}
        priceUnit={t("perMonth")}
        photos={listing.photos ?? []}
        favorite={isFavorite}
        onToggleFavorite={() => onToggleFavorite(listing)}
        highlighted={highlighted}
        onOpen={() => onOpen(listing)}
      />
      <p className="m-0 line-clamp-2" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
        {description}
      </p>
      <button
        type="button"
        className="sw-btn sw-btn--outline sw-btn--sm self-start"
        onClick={(e) => {
          e.stopPropagation();
          onRequest(listing);
        }}
      >
        {t("request")}
      </button>
    </div>
  );
}
