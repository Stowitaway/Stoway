import {
  config,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { localizedText } from "../data/listings";
import {
  LISBON_CENTER,
  MAP_START_CENTER,
  MUNICH_BOUNDS,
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

const CITY_ZOOM = 10.5; // a whole city
const NEIGHBOURHOOD_ZOOM = 14; // when a listing is clicked

// The visitor's position, asked for once per visit (the map is rebuilt each
// time it's shown, so this avoids waiting for the browser again).
let homeCache; // undefined: not asked yet; null: refused/unavailable
let homeRequest;
function requestHome() {
  if (homeCache !== undefined) return Promise.resolve(homeCache);
  if (!homeRequest) {
    homeRequest = new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve([pos.coords.longitude, pos.coords.latitude]),
        () => resolve(null),
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 30 * 60 * 1000 },
      );
    }).then((home) => {
      homeCache = home;
      return home;
    });
  }
  return homeRequest;
}

// `fitToListings`: while a search is active, show where the results are
// instead of the visitor's city.
export default function MapView({ listings, highlightedId, onMarkerClick, onMapClick, favoriteIds, fitToListings = false }) {
  const { locale } = useLanguage();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  // [lng, lat] of the visitor's city, or null to use Munich.
  const [home, setHome] = useState(homeCache ?? null);
  const onMarkerClickRef = useRef(onMarkerClick);
  const onMapClickRef = useRef(onMapClick);
  useEffect(() => {
    onMarkerClickRef.current = onMarkerClick;
    onMapClickRef.current = onMapClick;
  }, [onMarkerClick, onMapClick]);

  useEffect(() => {
    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE,
      center: homeCache ?? [MAP_START_CENTER[1], MAP_START_CENTER[0]],
      zoom: CITY_ZOOM,
    });
    if (!homeCache) map.fitBounds(MUNICH_BOUNDS, { padding: 20, duration: 0 });
    map.addControl(new NavigationControl({ showCompass: false }));
    // A click on empty map (not on a price marker) clears the selection.
    map.on("click", (e) => {
      if (e.originalEvent?.target?.closest?.(".sw-marker")) return;
      onMapClickRef.current?.();
    });
    mapRef.current = map;
    let cancelled = false;
    requestHome().then((h) => {
      if (!cancelled && h) setHome(h);
    });
    return () => {
      cancelled = true;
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
      el.title = localizedText(listing.title, locale);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onMarkerClickRef.current(listing.id);
      });

      const marker = new Marker({ element: el })
        .setLngLat([lng, lat])
        .addTo(map);
      if (isActive) marker.getElement().style.zIndex = 1;
      return marker;
    });
  }, [listings, highlightedId, favoriteIds, locale]);

  // What the map shows:
  // - a listing was clicked: zoom into its neighbourhood
  // - a search is active: fit to the results, no closer than city level
  // - otherwise: the visitor's city if they shared their location, else Munich
  const firstView = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const duration = firstView.current ? 0 : 800;
    firstView.current = false;

    const selected = listings.find((l) => l.id === highlightedId);
    if (selected) {
      const [lat, lng] = listingCoords(selected);
      map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), NEIGHBOURHOOD_ZOOM), duration });
      return;
    }
    if (fitToListings && listings.length > 0) {
      const coords = listings.map((listing) => {
        const [lat, lng] = listingCoords(listing);
        return [lng, lat];
      });
      const bounds = coords.reduce((b, c) => b.extend(c), new LngLatBounds(coords[0], coords[0]));
      map.fitBounds(bounds, { padding: 60, maxZoom: CITY_ZOOM, duration });
      return;
    }
    if (home) {
      map.flyTo({ center: home, zoom: CITY_ZOOM, duration });
    } else {
      map.fitBounds(MUNICH_BOUNDS, { padding: 20, duration });
    }
  }, [highlightedId, listings, fitToListings, home]);

  return <div ref={containerRef} className="h-full w-full" />;
}
