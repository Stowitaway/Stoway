// Roughly covers Europe (left,top,right,bottom) to bias, not restrict, results —
// bounded=0 below means a real match outside this box still comes through.
const EUROPE_VIEWBOX = "-25,71,40,34";

export async function geocodeAddress(address) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "json");
  url.searchParams.set("q", address);
  url.searchParams.set("limit", "1");
  url.searchParams.set("viewbox", EUROPE_VIEWBOX);
  url.searchParams.set("bounded", "0");

  const res = await fetch(url);
  if (!res.ok) throw new Error("Geocoding request failed");
  const results = await res.json();
  if (!results.length) return null;
  return { lat: parseFloat(results[0].lat), lng: parseFloat(results[0].lon) };
}

// Turns coordinates back into a human place name, used to auto-fill the
// public "neighbourhood" label from an address without the host typing it
// or picking from a fixed per-city list.
export async function reverseGeocode(lat, lng) {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "json");
  url.searchParams.set("lat", lat);
  url.searchParams.set("lon", lng);
  url.searchParams.set("zoom", "16");
  url.searchParams.set("addressdetails", "1");

  const res = await fetch(url);
  if (!res.ok) throw new Error("Reverse geocoding request failed");
  const result = await res.json();
  const address = result.address ?? {};
  return {
    neighbourhood:
      address.suburb || address.neighbourhood || address.city_district || address.quarter || null,
    city: address.city || address.town || address.village || address.municipality || null,
    country: address.country || null,
  };
}

// Randomly offsets a coordinate within `radiusMeters` so the exact address
// can't be reverse-engineered from the stored, public marker position.
export function fuzzLocation({ lat, lng }, radiusMeters = 130) {
  const angle = Math.random() * 2 * Math.PI;
  const distance = Math.random() * radiusMeters;
  const dLat = (distance * Math.cos(angle)) / 111320;
  const dLng =
    (distance * Math.sin(angle)) / (111320 * Math.cos((lat * Math.PI) / 180));
  return { lat: lat + dLat, lng: lng + dLng };
}
