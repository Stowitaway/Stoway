import {
  config,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { localizedText } from "../data/listings";
import {
  LISBON_CENTER,
  MAP_START_CENTER,
  NEIGHBOURHOOD_COORDS,
  jitterCoords,
} from "../data/neighbourhoodCoords";
import { useLanguage } from "../i18n/LanguageContext";

const MAP_STYLE = "https://tiles.openfreemap.org/styles/bright";

// Vite's bundler doesn't correctly resolve maplibre-gl's internal worker
// script (it 404s at runtime), so load the matching worker build from a
// CDN instead of letting the bundler try to chunk it.
config.WORKER_URL =
  "https://unpkg.com/maplibre-gl@6.11.1/dist/maplibre-gl-worker.mjs";

function createPriceElement(price, isActive, isFavorite) {
  const el = document.createElement("div");
  el.className = `sw-marker${isActive ? " sw-marker--active" : ""}${isFavorite ? " sw-marker--favorite" : ""}`;
  el.textContent = `€${price}`;
  return el;
}

// A listing's real geocoded lat/lng if it has one, otherwise a stable
// jittered fallback point for legacy rows from before geocoding — covers
// only the old fixed Lisbon neighbourhood list, so it quietly falls back to
// Lisbon's centre for anything outside it (fine: new listings always geocode).
function listingCoords(listing) {
  return listing.lat != null && listing.lng != null
    ? [listing.lat, listing.lng]
    : jitterCoords(NEIGHBOURHOOD_COORDS[listing.neighbourhood] ?? LISBON_CENTER, listing.id);
}

function createPopupContent(title, neighbourhood, price, perMonth) {
  const root = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = title;
  root.append(strong, document.createElement("br"));
  root.append(`${neighbourhood} · €${price}${perMonth}`);
  return root;
}

export default function MapView({ listings, highlightedId, onMarkerClick, favoriteIds }) {
  const { locale, t } = useLanguage();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const onMarkerClickRef = useRef(onMarkerClick);
  useEffect(() => {
    onMarkerClickRef.current = onMarkerClick;
  }, [onMarkerClick]);

  useEffect(() => {
    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE,
      center: [MAP_START_CENTER[1], MAP_START_CENTER[0]],
      zoom: 11,
    });
    map.addControl(new NavigationControl({ showCompass: false }));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = listings.map((listing) => {
      const [lat, lng] = listingCoords(listing);
      const isActive = listing.id === highlightedId;
      const isFavorite = favoriteIds?.has(listing.id) ?? false;
      const el = createPriceElement(listing.price, isActive, isFavorite);
      el.addEventListener("click", () => onMarkerClickRef.current(listing.id));

      const popup = new Popup({ offset: 16 }).setDOMContent(
        createPopupContent(
          localizedText(listing.title, locale),
          listing.neighbourhood ? `${listing.neighbourhood}, ${listing.city}` : listing.city,
          listing.price,
          t("perMonth"),
        ),
      );
      const marker = new Marker({ element: el })
        .setLngLat([lng, lat])
        .setPopup(popup)
        .addTo(map);
      if (isActive) marker.getElement().style.zIndex = 1;
      return marker;
    });
  }, [listings, highlightedId, favoriteIds, locale, t]);

  // Fits the view to whatever's actually on the map instead of a fixed
  // Lisbon center/zoom — kept on its own effect, keyed only on `listings`,
  // so hovering a card (which changes highlightedId) doesn't re-zoom it.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || listings.length === 0) return;
    const coords = listings.map((listing) => {
      const [lat, lng] = listingCoords(listing);
      return [lng, lat];
    });
    const bounds = coords.reduce(
      (b, c) => b.extend(c),
      new LngLatBounds(coords[0], coords[0]),
    );
    map.fitBounds(bounds, { padding: 60, maxZoom: 14, duration: 0 });
  }, [listings]);

  return <div ref={containerRef} className="h-full w-full" />;
}
