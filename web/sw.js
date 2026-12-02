// Classic worker configuration is generated alongside the immutable worker source.
if (typeof importScripts === 'function') importScripts('./worker-config.js');
const BASE = self.DEPLOYMENT_BASE || '/';
const deploymentId = BASE === '/' ? '' : `repo-${Array.from(BASE, c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}-`;
const resourceUrl = path => BASE + path.replace(/^\//, '');
const APP_CACHE = `${deploymentId}card-reader-app-shell-v37`;
const DECK_CATALOG_URL = resourceUrl("decks/catalog.json");
const LEGACY_DISCOVERY_URL = "/api/decks";
const DECK_CACHE = `${deploymentId}card-reader-deck-assets-v3`;
const LEGACY_CACHES = new Set([
  "app-shell-v1", "app-shell-v2", "app-shell-v3",
  "deck-assets-v1", "deck-assets-v2",
]);

const SHELL_FILES = [
  "/",
  "/styles.css",
  "/design/styles.css",
  "/design/layout.js",
  "/design/portable.js",
  "/app.js",
  "/deployment.js",
  "/deployment-config.js",
  "/worker-config.js",
  "/reading-draft.js",
  "/reading-storage.js",
  "/storage/index.js",
  "/storage/local.js",
  "/dialog-lifecycle.js",
  "/saved-interpretation.js",
  "/unfinished-draft.js",
  "/draft-card-names.js",
  "/practice-generator.js",
  "/reading-validation.js",
  "/chosen-cards-ui.js",
  "/deck-cache.js",
  "/app-core.js",
  "/app-ui.js",
  "/app-share.js",
  "/manifest.webmanifest",
  "/icons/icon-192.svg",
  "/icons/icon-512.svg",
  "/icons/home-svgrepo-com.svg",
  "/icons/history-list-svgrepo-com.svg",
  "/icons/cogwheel-svgrepo-com.svg",
  "/icons/cancelled-svgrepo-com.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    precacheApp().then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) =>
            key !== APP_CACHE && key !== DECK_CACHE && (
              key.startsWith(`${deploymentId}card-reader-app-shell-v`) ||
              key.startsWith(`${deploymentId}card-reader-deck-assets-v`) ||
              (BASE === "/" && LEGACY_CACHES.has(key))
            ),
          )
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.clients.claim()),
  );
});

async function precacheApp() {
  const shellCache = await caches.open(APP_CACHE);
  await shellCache.addAll(self.DEPLOYMENT_SHELL || SHELL_FILES);
  await precacheDeckAssets();
}

async function seedDeckCache(deckCache) {
  if (BASE !== "/") return;
  const sources = (await caches.keys())
    .filter((name) => name !== DECK_CACHE && (
      name.startsWith("card-reader-deck-assets-v") ||
      name === "deck-assets-v1" || name === "deck-assets-v2"
    ))
    .sort((a, b) => {
      const version = (name) => Number(name.match(/-v(\d+)$/)?.[1] || 0);
      return version(b) - version(a) || b.localeCompare(a);
    });

  // Do not swallow storage failures: activation would delete these sources.
  for (const name of sources) {
    const source = await caches.open(name);
    // Prefer an old generation's catalog over its API-era discovery, but keep
    // both as migration-only data: only network results publish the current key.
    const requests = (await source.keys()).sort((a, b) =>
      Number(new URL(b.url).pathname === DECK_CATALOG_URL) -
      Number(new URL(a.url).pathname === DECK_CATALOG_URL));
    for (const request of requests) {
      const url = new URL(request.url, self.location.origin);
      if (request.method !== "GET" || url.origin !== self.location.origin) continue;
      const discovery = [DECK_CATALOG_URL, LEGACY_DISCOVERY_URL].includes(url.pathname);
      if (discovery && (url.search || url.hash)) continue;
      if (!discovery && !url.pathname.startsWith(resourceUrl("decks/"))) continue;
      const key = discovery ? LEGACY_DISCOVERY_URL : request;
      const current = await deckCache.match(key);
      if (discovery ? await validDiscoveryResponse(current) : current) continue;
      const response = await source.match(request);
      if (!response?.ok) continue;
      if (discovery && !await validDiscoveryResponse(response)) continue;
      if (!discovery && url.pathname.endsWith(".json") &&
          !await validManifestResponse(response)) continue;
      await deckCache.put(key, response);
    }
  }
}

async function precacheDeckAssets() {
  const deckCache = await caches.open(DECK_CACHE);
  await seedDeckCache(deckCache);
  const deckDefs = await fetchDeckDefinitionsForCache();

  for (const deck of deckDefs) {
    const manifest = await cacheManifest(deckCache, deck.manifestPath);
    await cacheLocalAsset(deckCache, deck.cardback);

    const cards = Array.isArray(manifest)
      ? manifest
      : (Array.isArray(manifest?.cards) ? manifest.cards : []);

    for (const card of cards) {
      if (!card?.filename) continue;
      await cacheLocalAsset(deckCache, `${deck.basePath}/${card.filename}`);
    }
    if (manifest) {
      await publishCompleteManifest(deckCache, deck.manifestPath, Response.json(manifest), deck);
    }
  }
}

function validDeckDefinitions(defs) {
  return Array.isArray(defs) && defs.every((deck) =>
    deck && ["id", "manifestPath", "basePath", "cardback"].every((key) =>
      typeof deck[key] === "string" && deck[key].trim().length > 0,
    ),
  );
}

async function validDiscoveryResponse(response) {
  if (!response?.ok) return false;
  try {
    return validDeckDefinitions(await response.clone().json());
  } catch (_) {
    return false;
  }
}

async function cachedDeckDiscovery(cache) {
  const current = await cache?.match(DECK_CATALOG_URL);
  if (await validDiscoveryResponse(current)) return current;
  const legacy = BASE === "/" ? await cache?.match(LEGACY_DISCOVERY_URL) : null;
  if (!await validDiscoveryResponse(legacy)) return null;
  // Read-through only: copying a snapshot could clobber a concurrent refresh.
  return legacy;
}

async function fetchDeckDiscovery(request = DECK_CATALOG_URL) {
  let cache;
  try {
    cache = await caches.open(DECK_CACHE);
  } catch (_) {
    // Storage failures must not prevent a successful network response.
  }

  try {
    const response = await fetch(request, { cache: "no-cache" });
    if (await validDiscoveryResponse(response)) {
      try {
        // Query variants share a single last-known-good discovery response.
        await cache?.put(DECK_CATALOG_URL, response.clone());
      } catch (_) {
        // A quota/storage failure must not discard valid network discovery.
      }
      return response;
    }
  } catch (_) {
    // Use persisted discovery when the network is unavailable.
  }

  try {
    return await cachedDeckDiscovery(cache);
  } catch (_) {
    // Treat unreadable storage as a cold cache.
  }
  return null;
}

async function fetchDeckDefinitionsForCache() {
  const response = await fetchDeckDiscovery();
  return response ? response.json() : [];
}

async function validManifestResponse(response) {
  if (!response?.ok) return false;
  try {
    const manifest = await response.clone().json();
    const cards = Array.isArray(manifest) ? manifest : manifest?.cards;
    return Array.isArray(cards) && cards.every((card) => {
      const filename = card?.filename;
      return typeof filename === "string" && filename.trim().length > 0 &&
        filename === filename.trim() && !/[\\\\?#\u0000-\u001f]/.test(filename) &&
        !filename.startsWith("/") && !filename.includes(":") &&
        filename.split("/").every((part) => part && part !== "." && part !== "..");
    });
  } catch (_) {
    return false;
  }
}

async function publishCompleteManifest(cache, request, response, definition) {
  if (!cache) return;
  try {
    if (!definition) {
      const path = new URL(typeof request === "string" ? request : request.url, self.location.origin).pathname;
      const discovery = await cachedDeckDiscovery(cache);
      const definitions = discovery ? await discovery.json() : [];
      definition = definitions.find((deck) => deck.manifestPath === path);
    }
    // Unknown custom decks need discovery metadata to resolve their asset paths.
    if (!definition) return;
    const manifest = await response.clone().json();
    const cards = Array.isArray(manifest) ? manifest : manifest.cards;
    const assets = cards.map((card) => `${definition.basePath}/${card.filename}`);
    if (definition.cardback) assets.push(definition.cardback);
    for (const asset of assets) {
      if (!(await cache.match(asset))?.ok) return;
    }
    // Publish metadata last: an incomplete refresh must not replace a usable deck.
    await cache.put(request, response.clone());
  } catch (_) {
    // Storage/quota failures leave the previous offline manifest in place.
  }
}

async function fetchDeckManifest(request, cache) {
  if (!cache) {
    try {
      cache = await caches.open(DECK_CACHE);
    } catch (_) {
      // A storage failure must not discard a valid network manifest.
    }
  }
  try {
    const response = await fetch(request, { cache: "no-cache" });
    if (await validManifestResponse(response)) {
      await publishCompleteManifest(cache, request, response);
      return response;
    }
  } catch (_) {
    // Fall back to the last valid manifest on network failure.
  }
  try {
    const cached = await cache?.match(request);
    if (await validManifestResponse(cached)) return cached;
  } catch (_) {
    // Treat unreadable storage as a cold cache.
  }
  return null;
}

async function cacheManifest(cache, url) {
  const response = await fetchDeckManifest(url, cache);
  return response ? response.json() : null;
}

function fetchDeckImage(request) {
  const stored = (async () => {
    let cache;
    try {
      cache = await caches.open(DECK_CACHE);
      return { cache, cached: await cache.match(request) };
    } catch (_) {
      return { cache, cached: null };
    }
  })();
  const refresh = stored.then(async ({ cache, cached }) => {
    try {
      const response = await fetch(request, { cache: request.cache === "reload" ? "reload" : "no-cache" });
      if (!response.ok) return cached || response;
      try {
        await cache?.put(request, response.clone());
      } catch (_) {
        // Cache writes are best-effort, including on a cold request.
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  });
  const forceRefresh = request.cache === "reload" || request.cache === "no-cache";
  return {
    response: forceRefresh ? refresh : stored.then(({ cached }) => cached || refresh),
    lifetime: refresh.then(() => {}, () => {}),
  };
}

async function cacheLocalAsset(cache, url) {
  if (!url) return;
  try {
    const response = await fetch(url);
    if (!response.ok) return;
    await cache.put(url, response.clone());
  } catch (_) {
    // Ignore individual asset failures so install can continue.
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === DECK_CATALOG_URL) {
    if (req.cache === "reload") {
      // First-use helpers publish this response themselves. Never supply a
      // cached fallback (or publish twice) on their network-only request.
      event.respondWith(fetch(req, { cache: "no-cache" }));
      return;
    }
    event.respondWith(
      fetchDeckDiscovery(req).then((response) => response || new Response(
        JSON.stringify({ error: "Deck discovery unavailable" }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      )),
    );
    return;
  }

  if (url.pathname.startsWith(resourceUrl("decks/"))) {
    if (url.pathname.endsWith(".json")) {
      event.respondWith(
        fetchDeckManifest(req).then((response) => response || new Response(
          JSON.stringify({ error: "Deck manifest unavailable" }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        )),
      );
      return;
    }
    const image = fetchDeckImage(req);
    // Register while dispatching the event, not after asynchronous cache lookup.
    event.waitUntil(image.lifetime);
    event.respondWith(image.response);
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(() => caches.open(APP_CACHE).then(cache => cache.match(BASE))),
    );
    return;
  }

  event.respondWith(
    caches.open(APP_CACHE).then(cache => cache.match(req)).then((cached) => cached || fetch(req)),
  );
});
