const APP_ROUTES = {
  HOME: "/",
  DRAW: "/draw",
  INTERPRET: "/interpret",
  HISTORY: "/history",
  SETTINGS: "/settings",
  HELP: "/help/install-offline",
};

const DECK_DEFS = [
  {
    id: "cbd-tarot",
    label: "Tarot de Marseille (CBD)",
    manifestPath: "/decks/cbd-tarot/cbd-tarot.json",
    basePath: "/decks/cbd-tarot",
    cardback: "/decks/cbd-tarot/cardback.jpg",
  },
  {
    id: "rw-tarot",
    label: "Rider-Waite Deck",
    manifestPath: "/decks/rw-tarot/rw-tarot.json",
    basePath: "/decks/rw-tarot",
    cardback: "",
  },
];

const DECK_CACHE_STORE = "card_reader_cached_decks";
const DECK_CACHE_NAME = "deck-assets-v1";

const storage = {
  loadJSON(key, fallbackValue) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallbackValue;
    } catch (_) {
      return fallbackValue;
    }
  },
  load() {
    return {
      defaults: this.loadJSON("card_reader_defaults", {
        deckId: DECK_DEFS[0].id,
        cardCount: 3,
      }),
      readings: this.loadJSON("card_reader_readings", []),
      cachedDecks: this.loadJSON(DECK_CACHE_STORE, []),
    };
  },
  saveDefaults(defaults) {
    localStorage.setItem("card_reader_defaults", JSON.stringify(defaults));
  },
  saveReadings(readings) {
    localStorage.setItem("card_reader_readings", JSON.stringify(readings));
  },
  saveCachedDecks(deckIds) {
    localStorage.setItem(DECK_CACHE_STORE, JSON.stringify(deckIds));
  },
};

const appState = {
  network: navigator.onLine ? "online" : "offline",
  decks: [],
  defaults: { deckId: DECK_DEFS[0].id, cardCount: 3 },
  draft: {
    question: "",
    deckId: DECK_DEFS[0].id,
    cardCount: 3,
    drawnCards: [],
    revealed: {},
    interpretationText: "",
  },
  readings: [],
  historyFilter: {
    search: "",
    deckId: "all",
  },
  cachedDeckIds: new Set(),
  deckCacheStatus: {},
};

async function bootstrap() {
  await loadDecks();

  const loaded = storage.load();
  const validDeckIds = new Set(appState.decks.map((d) => d.id));
  const defaultDeckId = validDeckIds.has(loaded.defaults.deckId)
    ? loaded.defaults.deckId
    : DECK_DEFS[0].id;

  appState.defaults = {
    deckId: defaultDeckId,
    cardCount: clampCardCount(loaded.defaults.cardCount),
  };
  appState.readings = Array.isArray(loaded.readings) ? loaded.readings : [];
  appState.cachedDeckIds = new Set(Array.isArray(loaded.cachedDecks) ? loaded.cachedDecks : []);
  for (const deck of appState.decks) {
    appState.deckCacheStatus[deck.id] = appState.cachedDeckIds.has(deck.id) ? "cached" : "not-cached";
  }
  appState.draft.deckId = appState.defaults.deckId;
  appState.draft.cardCount = appState.defaults.cardCount;

  registerServiceWorker();

  window.addEventListener("popstate", renderCurrentRoute);
  window.addEventListener("online", () => {
    appState.network = "online";
    renderCurrentRoute();
  });
  window.addEventListener("offline", () => {
    appState.network = "offline";
    renderCurrentRoute();
  });

  renderCurrentRoute();
}

function clampCardCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(7, Math.floor(n)));
}

async function loadDecks() {
  const loadedDecks = [];
  for (const def of DECK_DEFS) {
    try {
      const res = await fetch(def.manifestPath);
      if (!res.ok) throw new Error(`manifest ${def.id} not found`);
      const manifest = await res.json();
      const cards = (Array.isArray(manifest) ? manifest : [])
        .filter((item) => item && item.filename)
        .map((item) => ({
          id: String(item.index ?? item.filename),
          name: String(item.name || item.filename),
          filename: item.filename,
          imagePath: `${def.basePath}/${item.filename}`,
        }));
      if (cards.length > 0) {
        loadedDecks.push({
          id: def.id,
          label: def.label,
          cardback: def.cardback,
          cards,
        });
      }
    } catch (_) {
      // Continue loading other decks.
    }
  }

  appState.decks = loadedDecks.length > 0
    ? loadedDecks
    : [{
      id: "fallback",
      label: "Fallback Deck",
      cardback: "",
      cards: [
        { id: "f-1", name: "Card One", filename: "", imagePath: "" },
        { id: "f-2", name: "Card Two", filename: "", imagePath: "" },
        { id: "f-3", name: "Card Three", filename: "", imagePath: "" },
      ],
    }];
}

function deckById(deckId) {
  return appState.decks.find((d) => d.id === deckId) || appState.decks[0];
}

function deckLabel(deckId) {
  return deckById(deckId).label;
}

function navigate(path) {
  history.pushState({}, "", path);
  renderCurrentRoute();
}

function parseRoute(pathname) {
  if (pathname === APP_ROUTES.HOME) return { name: "home" };
  if (pathname === APP_ROUTES.DRAW) return { name: "draw" };
  if (pathname === APP_ROUTES.INTERPRET) return { name: "interpret" };
  if (pathname === APP_ROUTES.HISTORY) return { name: "history" };
  if (pathname === APP_ROUTES.SETTINGS) return { name: "settings" };
  if (pathname === APP_ROUTES.HELP) return { name: "help" };

  const readingMatch = pathname.match(/^\/reading\/([^/]+)$/);
  if (readingMatch) return { name: "reading", readingId: readingMatch[1] };

  return { name: "not-found" };
}

function guardRoute(route) {
  if (route.name === "draw" && !canStartDraw()) return APP_ROUTES.HOME;
  if (route.name === "interpret" && appState.draft.drawnCards.length === 0) return APP_ROUTES.HOME;
  if (route.name === "reading") {
    const exists = appState.readings.some((r) => r.id === route.readingId);
    if (!exists) return APP_ROUTES.HISTORY;
  }
  return null;
}

function canStartDraw() {
  const q = appState.draft.question.trim();
  return q.length > 0 && appState.draft.cardCount >= 1 && appState.draft.cardCount <= 7;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

function renderCurrentRoute() {
  const route = parseRoute(window.location.pathname);
  const redirect = guardRoute(route);
  if (redirect) {
    history.replaceState({}, "", redirect);
    return renderCurrentRoute();
  }

  const app = document.getElementById("app");
  if (!app) return;

  switch (route.name) {
    case "home":
      app.innerHTML = renderHome();
      bindHome();
      break;
    case "draw":
      app.innerHTML = renderDraw();
      bindDraw();
      break;
    case "interpret":
      app.innerHTML = renderInterpret();
      bindInterpret();
      break;
    case "reading":
      app.innerHTML = renderReading(route.readingId);
      bindReading();
      break;
    case "history":
      app.innerHTML = renderHistory();
      bindHistory();
      break;
    case "settings":
      app.innerHTML = renderSettings();
      bindSettings();
      break;
    case "help":
      app.innerHTML = renderHelp();
      bindHelp();
      break;
    default:
      app.innerHTML = "<section class='panel'><h2>Not Found</h2></section>";
  }
}

function networkBadge() {
  return appState.network === "online"
    ? "<span class='pill'>Online</span>"
    : "<span class='pill'>Offline</span>";
}

function renderShellActions() {
  return `
    <div class="button-row">
      <button class="secondary" data-nav="${APP_ROUTES.HOME}">Home</button>
      <button class="secondary" data-nav="${APP_ROUTES.HISTORY}">History</button>
      <button class="secondary" data-nav="${APP_ROUTES.SETTINGS}">Settings</button>
      <button class="secondary" data-nav="${APP_ROUTES.HELP}">Install Help</button>
    </div>
  `;
}

function bindShellActions() {
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => navigate(el.getAttribute("data-nav")));
  });
}

function renderHome() {
  const deckOptions = appState.decks.map((deck) => {
    const selected = deck.id === appState.draft.deckId ? "selected" : "";
    return `<option value="${deck.id}" ${selected}>${escapeHtml(deck.label)}</option>`;
  }).join("");

  return `
    <section class="panel">
      <h2>New Reading ${networkBadge()}</h2>
      <div class="form-grid">
        <label>Question
          <input id="question" type="text" value="${escapeHtml(appState.draft.question)}" />
        </label>
        <label>Deck
          <select id="deck">${deckOptions}</select>
        </label>
        <label>Cards
          <select id="card-count">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}" ${n === appState.draft.cardCount ? "selected" : ""}>${n}</option>`).join("")}</select>
        </label>
      </div>
      <div class="button-row">
        <button id="start-draw">Start Draw</button>
      </div>
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindHome() {
  bindShellActions();
  document.getElementById("question")?.addEventListener("input", (e) => {
    appState.draft.question = e.target.value;
  });
  document.getElementById("deck")?.addEventListener("change", (e) => {
    appState.draft.deckId = e.target.value;
  });
  document.getElementById("card-count")?.addEventListener("change", (e) => {
    appState.draft.cardCount = clampCardCount(e.target.value);
  });
  document.getElementById("start-draw")?.addEventListener("click", async () => {
    if (!canStartDraw()) return;
    await cacheDeckAssets(appState.draft.deckId);
    appState.draft.drawnCards = drawCards(appState.draft.deckId, appState.draft.cardCount);
    appState.draft.revealed = {};
    navigate(APP_ROUTES.DRAW);
  });
}

function drawCards(deckId, count) {
  const deck = deckById(deckId);
  const bag = [...deck.cards];
  const picked = [];
  const drawCount = Math.min(count, bag.length);

  while (picked.length < drawCount) {
    const idx = Math.floor(Math.random() * bag.length);
    const card = bag.splice(idx, 1)[0];
    picked.push({
      id: card.id,
      name: card.name,
      filename: card.filename,
      imagePath: card.imagePath,
      position: picked.length + 1,
    });
  }
  return picked;
}

function renderDraw() {
  const deck = deckById(appState.draft.deckId);
  const slots = appState.draft.drawnCards.map((card, idx) => {
    const isRevealed = Boolean(appState.draft.revealed[idx]);
    if (isRevealed) {
      return `
        <button class="card-slot secondary" data-reveal="${idx}">
          ${card.imagePath ? `<img class="card-image" src="${escapeHtml(card.imagePath)}" alt="${escapeHtml(card.name)}" loading="lazy" />` : ""}
          <span>${escapeHtml(card.name)}</span>
        </button>
      `;
    }

    return `
      <button class="card-slot secondary" data-reveal="${idx}">
        ${deck.cardback ? `<img class="card-image" src="${escapeHtml(deck.cardback)}" alt="Card back" loading="lazy" />` : "<span>Face Down</span>"}
      </button>
    `;
  }).join("");

  return `
    <section class="panel">
      <h2>Draw Cards ${networkBadge()}</h2>
      <p class="muted">${escapeHtml(appState.draft.question)}</p>
      <p class="muted">Deck: ${escapeHtml(deck.label)}</p>
      <div class="cards">${slots}</div>
      <div class="button-row">
        <button id="reveal-all" class="secondary">Reveal All</button>
        <button id="to-interpret">Continue</button>
      </div>
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindDraw() {
  bindShellActions();
  document.querySelectorAll("[data-reveal]").forEach((el) => {
    el.addEventListener("click", () => {
      const idx = Number(el.getAttribute("data-reveal"));
      appState.draft.revealed[idx] = true;
      renderCurrentRoute();
    });
  });
  document.getElementById("reveal-all")?.addEventListener("click", () => {
    appState.draft.drawnCards.forEach((_, idx) => {
      appState.draft.revealed[idx] = true;
    });
    renderCurrentRoute();
  });
  document.getElementById("to-interpret")?.addEventListener("click", () => {
    navigate(APP_ROUTES.INTERPRET);
  });
}

function renderInterpret() {
  return `
    <section class="panel">
      <h2>Interpretation ${networkBadge()}</h2>
      <p class="muted">${escapeHtml(appState.draft.question)}</p>
      <p>${appState.draft.drawnCards.map((c) => escapeHtml(c.name)).join(", ")}</p>
      <label>Interpretation
        <textarea id="interpretation">${escapeHtml(appState.draft.interpretationText)}</textarea>
      </label>
      <div class="button-row">
        <button id="save-reading" ${appState.network === "offline" ? "disabled" : ""}>Save Reading</button>
      </div>
      ${appState.network === "offline" ? "<p class='muted'>Saving is online-only. Share -> Save to File is still available for existing readings.</p>" : ""}
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindInterpret() {
  bindShellActions();
  document.getElementById("interpretation")?.addEventListener("input", (e) => {
    appState.draft.interpretationText = e.target.value;
  });
  document.getElementById("save-reading")?.addEventListener("click", () => {
    if (appState.network === "offline") return;
    const id = `r-${Date.now()}`;
    const reading = {
      id,
      createdAt: new Date().toISOString(),
      question: appState.draft.question,
      deckId: appState.draft.deckId,
      deckLabel: deckLabel(appState.draft.deckId),
      cardCount: appState.draft.cardCount,
      cards: appState.draft.drawnCards,
      interpretation: appState.draft.interpretationText,
    };
    appState.readings.unshift(reading);
    storage.saveReadings(appState.readings);
    navigate(`/reading/${id}`);
  });
}

function renderReading(readingId) {
  const reading = appState.readings.find((r) => r.id === readingId);
  if (!reading) return "<section class='panel'><h2>Reading not found</h2></section>";

  return `
    <section class="panel">
      <h2>Reading Detail ${networkBadge()}</h2>
      <p><strong>Date:</strong> ${new Date(reading.createdAt).toLocaleString()}</p>
      <p><strong>Deck:</strong> ${escapeHtml(reading.deckLabel || deckLabel(reading.deckId))}</p>
      <p><strong>Question:</strong> ${escapeHtml(reading.question)}</p>
      <p><strong>Cards:</strong> ${reading.cards.map((c) => escapeHtml(c.name)).join(", ")}</p>
      <p><strong>Interpretation:</strong></p>
      <p>${escapeHtml(reading.interpretation || "(none)")}</p>
      <div class="button-row">
        <button id="share-reading" class="secondary">Share Reading</button>
      </div>
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindReading() {
  bindShellActions();
  document.getElementById("share-reading")?.addEventListener("click", () => {
    const route = parseRoute(window.location.pathname);
    const reading = appState.readings.find((r) => r.id === route.readingId);
    if (!reading) return;
    openShareSheet({ kind: "reading", reading });
  });
}

function filteredReadings() {
  return appState.readings.filter((r) => {
    const deckMatches = appState.historyFilter.deckId === "all" || r.deckId === appState.historyFilter.deckId;
    if (!deckMatches) return false;

    const q = appState.historyFilter.search.trim().toLowerCase();
    if (!q) return true;

    return r.question.toLowerCase().includes(q)
      || (r.interpretation || "").toLowerCase().includes(q)
      || (r.deckLabel || deckLabel(r.deckId)).toLowerCase().includes(q);
  });
}

function renderHistory() {
  const deckOptions = [
    "<option value='all'>All Decks</option>",
    ...appState.decks.map((d) => `<option value="${d.id}" ${d.id === appState.historyFilter.deckId ? "selected" : ""}>${escapeHtml(d.label)}</option>`),
  ].join("");

  const list = filteredReadings().length > 0
    ? filteredReadings().map((r) => `
      <li>
        <button class="secondary" data-reading-id="${r.id}">
          ${new Date(r.createdAt).toLocaleDateString()} • ${escapeHtml(r.deckLabel || deckLabel(r.deckId))} • ${escapeHtml(r.question.slice(0, 48))}
        </button>
      </li>`).join("")
    : "<li class='muted'>No readings match this filter.</li>";

  return `
    <section class="panel">
      <h2>History ${networkBadge()}</h2>
      <div class="form-grid">
        <label>Search
          <input id="history-search" type="text" value="${escapeHtml(appState.historyFilter.search)}" placeholder="Search question or interpretation" />
        </label>
        <label>Deck
          <select id="history-deck">${deckOptions}</select>
        </label>
      </div>
      <ul>${list}</ul>
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindHistory() {
  bindShellActions();
  document.getElementById("history-search")?.addEventListener("input", (e) => {
    appState.historyFilter.search = e.target.value;
    renderCurrentRoute();
  });
  document.getElementById("history-deck")?.addEventListener("change", (e) => {
    appState.historyFilter.deckId = e.target.value;
    renderCurrentRoute();
  });
  document.querySelectorAll("[data-reading-id]").forEach((el) => {
    el.addEventListener("click", () => {
      navigate(`/reading/${el.getAttribute("data-reading-id")}`);
    });
  });
}

function renderSettings() {
  const cacheRows = appState.decks.map((deck) => {
    const status = appState.deckCacheStatus[deck.id] || "not-cached";
    return `<li>${escapeHtml(deck.label)}: <span class="pill">${escapeHtml(status)}</span></li>`;
  }).join("");

  return `
    <section class="panel">
      <h2>Settings / Decks ${networkBadge()}</h2>
      <div class="form-grid">
        <label>Default Deck
          <select id="default-deck">${appState.decks.map((d) => `<option value="${d.id}" ${d.id === appState.defaults.deckId ? "selected" : ""}>${escapeHtml(d.label)}</option>`).join("")}</select>
        </label>
        <label>Default Card Count
          <select id="default-count">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}" ${n === appState.defaults.cardCount ? "selected" : ""}>${n}</option>`).join("")}</select>
        </label>
      </div>
      <div class="button-row">
        <button id="save-defaults">Save Defaults</button>
        <button id="clear-cache" class="secondary">Clear Deck Cache</button>
        <button id="share-archive" class="secondary">Share Archive</button>
      </div>
      <p><strong>Deck cache status</strong></p>
      <ul>${cacheRows}</ul>
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindSettings() {
  bindShellActions();
  document.getElementById("save-defaults")?.addEventListener("click", () => {
    appState.defaults = {
      deckId: document.getElementById("default-deck").value,
      cardCount: clampCardCount(document.getElementById("default-count").value),
    };
    storage.saveDefaults(appState.defaults);
    appState.draft.deckId = appState.defaults.deckId;
    appState.draft.cardCount = appState.defaults.cardCount;
  });
  document.getElementById("clear-cache")?.addEventListener("click", async () => {
    await clearDeckCache();
    renderCurrentRoute();
  });
  document.getElementById("share-archive")?.addEventListener("click", () => {
    openShareSheet({ kind: "archive" });
  });
}

function renderHelp() {
  return `
    <section class="panel">
      <h2>Install & Offline Help</h2>
      <p><strong>iOS:</strong> Share -> Add to Home Screen</p>
      <p><strong>Android:</strong> Add to Home Screen from browser menu</p>
      <p><strong>Desktop:</strong> Use browser install option.</p>
      <p><strong>Deck Caching:</strong> Deck assets are cached on first use per deck.</p>
      <p><strong>Offline:</strong> Existing readings can be shared to file offline; message/email sharing needs internet.</p>
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindHelp() {
  bindShellActions();
}

async function cacheDeckAssets(deckId) {
  if (!("caches" in window)) return;
  const deck = deckById(deckId);
  if (!deck || appState.deckCacheStatus[deckId] === "cached") return;

  appState.deckCacheStatus[deckId] = "caching";
  renderCurrentRoute();
  try {
    const cache = await caches.open(DECK_CACHE_NAME);
    const urls = deck.cards.map((card) => card.imagePath);
    if (deck.cardback) urls.push(deck.cardback);
    await cache.addAll(urls);
    appState.cachedDeckIds.add(deckId);
    storage.saveCachedDecks([...appState.cachedDeckIds]);
    appState.deckCacheStatus[deckId] = "cached";
  } catch (_) {
    appState.deckCacheStatus[deckId] = "error";
  }
}

async function clearDeckCache() {
  if ("caches" in window) {
    await caches.delete(DECK_CACHE_NAME);
  }
  appState.cachedDeckIds = new Set();
  storage.saveCachedDecks([]);
  for (const deck of appState.decks) {
    appState.deckCacheStatus[deck.id] = "not-cached";
  }
}

function openShareSheet(params) {
  const { kind } = params;
  const isArchive = kind === "archive";
  const title = isArchive ? "Share Archive" : "Share Reading";
  const subtitle = isArchive
    ? "Choose how to share your full reading archive"
    : "Choose how to share this reading";

  const disabled = appState.network === "offline";
  const body = `
    <div class="share-backdrop" id="share-backdrop">
      <section class="share-modal">
        <h3>${title}</h3>
        <p class="muted">${subtitle}</p>
        ${disabled ? "<p class='muted'>You're offline. Save to File is available; message and email sharing need internet.</p>" : ""}
        <div class="share-option">
          <h4>Save to File</h4>
          <p class="muted">${isArchive ? "Download full archive as JSON or Text" : "Download as JSON or Text"}</p>
          <div class="button-row">
            <button data-share="save-text">Save as Text</button>
            <button class="secondary" data-share="save-json">Save as JSON</button>
          </div>
        </div>
        <div class="share-option">
          <h4>Send as Message ${disabled ? "<span class='pill'>Online required</span>" : ""}</h4>
          <p class="muted">Send using your device's share options</p>
          <button data-share="message" ${disabled ? "disabled" : ""}>Send as Message</button>
        </div>
        <div class="share-option">
          <h4>Send as Email ${disabled ? "<span class='pill'>Online required</span>" : ""}</h4>
          <p class="muted">Open your email app with this content</p>
          <button data-share="email" ${disabled ? "disabled" : ""}>Send as Email</button>
        </div>
        <div class="button-row">
          <button class="secondary" data-share="close">Close</button>
        </div>
      </section>
    </div>
  `;

  document.body.insertAdjacentHTML("beforeend", body);
  const backdrop = document.getElementById("share-backdrop");
  if (!backdrop) return;

  function closeSheet() {
    backdrop.remove();
  }

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeSheet();
  });

  backdrop.querySelectorAll("[data-share]").forEach((button) => {
    button.addEventListener("click", async () => {
      const action = button.getAttribute("data-share");
      if (action === "close") {
        closeSheet();
        return;
      }

      const payload = isArchive
        ? buildArchivePayload()
        : buildReadingPayload(params.reading);
      if (!payload) {
        alert("No readings available to share yet.");
        closeSheet();
        return;
      }

      if (action === "save-text") {
        downloadFile(payload.textFilename, payload.textContent, "text/plain;charset=utf-8");
        closeSheet();
        return;
      }
      if (action === "save-json") {
        downloadFile(payload.jsonFilename, payload.jsonContent, "application/json;charset=utf-8");
        closeSheet();
        return;
      }

      if (action === "message") {
        await sendAsMessage(payload.shareTitle, payload.textContent);
        return;
      }
      if (action === "email") {
        sendAsEmail(payload.emailSubject, payload.textContent);
      }
    });
  });
}

function buildReadingPayload(reading) {
  if (!reading) return null;
  const date = localDate(reading.createdAt);
  const deckSlug = slugify(reading.deckLabel || deckLabel(reading.deckId));
  const questionSlug = slugify(reading.question).slice(0, 36) || "untitled";
  const base = `reading-${date}-${deckSlug}-${questionSlug}`;
  const cardList = reading.cards.map((card) => `- ${card.position}. ${card.name}`).join("\n");
  const textContent = [
    "Question:",
    reading.question,
    "",
    "Deck:",
    reading.deckLabel || deckLabel(reading.deckId),
    "",
    `Cards (${reading.cards.length}):`,
    cardList,
    "",
    "Interpretation:",
    reading.interpretation || "",
    "",
    "Created:",
    reading.createdAt,
  ].join("\n");

  const jsonObject = {
    version: "1.0",
    reading,
  };

  return {
    shareTitle: `Reading - ${date} - ${reading.deckLabel || deckLabel(reading.deckId)}`,
    emailSubject: `Reading - ${date} - ${reading.deckLabel || deckLabel(reading.deckId)}`,
    textFilename: `${base}.txt`,
    jsonFilename: `${base}.json`,
    textContent,
    jsonContent: JSON.stringify(jsonObject, null, 2),
  };
}

function buildArchivePayload() {
  if (appState.readings.length === 0) return null;
  const stamp = localTimestamp(new Date().toISOString());
  const textFilename = `reading-archive-${stamp}.txt`;
  const jsonFilename = `reading-archive-${stamp}.json`;
  const header = [
    "Reading Archive",
    `Total Readings: ${appState.readings.length}`,
    `Exported: ${new Date().toISOString()}`,
    "",
  ];

  const blocks = appState.readings.map((reading, index) => {
    const cards = reading.cards.map((card) => card.name).join(", ");
    return [
      "---",
      `Reading ${index + 1}`,
      `Date: ${reading.createdAt}`,
      `Deck: ${reading.deckLabel || deckLabel(reading.deckId)}`,
      `Question: ${reading.question}`,
      `Cards: ${cards}`,
      "Interpretation:",
      reading.interpretation || "",
      "",
    ].join("\n");
  });

  const jsonObject = {
    version: "1.0",
    exportedAt: new Date().toISOString(),
    totalReadings: appState.readings.length,
    readings: appState.readings,
  };

  return {
    shareTitle: `Reading Archive - ${localDate(new Date().toISOString())}`,
    emailSubject: `Reading Archive - ${localDate(new Date().toISOString())}`,
    textFilename,
    jsonFilename,
    textContent: header.concat(blocks).join("\n"),
    jsonContent: JSON.stringify(jsonObject, null, 2),
  };
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = sanitizeFilename(filename);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function sendAsMessage(title, text) {
  if (!navigator.share) {
    alert("Messaging share is not available on this device. You can Save to File instead.");
    return;
  }
  try {
    await navigator.share({ title, text });
  } catch (error) {
    if (error && error.name === "AbortError") {
      return;
    }
    alert("Couldn't open sharing options. You can Save to File instead.");
  }
}

function sendAsEmail(subject, body) {
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.location.href = mailto;
}

function sanitizeFilename(filename) {
  return filename
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 96);
}

function slugify(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-");
}

function localDate(isoValue) {
  const d = new Date(isoValue);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function localTimestamp(isoValue) {
  const d = new Date(isoValue);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${y}${m}${day}-${hh}${mm}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

bootstrap();
