import {
  absoluteUrl,
  APP_ROUTES,
  buildArchivePayload,
  buildReadingPayload,
  canStartDraw,
  clampCardCount,
  createReadingFromDraft,
  escapeHtml,
  LEGACY_DECK_DEFS,
  normalizeDeckDefinitions,
  normalizeStoredReadings,
  parseRoute,
  sanitizeFilename,
  slugify,
} from "/app-core.js";
import {
  renderCardGrid,
  renderDeckTile,
} from "/app-ui.js";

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
    stage: "select",
    focusedCardIndex: null,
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
  appState.readings = normalizeStoredReadings(loaded.readings, deckLabel);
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
    const normalized = normalizeDeckDefinitions(raw);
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

function guardRoute(route) {
  if (route.name === "draw" && !canStartDraw(appState.draft)) return APP_ROUTES.NEW;
  if (route.name === "legacy-interpret") return APP_ROUTES.DRAW;
  if (route.name === "reading") {
    const exists = appState.readings.some((r) => r.id === route.readingId);
    if (!exists) return APP_ROUTES.HISTORY;
  }
  return null;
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
  if (preserveScroll) {
    requestAnimationFrame(() => window.scrollTo({ top: savedScroll, behavior: "instant" }));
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

function bindBackButton() {
  const backButton = document.querySelector(".back-btn");
  backButton?.addEventListener("click", () => {
    const target = backButton.getAttribute("data-back");
    if (target) navigate(target);
  });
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

function renderPagePanel({ backHref, title, subtitle = "", panelClass = "", body = "" }) {
  const classes = ["panel", panelClass].filter(Boolean).join(" ");
  return `
    <section class="${classes}">
      ${backHref ? renderBackButton(backHref) : ""}
      ${renderSectionHeader(title, subtitle)}
      ${body}
    </section>
  `;
}

function renderMetaLine(items) {
  const safeItems = items.filter(Boolean).map((item) => `<span class="meta-chip">${escapeHtml(item)}</span>`);
  if (safeItems.length === 0) return "";
  return `<div class="meta-row">${safeItems.join("")}</div>`;
}

function renderHome() {
  const hasReadings = appState.readings.length > 0;
  return `
    <section class="panel landing-panel">
      ${renderSectionHeader("Home")}
      <div class="landing-tiles">
      <button class="landing-tile landing-tile--new" id="tile-new">
        <span class="landing-tile-icon" aria-hidden="true">✦</span>
        <span class="landing-tile-copy">
          <span class="landing-tile-title">New Reading</span>
          <span class="landing-tile-subtitle">Ask a question and draw your cards</span>
        </span>
      </button>
      <button class="landing-tile landing-tile--history${hasReadings ? "" : " landing-tile--dim"}" id="tile-history">
        <span class="landing-tile-icon" aria-hidden="true">◈</span>
        <span class="landing-tile-copy">
          <span class="landing-tile-title">Review Readings</span>
          <span class="landing-tile-subtitle">${hasReadings ? `${appState.readings.length} reading${appState.readings.length !== 1 ? "s" : ""} saved` : "No readings yet"}</span>
        </span>
      </button>
      <button class="landing-tile landing-tile--browse" id="tile-browse">
        <span class="landing-tile-icon" aria-hidden="true">❖</span>
        <span class="landing-tile-copy">
          <span class="landing-tile-title">Browse Cards</span>
          <span class="landing-tile-subtitle">Explore your decks card by card</span>
        </span>
      </button>
      </div>
    </section>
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

  const deckTiles = appState.decks.map((deck) => renderDeckTile(deck, {
    selected: deck.id === appState.draft.deckId,
    dataAttribute: "data-deck-id",
  })).join("");

  const countButtons = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    const isSelected = n === appState.draft.cardCount;
    return `<button class="count-btn${isSelected ? " selected" : ""}" data-count="${n}" type="button" aria-pressed="${isSelected}">${n}</button>`;
  }).join("");

  const showDeck = hasQuestion;
  const showCount = hasQuestion && hasDeck;
  const showDraw = hasQuestion && hasDeck && hasCount;

  return renderPagePanel({
    backHref: "/",
    title: "New Reading",
    body: `
      <div class="home-step" id="home-step-question">
        <label class="home-question-label">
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
    `,
  });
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
    if (!canStartDraw(appState.draft)) return;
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

  bindBackButton();
}

function renderBrowse() {
  const browseBackHref = appState.browse.stage === "spread" ? APP_ROUTES.BROWSE : "/";
  if (appState.browse.stage === "spread" && !appState.browse.deckId) {
    appState.browse.stage = "select";
  }

  if (appState.browse.stage !== "spread") {
    const deckTiles = appState.decks.map((deck) => renderDeckTile(deck, {
      selected: deck.id === appState.browse.deckId,
      dataAttribute: "data-browse-deck",
    })).join("");

    return renderPagePanel({
      backHref: browseBackHref,
      title: "Browse Cards",
      body: `
        <p class="home-step-eyebrow" style="margin-bottom:0.6rem">Choose a deck</p>
        <div class="deck-tiles deck-tiles--browse" role="group" aria-label="Deck selection">${deckTiles}</div>
      `,
    });
  }

  const deckTiles = appState.decks.map((deck) => renderDeckTile(deck, {
    selected: deck.id === appState.browse.deckId,
    dataAttribute: "data-browse-deck",
  })).join("");

  const deck = deckById(appState.browse.deckId);
  const cards = deck?.cards || [];
  const total = cards.length;
  const idx = Math.max(0, Math.min(appState.browse.focusedCardIndex ?? appState.browse.cardIndex, total - 1));
  const card = cards[idx];

  return renderPagePanel({
    backHref: browseBackHref,
    title: "Browse Cards",
    body: `
      <div class="browse-stage-header">
        <div>
          <p class="home-step-eyebrow">Deck</p>
          ${renderMetaLine([deck.label, `${total} cards`])}
        </div>
        <button class="secondary" type="button" id="browse-change-deck">Change deck</button>
      </div>
      <div class="browse-spread-wrap">
        ${renderCardGrid(cards, {
          deckCardback: deck.cardback,
          forceFaceUp: true,
          interactiveFaceUp: true,
          interactiveAttribute: "data-browse-card",
          gridClass: "browse-spread",
          emptyLabel: "No cards in this deck",
        })}
      </div>
      ${appState.browse.focusedCardIndex !== null && card ? renderBrowseFocusOverlay(deck, card, idx, total) : ""}
    `,
  });
}

function renderBrowseFocusOverlay(deck, card, idx, total) {
  return renderCardViewerOverlay({
    card,
    deckCardback: deck.cardback,
    isRevealed: true,
    countLabel: `${idx + 1} of ${total}`,
    captionPrefix: deck.label,
  });
}

let browseKeyHandler = null;

function bindBrowse() {
  const deck = deckById(appState.browse.deckId);
  const total = deck?.cards?.length || 0;

  const go = (delta) => {
    const current = appState.browse.focusedCardIndex ?? appState.browse.cardIndex;
    const next = Math.max(0, Math.min(current + delta, total - 1));
    if (next === current) return;
    appState.browse.cardIndex = next;
    appState.browse.focusedCardIndex = next;
    renderCurrentRoute(true);
  };

  document.querySelectorAll("[data-browse-deck]").forEach((el) => {
    el.addEventListener("click", () => {
      const deckId = el.getAttribute("data-browse-deck");
      if (!deckId) return;
      appState.browse.deckId = deckId;
      appState.browse.cardIndex = 0;
      appState.browse.focusedCardIndex = null;
      appState.browse.stage = "spread";
      renderCurrentRoute(true);
    });
  });

  document.getElementById("browse-change-deck")?.addEventListener("click", () => {
    appState.browse.stage = "select";
    appState.browse.focusedCardIndex = null;
    renderCurrentRoute(true);
  });

  document.querySelectorAll("[data-browse-card]").forEach((el) => {
    el.addEventListener("click", () => {
      const idx = Number(el.getAttribute("data-browse-card"));
      if (!Number.isFinite(idx)) return;
      appState.browse.cardIndex = idx;
      appState.browse.focusedCardIndex = idx;
      renderCurrentRoute(true);
    });
  });

  if (appState.browse.focusedCardIndex !== null) {
    bindCardViewerOverlay({
      onClose: () => {
        appState.browse.focusedCardIndex = null;
        renderCurrentRoute(true);
      },
      onShift: go,
    });
  }

  if (appState.browse.stage === "spread") {
    document.querySelector(".back-btn")?.addEventListener("click", (event) => {
      event.preventDefault();
      appState.browse.stage = "select";
      appState.browse.focusedCardIndex = null;
      renderCurrentRoute(true);
    });
  } else {
    bindBackButton();
  }

  if (browseKeyHandler) document.removeEventListener("keydown", browseKeyHandler);
  browseKeyHandler = (e) => {
    if (parseRoute(window.location.pathname).name !== "browse") return;
    if (e.key === "Escape" && appState.browse.focusedCardIndex !== null) {
      e.preventDefault();
      appState.browse.focusedCardIndex = null;
      renderCurrentRoute(true);
      return;
    }
    if (appState.browse.focusedCardIndex === null) return;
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

  return `${renderPagePanel({
    backHref: "/new",
    title: appState.draft.question || "Draw Cards",
    panelClass: "draw-panel",
    body: `
      ${renderMetaLine([deck.label, `${appState.draft.drawnCards.length} card${appState.draft.drawnCards.length !== 1 ? "s" : ""}`])}
      ${renderCardGrid(appState.draft.drawnCards, {
        deckCardback: deck.cardback,
        revealedMap: appState.draft.revealed,
        interactiveAttribute: "data-reveal",
        gridClass: "draw-cards",
        emptyLabel: "Draw a spread to begin",
      })}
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
        <button id="save-reading">Save Reading</button>
      </div>
      ${appState.network === "offline" ? "<p class='muted'>Saving stays local while offline. Message and email sharing still need internet.</p>" : ""}
      ` : ""}
    `,
  })}
    ${renderCardZoomOverlay()}`;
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
    const reading = createReadingFromDraft(appState.draft, deckLabel);
    appState.draft.zoomedCardIndex = null;
    appState.readings.unshift(reading);
    storage.saveReadings(appState.readings);
    navigate(`/reading/${reading.id}`);
  });

  bindBackButton();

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

  return renderCardViewerOverlay({
    card,
    deckCardback: deck.cardback,
    isRevealed,
    countLabel,
    faceDownLabel,
  });
}

function renderCardViewerOverlay({
  card,
  deckCardback = "",
  isRevealed,
  countLabel,
  faceDownLabel = "Face down - click to turn over",
  captionPrefix = "",
}) {
  return `
    <div class="card-zoom-backdrop" id="card-viewer-backdrop" role="dialog" aria-modal="true" aria-label="Card viewer">
      <div class="card-zoom-stage" id="card-viewer-stage">
        <figure class="card-zoom-figure" id="card-viewer-figure">
          ${isRevealed
            ? `${card.imagePath ? `<img class="card-zoom-image" src="${escapeHtml(card.imagePath)}" alt="${escapeHtml(card.name)}" />` : "<div class='card-zoom-placeholder'>Revealed card</div>"}`
            : `
              <button class="card-zoom-flip" id="card-viewer-flip" type="button" aria-label="Turn card over">
                ${deckCardback ? `<img class="card-zoom-image" src="${escapeHtml(deckCardback)}" alt="Card back" />` : "<div class='card-zoom-placeholder'>Face Down</div>"}
              </button>
            `}
          <figcaption class="card-zoom-caption">
            ${isRevealed ? `<p class="zoom-card-name">${escapeHtml(card.name)}</p>` : `<strong>${faceDownLabel}</strong>`}
            <span class="muted">${[captionPrefix, countLabel, "Swipe left/right or use arrow keys", "Swipe up/down or press Escape to close"].filter(Boolean).join(" · ")}</span>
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
  bindCardViewerOverlay({
    onFlip: () => {
      const idx = appState.draft.zoomedCardIndex;
      if (idx === null) return;
      appState.draft.revealed[idx] = true;
      renderCurrentRoute(true);
    },
    onClose: closeCardZoom,
    onShift: shiftZoomedCard,
  });
}

function bindCardViewerOverlay({ onFlip, onClose, onShift }) {
  const backdrop = document.getElementById("card-viewer-backdrop");
  const figure = document.getElementById("card-viewer-figure");
  if (!backdrop || !figure) return;

  document.getElementById("card-viewer-flip")?.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    onFlip?.();
  });

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      onClose();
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
      onShift(dx < 0 ? 1 : -1);
      return;
    }
    onClose();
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
  const deck = deckById(reading.deckId);
  const deckName = escapeHtml(reading.deckLabel || deckLabel(reading.deckId));
  const date = new Date(reading.createdAt).toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const time = new Date(reading.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const interpretation = (reading.interpretation || "").trim();

  return renderPagePanel({
    backHref: "/history",
    title: reading.question,
    panelClass: "reading-detail-panel",
    body: `
      ${renderMetaLine([date, time, deckName, `${n} card${n !== 1 ? "s" : ""}`])}
      ${renderCardGrid(reading.cards, {
        deckCardback: deck?.cardback || "",
        forceFaceUp: true,
        gridClass: "reading-detail-cards",
      })}
      ${interpretation
        ? `<div class="reading-detail-interpretation"><p>${escapeHtml(interpretation).replace(/\n/g, "<br>")}</p></div>`
        : ""}
      <div class="button-row">
        <button id="share-reading" class="secondary">Share Reading</button>
      </div>
    `,
  });
}

function bindReading() {
  document.getElementById("share-reading")?.addEventListener("click", () => {
    const route = parseRoute(window.location.pathname);
    const reading = appState.readings.find((r) => r.id === route.readingId);
    if (!reading) return;
    openShareSheet({ kind: "reading", reading });
  });

  bindBackButton();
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

  return renderPagePanel({
    backHref: "/",
    title: "History",
    panelClass: "history-panel",
    body: `
      <div class="form-grid">
        <label>Search
          <input id="history-search" type="text" value="${escapeHtml(appState.historyFilter.search)}" placeholder="Search question or interpretation" />
        </label>
        <label>Deck
          <select id="history-deck">${deckOptions}</select>
        </label>
      </div>
      <ul class="reading-journal-list">${list}</ul>
    `,
  });
}

function bindHistory() {
  bindBackButton();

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

  return renderPagePanel({
    backHref: "/",
    title: "Settings & Decks",
    panelClass: "settings-panel",
    body: `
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
    `,
  });
}

function bindSettings() {
  bindBackButton();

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
        ? buildArchivePayload(appState.readings, getSelectedArchiveIds(), { deckLabelResolver: deckLabel })
        : buildReadingPayload(params.reading, { deckLabelResolver: deckLabel });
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

bootstrap();
