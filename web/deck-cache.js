export const DECK_CACHE_NAME = "card-reader-deck-assets-v3";
export const DECK_DISCOVERY_URL = "/api/decks";

function manifestAssetUrls(definition, manifest) {
  const cards = Array.isArray(manifest) ? manifest : manifest?.cards;
  if (!Array.isArray(cards) || cards.some((card) => {
    const filename = card?.filename;
    return typeof filename !== "string" || !filename.trim() ||
      filename !== filename.trim() || /[\\?#:\u0000-\u001f]/.test(filename) ||
      filename.split("/").some((part) => !part || part === "." || part === "..");
  })) throw new Error("Invalid deck manifest.");
  return [...new Set([
    definition.manifestPath,
    definition.cardback,
    ...cards.map((card) => `${definition.basePath}/${card.filename}`),
  ].filter(Boolean))];
}

export async function cacheDeckForOffline(deck, definitions, cacheStorage = globalThis.caches, fetcher = globalThis.fetch) {
  const definition = definitions.find((def) => def.id === deck.id && def.manifestPath === deck.manifestPath);
  if (!deck.manifestPath || !definition?.basePath) {
    throw new Error("Deck metadata is unavailable for offline use.");
  }
  const cache = await cacheStorage.open(DECK_CACHE_NAME);
  const response = await fetcher(definition.manifestPath, { cache: "reload" });
  if (!response.ok) throw new Error("Deck manifest is unavailable.");
  const urls = manifestAssetUrls(definition, await response.clone().json());
  const origin = globalThis.location?.origin || "http://localhost";
  // Download the images referenced by the freshly fetched manifest, not an old
  // in-memory card list. Explicit reload bypasses stale-while-revalidate.
  await cache.addAll(urls.filter((url) => url !== definition.manifestPath)
    .map((url) => new Request(new URL(url, origin), { cache: "reload" })));
  await cache.put(definition.manifestPath, response);
  await cache.put(DECK_DISCOVERY_URL, new Response(JSON.stringify(definitions), {
    headers: { "Content-Type": "application/json" },
  }));
}

export async function findCachedDeckIds(decks, cacheStorage = globalThis.caches) {
  const result = new Set();
  if (!cacheStorage) return result;
  try {
    const cache = await cacheStorage.open(DECK_CACHE_NAME);
    const discovery = await cache.match(DECK_DISCOVERY_URL);
    if (!discovery?.ok) return result;
    const definitions = await discovery.json();
    if (!Array.isArray(definitions)) return result;
    await Promise.all(decks.map(async (deck) => {
      try {
        const definition = definitions.find((def) => def.id === deck.id && def.manifestPath === deck.manifestPath);
        if (!deck.manifestPath || !definition?.basePath) return;
        const manifest = await cache.match(definition.manifestPath);
        if (!manifest?.ok) return;
        // Offline startup consumes this cached manifest; readiness must check
        // its actual references even when the page loaded an older card list.
        const urls = manifestAssetUrls(definition, await manifest.json());
        if ((deck.cards || []).some((card) => card.imagePath && !urls.includes(card.imagePath))) return;
        const matches = await Promise.all(urls.map((url) => cache.match(url)));
        if (matches.every((response) => response?.ok)) result.add(deck.id);
      } catch (_) {
        // One corrupt deck must not hide other complete offline decks.
      }
    }));
  } catch (_) {
    // An inaccessible, evicted, or malformed cache cannot promise offline access.
    return new Set();
  }
  return result;
}
