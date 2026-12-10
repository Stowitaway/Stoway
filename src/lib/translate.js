import { useEffect, useState } from "react";

// Automatic translation of listing titles and descriptions into the viewer's
// language, via the free MyMemory API (no key; ~5,000 characters per day per
// visitor's IP). Results are cached in the browser, so each text is only
// translated once per language. If the service fails or the quota runs out,
// the original text is shown, so nothing breaks.

const ENDPOINT = "https://api.mymemory.translated.net/get";
const CACHE_KEY = "stoway-translations-v1";
const MAX_CHUNK = 450; // MyMemory accepts at most 500 bytes per request

let cache;
function loadCache() {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
  } catch {
    cache = {};
  }
  return cache;
}

function saveCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // storage full or unavailable: keep the in-memory cache only
  }
}

// Splits long text at sentence ends so each request stays under the limit.
function chunk(text) {
  const sentences = text.match(/[^.!?\n]+[.!?\n]*\s*/g) ?? [text];
  const chunks = [];
  let current = "";
  for (const sentence of sentences) {
    if ((current + sentence).length > MAX_CHUNK && current) {
      chunks.push(current);
      current = "";
    }
    current += sentence;
  }
  if (current) chunks.push(current);
  return chunks;
}

async function translateChunk(text, target, source) {
  const url = new URL(ENDPOINT);
  url.searchParams.set("q", text);
  url.searchParams.set("langpair", `${source || "Autodetect"}|${target}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error("translation failed");
  const json = await res.json();
  // "PLEASE SELECT TWO DISTINCT LANGUAGES": the text is already in `target`.
  if (String(json.responseStatus) === "403") return { text, source: target };
  if (String(json.responseStatus) !== "200" || json.quotaFinished) {
    throw new Error("translation unavailable");
  }
  return {
    text: json.responseData.translatedText,
    source: source || (json.responseData.detectedLanguage?.slice(0, 2) ?? null),
  };
}

const inflight = new Map();

// Resolves to { text, source } where source is the original language
// (detected unless given), or null when it can't be translated right now.
export function translateText(text, target, source) {
  if (source && source === target) return Promise.resolve({ text, source });
  const key = `${source || "auto"}>${target}:${text}`;
  const store = loadCache();
  if (store[key]) return Promise.resolve(store[key]);
  if (inflight.has(key)) return inflight.get(key);

  const promise = Promise.all(chunk(text).map((c) => translateChunk(c, target, source)))
    .then((parts) => {
      const result = {
        text: parts.map((p) => p.text).join(" ").trim(),
        source: parts[0]?.source ?? null,
      };
      store[key] = result;
      saveCache();
      return result;
    })
    .catch(() => ({ text, source: null }))
    .finally(() => inflight.delete(key));

  inflight.set(key, promise);
  return promise;
}

// Translates a listing's title and description into the viewer's language.
// The language is detected from the description: short titles like
// "Kellerraum in Harlaching" are too short to detect reliably on their own.
async function translateListing(title, description, target) {
  const desc = description?.trim()
    ? await translateText(description, target)
    : { text: description, source: null };
  const source = desc.source;
  const ttl = title?.trim() && source && source !== target
    ? await translateText(title, target, source)
    : { text: title, source };
  return { title: ttl.text, description: desc.text, source };
}

// Returns the listing text in the viewer's language plus what's needed for
// a "Translated from German · Show original" toggle. Shows the original
// until the translation arrives, and if translation isn't available.
export function useTranslatedListing(title, description, locale) {
  const key = `${locale}:${title ?? ""}:${description ?? ""}`;
  const [result, setResult] = useState({ key: null });

  useEffect(() => {
    let cancelled = false;
    translateListing(title, description, locale).then((r) => {
      if (!cancelled) setResult({ key, ...r });
    });
    return () => {
      cancelled = true;
    };
  }, [title, description, locale, key]);

  const ready = result.key === key;
  const translated = ready && Boolean(result.source) && result.source !== locale
    && (result.title !== title || result.description !== description);
  return {
    title: translated ? result.title : title,
    description: translated ? result.description : description,
    originalTitle: title,
    originalDescription: description,
    translated,
    source: ready ? result.source : null,
  };
}

export function languageName(code, locale) {
  try {
    return new Intl.DisplayNames([locale], { type: "language" }).of(code);
  } catch {
    return code;
  }
}
