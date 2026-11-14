import test from "node:test";
import assert from "node:assert/strict";
import { cacheDeckForOffline, findCachedDeckIds, DECK_CACHE_NAME } from "./deck-cache.js";

const deck = {
  id: "custom", manifestPath: "/decks/custom/custom.json", cardback: "/decks/custom/back.jpg",
  cards: [{ imagePath: "/decks/custom/one.jpg" }, { imagePath: "/decks/custom/two.jpg" }],
};
const definition = { id: deck.id, manifestPath: deck.manifestPath, basePath: "/decks/custom", cardback: deck.cardback };
const definitions = [definition];
const manifest = { cards: [{ filename: "one.jpg" }, { filename: "two.jpg" }] };
const requiredUrls = ["/api/decks", deck.manifestPath, deck.cardback, ...deck.cards.map((card) => card.imagePath)];
function memoryCache() {
  const entries = new Map();
  return {
    entries,
    async open(name) { assert.equal(name, DECK_CACHE_NAME); return this; },
    async addAll(requests) {
      for (const request of requests) {
        assert.equal(request.cache, "reload");
        entries.set(new URL(request.url).pathname, new Response("image"));
      }
    },
    async put(url, response) { entries.set(url, response.clone()); },
    async match(url) { return entries.get(url)?.clone(); },
  };
}
const fetchManifest = async (url, options) => {
  assert.equal(url, deck.manifestPath);
  assert.equal(options.cache, "reload");
  return Response.json(manifest);
};
const prepare = (cache) => cacheDeckForOffline(deck, definitions, cache, fetchManifest);

test("offline recaching includes discovery, valid manifest, back and every card", async () => {
  const cache = memoryCache();
  await prepare(cache);
  assert.deepEqual([...cache.entries.keys()].sort(), [...requiredUrls].sort());
  assert.deepEqual(await (await cache.match("/api/decks")).json(), definitions);
  assert.deepEqual(await (await cache.match(deck.manifestPath)).json(), manifest);
  assert.deepEqual([...await findCachedDeckIds([deck], cache)], ["custom"]);
});

test("every asset is required, not just the first card or back", async () => {
  for (const missing of requiredUrls) {
    const cache = memoryCache();
    await prepare(cache);
    cache.entries.delete(missing);
    assert.equal((await findCachedDeckIds([deck], cache)).size, 0, missing);
  }
});

test("recaching downloads a card added to the manifest after the page loaded", async () => {
  const cache = memoryCache();
  const updated = { cards: [...manifest.cards, { filename: "three.jpg" }] };
  await cacheDeckForOffline(deck, definitions, cache, async () => Response.json(updated));
  assert.ok(cache.entries.has("/decks/custom/three.jpg"));
  assert.deepEqual([...await findCachedDeckIds([deck], cache)], ["custom"]);
  cache.entries.delete("/decks/custom/three.jpg");
  assert.equal((await findCachedDeckIds([deck], cache)).size, 0, "readiness checks cached manifest, not old deck.cards");
});

test("an older complete offline manifest does not advertise newly loaded cards as ready", async () => {
  const cache = memoryCache();
  await prepare(cache);
  const currentDeck = { ...deck, cards: [...deck.cards, { imagePath: "/decks/custom/three.jpg" }] };
  assert.equal((await findCachedDeckIds([currentDeck], cache)).size, 0);
});

test("eviction and unavailable caches never retain stale ready flags", async () => {
  const cache = memoryCache();
  await prepare(cache);
  cache.entries.clear();
  assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
  assert.equal((await findCachedDeckIds([deck], null)).size, 0);
  assert.equal((await findCachedDeckIds([deck], { open() { throw new Error("denied"); } })).size, 0);
});

test("malformed or mismatched discovery cannot claim a deck is ready", async () => {
  for (const body of ["not json", "{}", "[]", JSON.stringify([{ id: "custom", manifestPath: "/other.json" }])]) {
    const cache = memoryCache();
    await prepare(cache);
    cache.entries.set("/api/decks", new Response(body));
    assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
  }
});

test("failed downloads do not advertise successful offline caching", async () => {
  const cache = memoryCache();
  cache.addAll = async () => { throw new Error("missing card"); };
  await assert.rejects(prepare(cache), /missing card/);
  assert.equal(cache.entries.has("/api/decks"), false);
});

test("unavailable, malformed, and unsafe manifests are rejected", async () => {
  for (const response of [new Response("missing", { status: 404 }), new Response("not json"), Response.json({}), Response.json([{ filename: "../escape.jpg" }])]) {
    const cache = memoryCache();
    await assert.rejects(cacheDeckForOffline(deck, definitions, cache, async () => response.clone()));
    assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
  }
});

test("corrupt cached manifest is not ready", async () => {
  const cache = memoryCache();
  await prepare(cache);
  cache.entries.set(deck.manifestPath, new Response("not json"));
  assert.equal((await findCachedDeckIds([deck], cache)).size, 0);
});

test("synthetic fallback decks cannot be marked ready for offline use", async () => {
  await assert.rejects(cacheDeckForOffline({ id: "fallback", cards: [] }, [], memoryCache(), fetchManifest), /metadata/);
});
