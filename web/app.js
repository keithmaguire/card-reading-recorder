const APP_ROUTES = {
  HOME: "/",
  NEW: "/new",
  DRAW: "/draw",
  BROWSE: "/browse",
  HISTORY: "/history",
  SETTINGS: "/settings",
  HELP: "/help/install-offline",
};

const LEGACY_DECK_DEFS = [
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
const QUESTION_PLACEHOLDER = "The question for this reading";

let drawEntranceDone = false;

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
        deckId: "",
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
  defaults: { deckId: "", cardCount: 3 },
  draft: {
    question: "",
    deckId: "",
    cardCount: 3,
    drawnCards: [],
    revealed: {},
    zoomedCardIndex: null,
    stage: "draw",
    interpretationText: "",
  },
  readings: [],
  historyFilter: {
    search: "",
    deckId: "all",
  },
  browse: {
    deckId: "",
    cardIndex: 0,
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
    : appState.decks[0].id;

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
    renderCurrentRoute(true);
  });
  window.addEventListener("offline", () => {
    appState.network = "offline";
    renderCurrentRoute(true);
  });
  window.addEventListener("keydown", handleGlobalKeydown);
  bindHeaderNavigation();

  renderCurrentRoute();
}

function clampCardCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(7, Math.floor(n)));
}

async function loadDecks() {
  const discoveredDefs = await fetchDeckDefinitions();
  const loadedDecks = [];
  for (const def of discoveredDefs) {
    try {
      const res = await fetch(def.manifestPath);
      if (!res.ok) throw new Error(`manifest ${def.id} not found`);
      const manifest = await res.json();
      const manifestMeta = Array.isArray(manifest) ? {} : (manifest || {});
      const manifestCards = Array.isArray(manifest)
        ? manifest
        : (Array.isArray(manifestMeta.cards) ? manifestMeta.cards : []);
      const cards = manifestCards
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
          label: String(manifestMeta.menuName || def.label || def.id),
          cardback: def.cardback,
          description: String(manifestMeta.description || ""),
          license: String(manifestMeta.license || ""),
          attribution: String(manifestMeta.attribution || ""),
          url: String(manifestMeta.url || ""),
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

async function fetchDeckDefinitions() {
  try {
    const res = await fetch("/api/decks");
    if (!res.ok) throw new Error("deck discovery failed");
    const raw = await res.json();
    const defs = Array.isArray(raw) ? raw : [];
    const normalized = defs
      .filter((d) => d && d.id && d.manifestPath && d.basePath && d.cardback)
      .map((d) => ({
        id: String(d.id),
        label: String(d.label || d.id),
        manifestPath: String(d.manifestPath),
        basePath: String(d.basePath),
        cardback: String(d.cardback),
      }));
    if (normalized.length > 0) return normalized;
  } catch (_) {
    // Fall through to legacy definitions.
  }
  return LEGACY_DECK_DEFS;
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
  if (pathname === APP_ROUTES.NEW) return { name: "new" };
  if (pathname === APP_ROUTES.DRAW) return { name: "draw" };
  if (pathname === APP_ROUTES.BROWSE) return { name: "browse" };
  if (pathname === "/interpret") return { name: "legacy-interpret" };
  if (pathname === APP_ROUTES.HISTORY) return { name: "history" };
  if (pathname === APP_ROUTES.SETTINGS) return { name: "settings" };
  if (pathname === APP_ROUTES.HELP) return { name: "settings" };

  const readingMatch = pathname.match(/^\/reading\/([^/]+)$/);
  if (readingMatch) return { name: "reading", readingId: readingMatch[1] };

  return { name: "not-found" };
}

function guardRoute(route) {
  if (route.name === "draw" && !canStartDraw()) return APP_ROUTES.NEW;
  if (route.name === "legacy-interpret") return APP_ROUTES.DRAW;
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

function renderCurrentRoute(preserveScroll = false) {
  const route = parseRoute(window.location.pathname);
  const redirect = guardRoute(route);
  if (redirect) {
    history.replaceState({}, "", redirect);
    return renderCurrentRoute(preserveScroll);
  }

  const app = document.getElementById("app");
  if (!app) return;
  const savedScroll = preserveScroll ? window.scrollY : 0;
  document.body.classList.toggle("zoom-open", appState.draft.zoomedCardIndex !== null);

  switch (route.name) {
    case "home":
      app.innerHTML = renderHome();
      bindHome();
      break;
    case "new":
      appState.draft.question = "";
      app.innerHTML = renderNew();
      bindNew();
      break;
    case "draw":
      app.innerHTML = renderDraw();
      bindDraw();
      if (!drawEntranceDone) {
        animateCardsEntrance();
        drawEntranceDone = true;
      }
      break;
    case "browse":
      if (!appState.browse.deckId) appState.browse.deckId = appState.decks[0]?.id || "";
      app.innerHTML = renderBrowse();
      bindBrowse();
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
    default:
      app.innerHTML = "<section class='panel'><h2>Not Found</h2></section>";
  }
  if (preserveScroll && savedScroll > 0) {
    window.scrollTo({ top: savedScroll, behavior: "instant" });
  }
  syncHeaderNavigation();
}

function networkBadge() {
  return appState.network === "online"
    ? "<span class='pill online'>Online</span>"
    : "<span class='pill offline'>Offline</span>";
}

function bindHeaderNavigation() {
  const menu = document.getElementById("header-menu");
  const toggle = document.getElementById("header-menu-toggle");
  if (!menu || !toggle) return;

  document.querySelectorAll("[data-header-nav]").forEach((el) => {
    el.addEventListener("click", () => {
      const target = el.getAttribute("data-header-nav");
      if (!target) return;
      closeHeaderMenu();
      if (window.location.pathname !== target) {
        navigate(target);
      }
    });
  });

  toggle.addEventListener("click", () => {
    const isOpen = menu.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(isOpen));
  });

  document.addEventListener("click", (event) => {
    if (!menu.classList.contains("open")) return;
    if (menu.contains(event.target) || toggle.contains(event.target)) return;
    closeHeaderMenu();
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 820) {
      closeHeaderMenu();
    }
  });
}

function closeHeaderMenu() {
  const menu = document.getElementById("header-menu");
  const toggle = document.getElementById("header-menu-toggle");
  if (!menu || !toggle) return;
  menu.classList.remove("open");
  toggle.setAttribute("aria-expanded", "false");
}

function syncHeaderNavigation() {
  const currentPath = window.location.pathname;
  document.querySelectorAll("[data-header-nav]").forEach((el) => {
    const target = el.getAttribute("data-header-nav");
    const active = target === currentPath || (currentPath === APP_ROUTES.HELP && target === APP_ROUTES.SETTINGS);
    el.classList.toggle("nav-active", Boolean(active));
  });
}

function renderBackButton(href) {
  return `<button class="back-btn" data-back="${escapeHtml(href)}" type="button" aria-label="Go back">&#8592; Back</button>`;
}

function renderSectionHeader(title, subtitle = "") {
  return `
    <header class="section-header">
      <div>
        <h2>${escapeHtml(title)}</h2>
        ${subtitle ? `<p class="section-subtitle">${escapeHtml(subtitle)}</p>` : ""}
      </div>
      ${networkBadge()}
    </header>
  `;
}

function renderHome() {
  const hasReadings = appState.readings.length > 0;
  return `
    <div class="landing-tiles">
      <button class="landing-tile landing-tile--new" id="tile-new">
        <span class="landing-tile-icon" aria-hidden="true">✦</span>
        <span class="landing-tile-title">New Reading</span>
        <span class="landing-tile-subtitle">Ask a question and draw your cards</span>
      </button>
      <button class="landing-tile landing-tile--history${hasReadings ? "" : " landing-tile--dim"}" id="tile-history">
        <span class="landing-tile-icon" aria-hidden="true">◈</span>
        <span class="landing-tile-title">Review Readings</span>
        <span class="landing-tile-subtitle">${hasReadings ? `${appState.readings.length} reading${appState.readings.length !== 1 ? "s" : ""} saved` : "No readings yet"}</span>
      </button>
      <button class="landing-tile landing-tile--browse" id="tile-browse">
        <span class="landing-tile-icon" aria-hidden="true">❖</span>
        <span class="landing-tile-title">Browse Cards</span>
        <span class="landing-tile-subtitle">Explore your decks card by card</span>
      </button>
    </div>
  `;
}

function bindHome() {
  document.getElementById("tile-new")?.addEventListener("click", () => navigate(APP_ROUTES.NEW));
  document.getElementById("tile-history")?.addEventListener("click", () => navigate(APP_ROUTES.HISTORY));
  document.getElementById("tile-browse")?.addEventListener("click", () => navigate(APP_ROUTES.BROWSE));
}

function renderNew() {
  const hasQuestion = appState.draft.question.trim().length > 0;
  const hasDeck = Boolean(appState.draft.deckId);
  const hasCount = Boolean(appState.draft.cardCount);

  const deckTiles = appState.decks.map((deck) => {
    const isSelected = deck.id === appState.draft.deckId;
    const previewImg = deck.cards[0]?.imagePath || deck.cardback || "";
    const previewAlt = deck.cards[0]?.name ? escapeHtml(deck.cards[0].name) : "";
    return `
      <button class="deck-tile${isSelected ? " selected" : ""}" data-deck-id="${escapeHtml(deck.id)}" type="button" aria-pressed="${isSelected}">
        ${previewImg ? `<img class="deck-tile-thumb" src="${escapeHtml(previewImg)}" alt="${previewAlt}" loading="lazy" />` : ""}
        <span class="deck-tile-name">${escapeHtml(deck.label)}</span>
      </button>
    `;
  }).join("");

  const countButtons = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    const isSelected = n === appState.draft.cardCount;
    return `<button class="count-btn${isSelected ? " selected" : ""}" data-count="${n}" type="button" aria-pressed="${isSelected}">${n}</button>`;
  }).join("");

  const showDeck = hasQuestion;
  const showCount = hasQuestion && hasDeck;
  const showDraw = hasQuestion && hasDeck && hasCount;

  return `
    <section class="panel">
      ${renderBackButton("/")}
      ${renderSectionHeader("New Reading")}

      <div class="home-step" id="home-step-question">
        <label class="home-question-label">
          <span class="home-step-eyebrow">What's your question?</span>
          <textarea id="question" rows="2" placeholder="${escapeHtml(QUESTION_PLACEHOLDER)}">${escapeHtml(appState.draft.question)}</textarea>
        </label>
      </div>

      <div class="home-step${showDeck ? "" : " step-hidden"}" id="home-step-deck">
        <p class="home-step-eyebrow">Choose a deck</p>
        <div class="deck-tiles" role="group" aria-label="Deck selection">${deckTiles}</div>
      </div>

      <div class="home-step${showCount ? "" : " step-hidden"}" id="home-step-count">
        <p class="home-step-eyebrow">How many cards?</p>
        <div class="count-buttons" role="group" aria-label="Card count">${countButtons}</div>
      </div>

      <div class="home-step${showDraw ? "" : " step-hidden"}" id="home-step-draw">
        <div class="button-row">
          <button id="start-draw">Draw cards</button>
        </div>
      </div>
    </section>
  `;
}

function showHomeStep(stepId) {
  const el = document.getElementById(stepId);
  if (!el || !el.classList.contains("step-hidden")) return;
  el.classList.remove("step-hidden");
  el.offsetHeight; // force reflow so animation triggers
  el.classList.add("step-revealed");
}

function hideHomeStep(stepId) {
  const el = document.getElementById(stepId);
  if (!el || el.classList.contains("step-hidden")) return;
  el.classList.remove("step-revealed");
  el.classList.add("step-hidden");
}

function bindNew() {
  const questionInput = document.getElementById("question");

  const startDraw = async () => {
    appState.draft.question = (questionInput?.value || "").trim();
    if (!canStartDraw()) return;
    await cacheDeckAssets(appState.draft.deckId);
    appState.draft.drawnCards = drawCards(appState.draft.deckId, appState.draft.cardCount);
    appState.draft.revealed = {};
    appState.draft.zoomedCardIndex = null;
    appState.draft.stage = "draw";
    appState.draft.interpretationText = "";
    drawEntranceDone = false;
    navigate(APP_ROUTES.DRAW);
  };

  const updateSteps = () => {
    const hasQ = (questionInput?.value || "").trim().length > 0;
    const hasDeck = Boolean(appState.draft.deckId);
    const hasCount = Boolean(appState.draft.cardCount);

    if (hasQ) {
      showHomeStep("home-step-deck");
      if (hasDeck) {
        showHomeStep("home-step-count");
        if (hasCount) showHomeStep("home-step-draw");
        else hideHomeStep("home-step-draw");
      } else {
        hideHomeStep("home-step-count");
        hideHomeStep("home-step-draw");
      }
    } else {
      hideHomeStep("home-step-deck");
      hideHomeStep("home-step-count");
      hideHomeStep("home-step-draw");
    }
  };

  questionInput?.addEventListener("input", (e) => {
    appState.draft.question = e.target.value;
  });

  questionInput?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    appState.draft.question = (questionInput.value || "").trim();
    const deckStepHidden = document.getElementById("home-step-deck")?.classList.contains("step-hidden");
    if (deckStepHidden && appState.draft.question.length > 0) {
      updateSteps();
    } else {
      startDraw();
    }
  });

  document.querySelectorAll(".deck-tile").forEach((el) => {
    el.addEventListener("click", () => {
      const deckId = el.getAttribute("data-deck-id");
      if (!deckId) return;
      appState.draft.deckId = deckId;
      document.querySelectorAll(".deck-tile").forEach((t) => {
        const isThis = t.getAttribute("data-deck-id") === deckId;
        t.classList.toggle("selected", isThis);
        t.setAttribute("aria-pressed", String(isThis));
      });
      updateSteps();
    });
  });

  document.querySelectorAll(".count-btn").forEach((el) => {
    el.addEventListener("click", () => {
      const count = clampCardCount(el.getAttribute("data-count"));
      appState.draft.cardCount = count;
      document.querySelectorAll(".count-btn").forEach((b) => {
        const isThis = Number(b.getAttribute("data-count")) === count;
        b.classList.toggle("selected", isThis);
        b.setAttribute("aria-pressed", String(isThis));
      });
      updateSteps();
    });
  });

  document.getElementById("start-draw")?.addEventListener("click", startDraw);

  document.querySelector(".back-btn")?.addEventListener("click", () => {
    navigate(document.querySelector(".back-btn").getAttribute("data-back"));
  });
}

function renderBrowse() {
  const deckTiles = appState.decks.map((deck) => {
    const isSelected = deck.id === appState.browse.deckId;
    const previewImg = deck.cards[0]?.imagePath || deck.cardback || "";
    const previewAlt = deck.cards[0]?.name ? escapeHtml(deck.cards[0].name) : "";
    return `
      <button class="deck-tile${isSelected ? " selected" : ""}" data-browse-deck="${escapeHtml(deck.id)}" type="button" aria-pressed="${isSelected}">
        ${previewImg ? `<img class="deck-tile-thumb" src="${escapeHtml(previewImg)}" alt="${previewAlt}" loading="lazy" />` : ""}
        <span class="deck-tile-name">${escapeHtml(deck.label)}</span>
      </button>
    `;
  }).join("");

  const deck = deckById(appState.browse.deckId);
  const cards = deck?.cards || [];
  const total = cards.length;
  const idx = Math.max(0, Math.min(appState.browse.cardIndex, total - 1));
  const card = cards[idx];

  const viewer = card ? `
    <div class="browse-viewer" id="browse-viewer">
      <div class="browse-card-wrap">
        ${card.imagePath
          ? `<img class="browse-card-image" src="${escapeHtml(card.imagePath)}" alt="${escapeHtml(card.name)}" />`
          : `<div class="browse-card-placeholder"></div>`}
      </div>
      <h3 class="browse-card-name">${escapeHtml(card.name)}</h3>
      <p class="browse-card-counter">${idx + 1} of ${total}</p>
      <div class="browse-nav">
        <button class="browse-nav-btn secondary" id="browse-prev" aria-label="Previous card" ${idx === 0 ? "disabled" : ""}>&#8592;</button>
        <div class="browse-nav-track">
          <div class="browse-nav-fill" style="width:${Math.round(((idx + 1) / total) * 100)}%"></div>
        </div>
        <button class="browse-nav-btn secondary" id="browse-next" aria-label="Next card" ${idx === total - 1 ? "disabled" : ""}>&#8594;</button>
      </div>
    </div>
  ` : "";

  return `
    <section class="panel">
      ${renderBackButton("/")}
      ${renderSectionHeader("Browse Cards")}
      <p class="home-step-eyebrow" style="margin-bottom:0.6rem">Choose a deck</p>
      <div class="deck-tiles" role="group" aria-label="Deck selection">${deckTiles}</div>
      ${viewer}
    </section>
  `;
}

let browseKeyHandler = null;

function bindBrowse() {
  const deck = deckById(appState.browse.deckId);
  const total = deck?.cards?.length || 0;

  const go = (delta) => {
    const next = Math.max(0, Math.min(appState.browse.cardIndex + delta, total - 1));
    if (next === appState.browse.cardIndex) return;
    appState.browse.cardIndex = next;
    renderCurrentRoute(true);
  };

  document.querySelectorAll("[data-browse-deck]").forEach((el) => {
    el.addEventListener("click", () => {
      const deckId = el.getAttribute("data-browse-deck");
      if (!deckId) return;
      appState.browse.deckId = deckId;
      appState.browse.cardIndex = 0;
      renderCurrentRoute(true);
    });
  });

  document.getElementById("browse-prev")?.addEventListener("click", () => go(-1));
  document.getElementById("browse-next")?.addEventListener("click", () => go(1));

  const browseViewer = document.getElementById("browse-viewer");
  if (browseViewer) {
    let browseSwipeStartX = 0;
    let browseSwipeActive = false;
    browseViewer.addEventListener("pointerdown", (e) => {
      browseSwipeStartX = e.clientX;
      browseSwipeActive = true;
    });
    browseViewer.addEventListener("pointerup", (e) => {
      if (!browseSwipeActive) return;
      browseSwipeActive = false;
      const dx = e.clientX - browseSwipeStartX;
      if (Math.abs(dx) > 40) {
        go(dx > 0 ? -1 : 1);
      }
    });
    browseViewer.addEventListener("pointercancel", () => {
      browseSwipeActive = false;
    });
  }

  document.querySelector(".back-btn")?.addEventListener("click", () => {
    navigate(document.querySelector(".back-btn").getAttribute("data-back"));
  });

  if (browseKeyHandler) document.removeEventListener("keydown", browseKeyHandler);
  browseKeyHandler = (e) => {
    if (parseRoute(window.location.pathname).name !== "browse") return;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); go(-1); }
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); go(1); }
  };
  document.addEventListener("keydown", browseKeyHandler);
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
  if (appState.draft.zoomedCardIndex !== null && !appState.draft.revealed[appState.draft.zoomedCardIndex]) {
    appState.draft.zoomedCardIndex = null;
  }

  const slots = appState.draft.drawnCards.map((card, idx) => {
    const isRevealed = Boolean(appState.draft.revealed[idx]);
    return `
      <button class="card-slot secondary${isRevealed ? " revealed" : ""}" data-reveal="${idx}">
        <div class="card-inner">
          <div class="card-face card-face-back">
            ${deck.cardback ? `<img class="card-image" src="${escapeHtml(deck.cardback)}" alt="Card back" loading="lazy" />` : "<span>Face Down</span>"}
          </div>
          <div class="card-face card-face-front">
            ${card.imagePath ? `<img class="card-image" src="${escapeHtml(card.imagePath)}" alt="${escapeHtml(card.name)}" loading="lazy" />` : ""}
            <span>${escapeHtml(card.name)}</span>
          </div>
        </div>
      </button>
    `;
  }).join("");

  return `
    <section class="panel">
      ${renderBackButton("/new")}
      ${renderSectionHeader(appState.draft.question || "Draw Cards")}
      <div class="cards" style="--draw-card-count:${Math.max(appState.draft.drawnCards.length, 1)}">${slots}</div>
      <div class="button-row">
        <button id="reveal-all" class="secondary">Reveal All</button>
        ${appState.draft.stage === "draw"
          ? "<button id='to-interpret'>Start your interpretation</button>"
          : "<button id='back-to-reveal' class='secondary'>Back</button>"}
      </div>
      ${appState.draft.stage === "interpret" ? `
      <hr class="separator">
      <label>Interpretation
        <textarea id="interpretation">${escapeHtml(appState.draft.interpretationText)}</textarea>
      </label>
      <div class="button-row">
        <button id="save-reading" ${appState.network === "offline" ? "disabled" : ""}>Save Reading</button>
      </div>
      ${appState.network === "offline" ? "<p class='muted'>Saving is online-only. Share -> Save to File is still available for existing readings.</p>" : ""}
      ` : ""}
    </section>
    ${renderCardZoomOverlay()}
  `;
}

function bindDraw() {
  document.querySelectorAll("[data-reveal]").forEach((el) => {
    el.addEventListener("mousedown", (event) => {
      event.preventDefault();
    });
    el.addEventListener("click", () => {
      const idx = Number(el.getAttribute("data-reveal"));
      if (appState.draft.revealed[idx]) {
        appState.draft.zoomedCardIndex = idx;
        renderCurrentRoute(true);
        return;
      }
      appState.draft.revealed[idx] = true;
      el.classList.add("revealed");
    });
  });
  document.getElementById("reveal-all")?.addEventListener("click", () => {
    appState.draft.drawnCards.forEach((_, idx) => {
      appState.draft.revealed[idx] = true;
    });
    document.querySelectorAll("[data-reveal]").forEach((el) => {
      el.classList.add("revealed");
    });
  });
  document.getElementById("to-interpret")?.addEventListener("click", () => {
    appState.draft.zoomedCardIndex = null;
    appState.draft.stage = "interpret";
    renderCurrentRoute(true);
  });
  document.getElementById("back-to-reveal")?.addEventListener("click", () => {
    appState.draft.zoomedCardIndex = null;
    appState.draft.stage = "draw";
    renderCurrentRoute(true);
  });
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
    appState.draft.zoomedCardIndex = null;
    appState.readings.unshift(reading);
    storage.saveReadings(appState.readings);
    navigate(`/reading/${id}`);
  });

  document.querySelector(".back-btn")?.addEventListener("click", () => {
    navigate(document.querySelector(".back-btn").getAttribute("data-back"));
  });

  bindCardZoomOverlay();
}

function renderCardZoomOverlay() {
  const idx = appState.draft.zoomedCardIndex;
  if (idx === null || idx < 0 || idx >= appState.draft.drawnCards.length) return "";

  const deck = deckById(appState.draft.deckId);
  const card = appState.draft.drawnCards[idx];
  const isRevealed = Boolean(appState.draft.revealed[idx]);
  const total = appState.draft.drawnCards.length;
  const countLabel = `${idx + 1} of ${total}`;
  const faceDownLabel = "Face down - click to turn over";

  return `
    <div class="card-zoom-backdrop" id="card-zoom-backdrop" role="dialog" aria-modal="true" aria-label="Card zoom view">
      <div class="card-zoom-stage" id="card-zoom-stage">
        <figure class="card-zoom-figure" id="card-zoom-figure">
          ${isRevealed
      ? `${card.imagePath ? `<img class="card-zoom-image" src="${escapeHtml(card.imagePath)}" alt="${escapeHtml(card.name)}" />` : "<div class='card-zoom-placeholder'>Revealed card</div>"}`
      : `
              <button class="card-zoom-flip" id="card-zoom-flip" type="button" aria-label="Turn card over">
                ${deck.cardback ? `<img class="card-zoom-image" src="${escapeHtml(deck.cardback)}" alt="Card back" />` : "<div class='card-zoom-placeholder'>Face Down</div>"}
              </button>
            `}
          <figcaption class="card-zoom-caption">
            ${isRevealed ? `<p class="zoom-card-name">${escapeHtml(card.name)}</p>` : `<strong>${faceDownLabel}</strong>`}
            <span class="muted">${countLabel} · Swipe left/right or use arrow keys · Swipe up/down or press Escape to close</span>
          </figcaption>
        </figure>
      </div>
    </div>
  `;
}

function getDrawnCardIndices() {
  return appState.draft.drawnCards
    .map((_, idx) => idx)
    .filter((idx) => idx >= 0);
}

function shiftZoomedCard(delta) {
  const indices = getDrawnCardIndices();
  if (indices.length <= 1) return;

  const current = appState.draft.zoomedCardIndex;
  const currentPos = indices.indexOf(current);
  if (currentPos < 0) return;

  const nextPos = (currentPos + delta + indices.length) % indices.length;
  appState.draft.zoomedCardIndex = indices[nextPos];
  renderCurrentRoute(true);
}

function closeCardZoom() {
  if (appState.draft.zoomedCardIndex === null) return;
  appState.draft.zoomedCardIndex = null;
  renderCurrentRoute(true);
}

function animateCardsEntrance() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll(".card-slot").forEach((el, i) => {
    el.classList.add("entering");
    el.style.animationDelay = `${i * 80}ms`;
  });
}

function bindCardZoomOverlay() {
  const backdrop = document.getElementById("card-zoom-backdrop");
  const figure = document.getElementById("card-zoom-figure");
  if (!backdrop || !figure) return;

  document.getElementById("card-zoom-flip")?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const idx = appState.draft.zoomedCardIndex;
    if (idx === null) return;
    appState.draft.revealed[idx] = true;
    renderCurrentRoute(true);
  });

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      closeCardZoom();
    }
  });

  figure.addEventListener("click", (event) => {
    event.stopPropagation();
  });

  const swipeState = { startX: 0, startY: 0 };
  const minSwipeDistance = 42;

  function onStart(x, y) {
    swipeState.startX = x;
    swipeState.startY = y;
  }

  function onEnd(x, y) {
    const dx = x - swipeState.startX;
    const dy = y - swipeState.startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (absX < minSwipeDistance && absY < minSwipeDistance) return;
    if (absX > absY) {
      shiftZoomedCard(dx < 0 ? 1 : -1);
      return;
    }
    closeCardZoom();
  }

  figure.addEventListener("touchstart", (event) => {
    const touch = event.changedTouches[0];
    if (!touch) return;
    onStart(touch.clientX, touch.clientY);
  }, { passive: true });
  figure.addEventListener("touchend", (event) => {
    const touch = event.changedTouches[0];
    if (!touch) return;
    onEnd(touch.clientX, touch.clientY);
  });

  let pointerActive = false;
  figure.addEventListener("pointerdown", (event) => {
    pointerActive = true;
    onStart(event.clientX, event.clientY);
  });
  figure.addEventListener("pointerup", (event) => {
    if (!pointerActive) return;
    pointerActive = false;
    onEnd(event.clientX, event.clientY);
  });
  figure.addEventListener("pointercancel", () => {
    pointerActive = false;
  });
}

function handleGlobalKeydown(event) {
  if (appState.draft.zoomedCardIndex === null) return;

  if (event.key === "Escape") {
    event.preventDefault();
    closeCardZoom();
    return;
  }

  if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    event.preventDefault();
    shiftZoomedCard(-1);
    return;
  }

  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    event.preventDefault();
    shiftZoomedCard(1);
  }
}

function renderReading(readingId) {
  const reading = appState.readings.find((r) => r.id === readingId);
  if (!reading) return "<section class='panel'><h2>Reading not found</h2></section>";

  const n = reading.cards.length;
  const deckName = escapeHtml(reading.deckLabel || deckLabel(reading.deckId));
  const date = new Date(reading.createdAt).toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const time = new Date(reading.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const cardSlots = reading.cards.map((card) => `
    <div class="reading-card-slot">
      ${card.imagePath
        ? `<img class="card-image reading-card-image" src="${escapeHtml(card.imagePath)}" alt="${escapeHtml(card.name)}" loading="lazy" />`
        : `<div class="reading-card-placeholder"></div>`}
      <span class="reading-card-name">${escapeHtml(card.name)}</span>
    </div>
  `).join("");
  const interpretation = (reading.interpretation || "").trim();

  return `
    <section class="panel reading-detail-panel">
      ${renderBackButton("/history")}
      <p class="reading-detail-meta">${date} · ${time} · ${deckName} · ${n} card${n !== 1 ? "s" : ""}</p>
      <h2 class="reading-detail-question">${escapeHtml(reading.question)}</h2>
      <div class="reading-detail-cards cards" style="--draw-card-count:${Math.max(n, 1)}">${cardSlots}</div>
      ${interpretation
        ? `<div class="reading-detail-interpretation"><p>${escapeHtml(interpretation).replace(/\n/g, "<br>")}</p></div>`
        : ""}
      <div class="button-row">
        <button id="share-reading" class="secondary">Share Reading</button>
      </div>
    </section>
  `;
}

function bindReading() {
  document.getElementById("share-reading")?.addEventListener("click", () => {
    const route = parseRoute(window.location.pathname);
    const reading = appState.readings.find((r) => r.id === route.readingId);
    if (!reading) return;
    openShareSheet({ kind: "reading", reading });
  });

  document.querySelector(".back-btn")?.addEventListener("click", () => {
    navigate(document.querySelector(".back-btn").getAttribute("data-back"));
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
    ? filteredReadings().map((r) => {
      const thumbs = r.cards.slice(0, 4).map((card) => {
        const src = card.imagePath || deckById(r.deckId)?.cardback || "";
        const alt = card.imagePath ? escapeHtml(card.name) : "";
        return src ? `<img class="journal-thumb" src="${escapeHtml(src)}" alt="${alt}" loading="lazy" />` : "";
      }).join("");

      const excerpt = (r.interpretation || "").trim();
      const deckName = escapeHtml(r.deckLabel || deckLabel(r.deckId));
      const dateStr = new Date(r.createdAt).toLocaleDateString();

      return `
        <li>
          <div class="reading-journal-card" data-reading-id="${r.id}">
            ${thumbs ? `<div class="journal-thumbs">${thumbs}</div>` : ""}
            <h3 class="journal-question">${escapeHtml(r.question)}</h3>
            ${excerpt ? `<p class="journal-excerpt">${escapeHtml(excerpt)}</p>` : ""}
            <div class="journal-meta">
              <span class="journal-deck-badge">${deckName}</span>
              <span class="journal-date">${dateStr}</span>
            </div>
            <button class="journal-delete" data-delete-reading-id="${r.id}" aria-label="Delete reading" title="Delete reading">
              <img src="/icons/cancelled-svgrepo-com.svg" alt="" />
            </button>
          </div>
        </li>`;
    }).join("")
    : "<li class='muted'>No readings match this filter.</li>";

  return `
    <section class="panel">
      ${renderBackButton("/")}
      ${renderSectionHeader("History", "Find and revisit previous readings.")}
      <div class="form-grid">
        <label>Search
          <input id="history-search" type="text" value="${escapeHtml(appState.historyFilter.search)}" placeholder="Search question or interpretation" />
        </label>
        <label>Deck
          <select id="history-deck">${deckOptions}</select>
        </label>
      </div>
      <ul class="reading-journal-list">${list}</ul>
    </section>
  `;
}

function bindHistory() {
  document.querySelector(".back-btn")?.addEventListener("click", () => {
    navigate(document.querySelector(".back-btn").getAttribute("data-back"));
  });

  document.getElementById("history-search")?.addEventListener("input", (e) => {
    appState.historyFilter.search = e.target.value;
    renderCurrentRoute(true);
  });
  document.getElementById("history-deck")?.addEventListener("change", (e) => {
    appState.historyFilter.deckId = e.target.value;
    renderCurrentRoute(true);
  });
  document.querySelectorAll("[data-reading-id]").forEach((el) => {
    el.addEventListener("click", () => {
      navigate(`/reading/${el.getAttribute("data-reading-id")}`);
    });
  });
  document.querySelectorAll("[data-delete-reading-id]").forEach((el) => {
    el.addEventListener("click", (event) => {
      event.stopPropagation();
      const readingId = el.getAttribute("data-delete-reading-id");
      if (!readingId) return;
      const reading = appState.readings.find((r) => r.id === readingId);
      const label = reading ? `"${reading.question || "(untitled)"}"` : "this reading";
      const confirmed = window.confirm(`Delete ${label} from history?`);
      if (!confirmed) return;
      appState.readings = appState.readings.filter((r) => r.id !== readingId);
      storage.saveReadings(appState.readings);
      renderCurrentRoute(true);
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
      ${renderBackButton("/")}
      ${renderSectionHeader("Settings & Decks", "Choose defaults and manage offline deck assets.")}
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
      <div class="settings-sections">
        <section class="share-option settings-section">
          <h4>Install & Offline Help</h4>
          <ul class="content-list">
            <li><strong>iOS:</strong> Share -> Add to Home Screen</li>
            <li><strong>Android:</strong> Add to Home Screen from browser menu</li>
            <li><strong>Desktop:</strong> Use browser install option</li>
            <li><strong>Offline:</strong> Existing readings can be shared to file offline; message/email sharing needs internet</li>
          </ul>
        </section>
        <section class="share-option settings-section">
          <h4>Add a New Deck</h4>
          <ul class="content-list">
            <li>Create a folder at <code>web/decks/&lt;deck-id&gt;</code> using lowercase kebab-case for <code>deck-id</code> (example: <code>my-art-deck</code>).</li>
            <li>Add a manifest named exactly <code>&lt;deck-id&gt;.json</code> in that folder (example: <code>my-art-deck.json</code>).</li>
            <li>Manifest format: a JSON object with <code>menuName</code>, <code>description</code>, <code>license</code>, <code>attribution</code>, optional <code>url</code>, and <code>cards</code> array.</li>
            <li>In <code>cards</code>, each card object must include <code>filename</code>, and can optionally include <code>index</code> and <code>name</code>.</li>
            <li>Place all card image files referenced by <code>filename</code> in the same deck folder.</li>
            <li>Add a required card back image named exactly <code>cardback.jpg</code> in the same folder.</li>
            <li>Refresh the app after adding files; decks are discovered automatically from the <code>web/decks</code> folder.</li>
          </ul>
        </section>
        <section class="share-option settings-section">
          <h4>Licenses & Attribution</h4>
          <ul class="content-list">
            <li><strong>Icons:</strong> Industrial Sharp UI Icons by Siemens (MIT License).</li>
            <li><strong>CBD Tarot de Marseille:</strong> Creative Commons BY-NC-SA 3.0 International. Credit: CBD Tarot de Marseille by Dr. Yoav Ben-Dov, <a href="https://www.cbdtarot.com" target="_blank" rel="noopener noreferrer">www.cbdtarot.com</a>.</li>
            <li><strong>Rider-Waite Tarot:</strong> Public Domain. Source: <a href="https://sacred-texts.com/tarot/index.htm" target="_blank" rel="noopener noreferrer">sacred-texts.com/tarot/index.htm</a>.</li>
          </ul>
        </section>
      </div>
      <p><strong>Deck cache status</strong></p>
      <ul class="content-list">${cacheRows}</ul>
    </section>
  `;
}

function bindSettings() {
  document.querySelector(".back-btn")?.addEventListener("click", () => {
    navigate(document.querySelector(".back-btn").getAttribute("data-back"));
  });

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
    renderCurrentRoute(true);
  });
  document.getElementById("share-archive")?.addEventListener("click", () => {
    openShareSheet({ kind: "archive" });
  });
}

async function cacheDeckAssets(deckId) {
  if (!("caches" in window)) return;
  const deck = deckById(deckId);
  if (!deck || appState.deckCacheStatus[deckId] === "cached") return;

  appState.deckCacheStatus[deckId] = "caching";
  renderCurrentRoute(true);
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

function renderReadingPreview(reading) {
  const date = new Date(reading.createdAt).toLocaleString();
  const deckName = escapeHtml(reading.deckLabel || deckLabel(reading.deckId));
  const n = reading.cards.length;
  const cardCount = `${n} card${n !== 1 ? "s" : ""}`;
  const interpretation = (reading.interpretation || "").trim();
  const cardThumbs = reading.cards
    .map((c) => c.imagePath
      ? `<img class="share-preview-thumb" src="${escapeHtml(c.imagePath)}" alt="${escapeHtml(c.name)}" title="${escapeHtml(c.name)}" loading="lazy" />`
      : `<span class="share-preview-thumb-label">${escapeHtml(c.name)}</span>`)
    .join("");

  return `
    <div class="share-preview">
      <p class="share-preview-meta">Reading for ${escapeHtml(date)}, ${deckName}, ${cardCount}.</p>
      <h4 class="share-preview-question">${escapeHtml(reading.question)}</h4>
      <div class="share-preview-thumbs">${cardThumbs}</div>
      ${interpretation ? `<p class="share-preview-interpretation">${escapeHtml(interpretation)}</p>` : ""}
    </div>
  `;
}

function openShareSheet(params) {
  const { kind } = params;
  const isArchive = kind === "archive";
  const disabled = appState.network === "offline";

  let body;

  if (!isArchive) {
    const reading = params.reading;
    const disabledAttr = disabled ? "disabled" : "";
    const onlinePill = disabled ? "<span class='pill offline'>Online required</span>" : "";
    body = `
      <div class="share-backdrop" id="share-backdrop">
        <section class="share-modal">
          <div class="share-modal-header">
            <h3>Share Reading</h3>
            <button class="share-close-btn" data-share="close" type="button" aria-label="Close">&#215;</button>
          </div>
          ${renderReadingPreview(reading)}
          <hr class="separator" style="margin:0">
          <div>
            <p class="share-how-label">Share as</p>
            <div class="share-actions">
              <button data-share="save-text">Save as Text</button>
              <button class="secondary" data-share="save-json">Save as JSON</button>
              <button data-share="message" ${disabledAttr}>Send as Message ${onlinePill}</button>
              <button data-share="email" ${disabledAttr}>Send as Email ${onlinePill}</button>
            </div>
            ${disabled ? "<p class='muted' style='margin-top:0.5rem;font-size:0.87rem'>Save to File works offline. Message and email sharing need internet.</p>" : ""}
          </div>
        </section>
      </div>
    `;
  } else {
    const archiveOptions = appState.readings.map((reading) => `
        <label class="archive-option">
          <input type="checkbox" data-archive-reading-id="${reading.id}" checked />
          <span>${escapeHtml(new Date(reading.createdAt).toLocaleDateString())} • ${escapeHtml(reading.question || "(untitled)")}</span>
        </label>
      `).join("");

    const disabledAttr = disabled ? "disabled" : "";
    body = `
      <div class="share-backdrop" id="share-backdrop">
        <section class="share-modal">
          <div class="share-modal-header">
            <h3>Share Archive</h3>
            <button class="share-close-btn" data-share="close" type="button" aria-label="Close">&#215;</button>
          </div>
          <p class="muted" style="margin:0">Choose one or more readings, then select how to share.</p>
          ${disabled ? "<p class='muted' style='margin:0;font-size:0.87rem'>Save to File works offline. Message and email sharing need internet.</p>" : ""}
          <div class="share-option archive-picker">
            <h4>Readings to include</h4>
            <div class="button-row">
              <button type="button" class="secondary" data-archive-select="all">Select All</button>
              <button type="button" class="secondary" data-archive-select="none">Select None</button>
            </div>
            <div class="archive-options" id="archive-options">
              ${archiveOptions || "<p class='muted'>No readings available.</p>"}
            </div>
          </div>
          <div class="share-option">
            <h4>Save to File</h4>
            <p class="muted">Download selected readings as JSON or Text</p>
            <div class="button-row">
              <button data-share="save-text">Save as Text</button>
              <button class="secondary" data-share="save-json">Save as JSON</button>
            </div>
          </div>
          <div class="share-option">
            <h4>Send as Message ${disabled ? "<span class='pill offline'>Online required</span>" : ""}</h4>
            <p class="muted">Send using your device's share options</p>
            <button data-share="message" ${disabledAttr}>Send as Message</button>
          </div>
          <div class="share-option">
            <h4>Send as Email ${disabled ? "<span class='pill offline'>Online required</span>" : ""}</h4>
            <p class="muted">Create an HTML email draft with inline card images</p>
            <button data-share="email" ${disabledAttr}>Send as Email</button>
          </div>
        </section>
      </div>
    `;
  }

  document.body.insertAdjacentHTML("beforeend", body);
  const backdrop = document.getElementById("share-backdrop");
  if (!backdrop) return;

  function closeSheet() {
    backdrop.remove();
  }

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) closeSheet();
  });

  function getSelectedArchiveIds() {
    return Array.from(backdrop.querySelectorAll("[data-archive-reading-id]:checked"))
      .map((input) => input.getAttribute("data-archive-reading-id"))
      .filter(Boolean);
  }

  function setArchiveSelection(mode) {
    const shouldCheck = mode === "all";
    backdrop.querySelectorAll("[data-archive-reading-id]").forEach((input) => {
      input.checked = shouldCheck;
    });
  }

  backdrop.querySelectorAll("[data-archive-select]").forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.getAttribute("data-archive-select");
      setArchiveSelection(mode);
    });
  });

  backdrop.querySelectorAll("[data-share]").forEach((button) => {
    button.addEventListener("click", async () => {
      const action = button.getAttribute("data-share");
      if (action === "close") {
        closeSheet();
        return;
      }

      const payload = isArchive
        ? buildArchivePayload(getSelectedArchiveIds())
        : buildReadingPayload(params.reading);
      if (!payload) {
        alert(isArchive ? "Select at least one reading to share." : "No readings available to share yet.");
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
        await sendAsMessage(payload.shareTitle, payload.messageTextContent || payload.textContent);
        return;
      }
      if (action === "email") {
        const sent = await sendAsEmail(payload);
        if (sent) {
          closeSheet();
        }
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
  const imageList = reading.cards
    .map((card) => `- ${card.position}. ${card.name}: ${absoluteUrl(card.imagePath)}`)
    .join("\n");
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
  const messageTextContent = [
    textContent,
    "",
    "Card Image Links:",
    imageList || "(none)",
  ].join("\n");

  const jsonObject = {
    version: "1.0",
    reading,
    cardImages: reading.cards.map((card) => ({
      position: card.position,
      name: card.name,
      imageUrl: absoluteUrl(card.imagePath),
    })),
  };

  return {
    shareTitle: `Reading - ${date} - ${reading.deckLabel || deckLabel(reading.deckId)}`,
    emailSubject: `Reading - ${date} - ${reading.deckLabel || deckLabel(reading.deckId)}`,
    textFilename: `${base}.txt`,
    jsonFilename: `${base}.json`,
    emailFilename: `${base}.eml`,
    textContent,
    messageTextContent,
    jsonContent: JSON.stringify(jsonObject, null, 2),
    reading,
  };
}

function buildArchivePayload(selectedIds = []) {
  const selectedReadings = appState.readings.filter((reading) => selectedIds.includes(reading.id));
  if (selectedReadings.length === 0) return null;
  const stamp = localTimestamp(new Date().toISOString());
  const textFilename = `reading-archive-${stamp}.txt`;
  const jsonFilename = `reading-archive-${stamp}.json`;
  const header = [
    "Reading Archive",
    `Total Readings: ${selectedReadings.length}`,
    `Exported: ${new Date().toISOString()}`,
    "",
  ];

  const blocks = selectedReadings.map((reading, index) => {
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
    totalReadings: selectedReadings.length,
    readings: selectedReadings,
  };

  return {
    shareTitle: `Reading Archive - ${localDate(new Date().toISOString())}`,
    emailSubject: `Reading Archive - ${localDate(new Date().toISOString())}`,
    textFilename,
    jsonFilename,
    emailFilename: `reading-archive-${stamp}.eml`,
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

async function sendAsEmail(payload) {
  if (!payload) return false;

  try {
    const emailFile = await buildEmailFile(payload);
    if (navigator.share && navigator.canShare?.({ files: [emailFile] })) {
      await navigator.share({
        title: payload.emailSubject,
        text: "Open with an email app to send this HTML reading draft.",
        files: [emailFile],
      });
      return true;
    }

    downloadBlob(emailFile.name, emailFile, emailFile.type || "message/rfc822");
    alert("Downloaded an HTML email draft because direct email handoff is not available on this device.");
    return true;
  } catch (error) {
    if (error && error.name === "AbortError") {
      return false;
    }
    alert("Couldn't prepare the email draft. You can Save to File instead.");
    return false;
  }
}

function sanitizeFilename(filename) {
  return filename
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 96);
}

function downloadBlob(filename, blob, mimeType = blob.type) {
  const url = URL.createObjectURL(new Blob([blob], { type: mimeType }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = sanitizeFilename(filename);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function buildEmailFile(payload) {
  const htmlBody = payload.reading
    ? await buildReadingEmailHtml(payload.reading)
    : buildArchiveEmailHtml(payload.textContent, payload.emailSubject);
  const emlContent = buildEmlDocument(payload.emailSubject, htmlBody, payload.textContent);
  return new File([emlContent], sanitizeFilename(payload.emailFilename || `${slugify(payload.emailSubject || "reading")}.eml`), {
    type: "message/rfc822",
  });
}

async function buildReadingEmailHtml(reading) {
  const imageCards = await Promise.all(reading.cards.map(async (card) => ({
    position: card.position,
    name: card.name,
    imageDataUrl: await fetchImageDataUrl(card.imagePath),
  })));

  const cardMarkup = imageCards.map((card) => `
    <section style="margin:0 0 24px;">
      <h3 style="margin:0 0 10px;font:600 18px/1.4 Georgia,serif;color:#2f241d;">${escapeHtml(card.position)}. ${escapeHtml(card.name)}</h3>
      ${card.imageDataUrl
    ? `<img src="${card.imageDataUrl}" alt="${escapeHtml(card.name)}" style="display:block;width:100%;max-width:320px;height:auto;border:1px solid #d8c8b3;border-radius:12px;background:#f5efe6;" />`
    : "<p style='margin:0;color:#6a5648;'>Image unavailable.</p>"}
    </section>
  `).join("");

  return `
    <html>
      <body style="margin:0;padding:24px;background:#f6f0e7;color:#231812;font:16px/1.6 Georgia,serif;">
        <article style="max-width:680px;margin:0 auto;background:#fffaf4;border:1px solid #e0d2be;border-radius:18px;padding:24px;">
          <p style="margin:0 0 16px;font-size:13px;color:#7a6658;">${escapeHtml(reading.createdAt)}</p>
          <h1 style="margin:0 0 18px;font-size:28px;line-height:1.2;color:#2a1f19;">${escapeHtml(reading.question)}</h1>
          <p style="margin:0 0 20px;"><strong>Deck:</strong> ${escapeHtml(reading.deckLabel || deckLabel(reading.deckId))}</p>
          <section style="margin:0 0 22px;">
            <h2 style="margin:0 0 12px;font-size:20px;color:#2f241d;">Cards</h2>
            ${cardMarkup}
          </section>
          <section>
            <h2 style="margin:0 0 10px;font-size:20px;color:#2f241d;">Interpretation</h2>
            <p style="margin:0;white-space:pre-wrap;">${escapeHtml(reading.interpretation || "(none)")}</p>
          </section>
        </article>
      </body>
    </html>
  `.trim();
}

function buildArchiveEmailHtml(textContent, subject) {
  return `
    <html>
      <body style="margin:0;padding:24px;background:#f6f0e7;color:#231812;font:16px/1.6 Georgia,serif;">
        <article style="max-width:680px;margin:0 auto;background:#fffaf4;border:1px solid #e0d2be;border-radius:18px;padding:24px;">
          <h1 style="margin:0 0 18px;font-size:28px;line-height:1.2;color:#2a1f19;">${escapeHtml(subject)}</h1>
          <pre style="margin:0;white-space:pre-wrap;font:15px/1.6 Georgia,serif;">${escapeHtml(textContent)}</pre>
        </article>
      </body>
    </html>
  `.trim();
}

async function fetchImageDataUrl(path) {
  const url = absoluteUrl(path);
  if (!url) return "";

  try {
    const response = await fetch(url);
    if (!response.ok) return "";
    const blob = await response.blob();
    return await blobToDataUrl(blob);
  } catch (_) {
    return "";
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error || new Error("Failed to read blob"));
    reader.readAsDataURL(blob);
  });
}

function buildEmlDocument(subject, htmlBody, textBody) {
  const htmlBase64 = encodeBase64Utf8(htmlBody);
  const textBase64 = encodeBase64Utf8(textBody);
  return [
    "MIME-Version: 1.0",
    `Subject: ${encodeMimeHeader(subject)}`,
    'Content-Type: multipart/alternative; boundary="card-reader-boundary"',
    "",
    "--card-reader-boundary",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    textBase64,
    "--card-reader-boundary",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    htmlBase64,
    "--card-reader-boundary--",
    "",
  ].join("\r\n");
}

function encodeBase64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/(.{76})/g, "$1\r\n");
}

function encodeMimeHeader(value) {
  return `=?UTF-8?B?${encodeBase64Utf8(value).replace(/\r?\n/g, "")}?=`;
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

function absoluteUrl(path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  return new URL(path, window.location.origin).toString();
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
