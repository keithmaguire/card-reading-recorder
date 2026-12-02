import { BASE, resourceUrl, routePath, routeUrl, imageUrl } from './deployment.js';
import { activateDialog, captureDialogReturnFocus } from "./dialog-lifecycle.js";
import { stripPolicy } from "./design/layout.js";
import {
  absoluteUrl,
  APP_ROUTES,
  buildArchivePayload,
  buildInterpretationDraft,
  buildReadingPayload,
  readingRuntimeIdentity,
  clampCardCount,
  createReadingFromDraft,
  escapeHtml,
  normalizeDeckDefinitions,
  normalizeStoredReadings,
  parseRoute,
  sanitizeFilename,
} from "./app-core.js";
import { validateReadingSetup } from "./reading-validation.js";
import { generate as generatePracticeQuery } from "./practice-generator.js";
import { buildSharePreviewMarkup, createShareContent } from "./app-share.js";
import { renderChosenCards, renderChosenGallery, renderChosenSelection } from "./chosen-cards-ui.js";
import {
  createReadingDraft,
  addChosenCard,
  removeChosenCard,
  moveChosenCard,
  changeSelectionMode,
  changeDraftDeck,
  changeDraftCount,
} from "./reading-draft.js";
import { cacheDeckForOffline, DECK_CACHE_NAME, DECK_DISCOVERY_URL, findCachedDeckIds } from "./deck-cache.js";
import {
  computeFittedStripLayout,
  renderCardGrid as renderCardGridRaw,
  renderDeckTile,
} from "./app-ui.js";

import { draftSnapshot, validateDraft, createDraftWriter } from "./unfinished-draft.js";
import { MAX_INTERPRETATION_LENGTH, copyCardNames, recoverCardPrefix } from './draft-card-names.js';
import { textareaText } from './saved-interpretation.js';
import { createReadingStorage } from "./reading-storage.js";
import { readingStorage } from './storage/index.js';
const QUESTION_PLACEHOLDER = "The question for this reading";
function renderCardGrid(cards, options) {
  return renderCardGridRaw(cards.map(card => ({ ...card, imagePath: imageUrl(card.imagePath) })), options);
}

let drawEntranceDone = false;
// Shared across setup bindings and cache/network progress renders.
let pendingStart = null;
// In-memory proof of a completed Start, never setup readiness or saved data.
let startedReadingIdentity = null;
let refreshNewSetup = null;
let pendingSetupDefaults = null;
// Draft-only origin: never persisted in a saved reading.
let practiceSession = false;
let responsiveStripFrame = 0;

const storage = createReadingStorage(() => localStorage);
const storageMessages = new Map();
let pendingReadingWrite = null;

// Keep a slow provider from allowing duplicate saves, stale edits or navigation.
// The page remains unchanged on rejection, including the editor and draft.
async function persistReading(operation, action, message) {
  if (pendingReadingWrite !== null) return { ok: false };
  pendingReadingWrite = routePath();
  const app = document.getElementById('app');
  const focused = document.activeElement;
  if (app) app.inert = true;
  try {
    const value = await action();
    reportStorage(operation, { ok: true }, message);
    return { ok: true, value };
  } catch (error) {
    reportStorage(operation, { ok: false, error }, message);
    return { ok: false, error };
  } finally {
    pendingReadingWrite = null;
    if (app) app.inert = false;
    if (focused?.isConnected) focused.focus();
  }
}
let unfinished = null;
let draftActive = false;
let resumingDraft = false;
let lastDraftObservation = null;
const draftWriter = createDraftWriter((snapshot) => {
  const result = storage.saveDraft(snapshot);
  if (result.ok) unfinished = snapshot;
  reportStorage("draft-write", result, "Unfinished reading could not be saved. Allow site storage or free space; keep this tab open and edit again to retry.");
  return result;
});
function scheduleDraft() {
  if (!draftActive) return;
  const snapshot = draftSnapshot(appState.draft, practiceSession ? "practice" : "ordinary",
    startedReadingIdentity !== null && readingRuntimeIdentity(appState.draft) === startedReadingIdentity
      && !["new", "practice"].includes(parseRoute(routePath()).name) ? "draw" : "setup");
  const signature = JSON.stringify(snapshot);
  if (signature === lastDraftObservation) return;
  lastDraftObservation = signature;
  draftWriter.schedule(snapshot);
}
function abandonDraft(message) {
  draftWriter.cancel();
  draftActive = false;
  unfinished = null;
  reportStorage("draft-clear", storage.clearDraft(), message);
}


// Update feedback without re-rendering controls, cards, focus or pending edits.
function reportStorage(operation, result, failureMessage) {
  if (result.ok) storageMessages.delete(operation);
  else storageMessages.set(operation, failureMessage);
  const region = document.getElementById("storage-feedback");
  if (region) region.textContent = [...storageMessages.values()].join(" ");
  return result.ok;
}

function renderStorageFeedback() {
  return `<p id="storage-feedback" role="alert" aria-live="assertive">${escapeHtml([...storageMessages.values()].join(" "))}</p>`;
}

function saveCacheMetadata(deckIds) {
  reportStorage("cache", storage.saveCachedDecks(deckIds),
    "Offline cache metadata could not be saved. Complete cached decks are still available. Allow browser storage and retry the cache operation.");
}

const appState = {
  network: navigator.onLine ? "online" : "offline",
  decks: [],
  deckDefinitions: [],
  defaults: { deckId: "", cardCount: 3 },
  draft: {
    ...createReadingDraft(),
    drawnCards: [],
    revealed: {},
    interpretationText: "",
    interpretationDirty: false,
  },
  viewer: {
    kind: null,
    readingId: "",
    index: null,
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
  },
  cachedDeckIds: new Set(),
  deckCacheStatus: {},
};

// Rows are measured data, not an inline visual style. Reset first so deletion
// and wider wrapping can shrink too; never replace the focused textarea.
function syncQuestionSize(question = document.getElementById("question")) {
  if (!question || typeof getComputedStyle !== "function") return;
  const style = getComputedStyle(question);
  const lineHeight = parseFloat(style.lineHeight);
  if (!(lineHeight > 0)) return;
  question.rows = 1;
  const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  question.rows = Math.max(2, Math.ceil((question.scrollHeight - padding) / lineHeight));
}

async function bootstrap() {
  await loadDecks();

  const recovered = storage.loadDraft();
  if (!recovered.ok) storageMessages.set("draft-load", "Unfinished reading could not be read. Allow site storage and reload, or Discard the unreadable draft on Home.");
  unfinished = recovered.value;
  const loaded = storage.load();
  if (loaded.errors.includes("defaults")) storageMessages.set("load-defaults",
    "Saved defaults could not be read. Temporary defaults are in use. Allow browser storage and reload to retry.");
  let readings = [];
  try { readings = await readingStorage.list(); }
  catch {
    storageMessages.set("load-readings",
      "Saved readings could not be read. History may be incomplete. Allow browser storage and reload before saving or deleting readings.");
  }
  const validDeckIds = new Set(appState.decks.map((d) => d.id));
  const defaultDeckId = validDeckIds.has(loaded.defaults.deckId)
    ? loaded.defaults.deckId
    : (appState.decks[0]?.id || "");

  appState.defaults = {
    deckId: defaultDeckId,
    cardCount: clampCardCount(loaded.defaults.cardCount),
  };
  appState.readings = normalizeStoredReadings(readings, deckLabel);
  appState.cachedDeckIds = await findCachedDeckIds(appState.decks);
  saveCacheMetadata([...appState.cachedDeckIds]);
  for (const deck of appState.decks) {
    appState.deckCacheStatus[deck.id] = appState.cachedDeckIds.has(deck.id) ? "cached" : "not-cached";
  }
  appState.draft.deckId = appState.defaults.deckId;
  appState.draft.cardCount = appState.defaults.cardCount;

  registerServiceWorker();

  window.addEventListener("pagehide", () => { scheduleDraft(); draftWriter.flush(); });
  document.addEventListener("input", scheduleDraft);
  document.addEventListener("click", scheduleDraft);
  window.addEventListener('beforeunload', event => {
    if (pendingReadingWrite !== null || (savedEditor && savedEditor.text !== savedEditor.original)) { event.preventDefault(); event.returnValue = ''; }
  });
  window.addEventListener(BASE === "/" ? "popstate" : "hashchange", () => {
    if (pendingReadingWrite !== null) { history.pushState({}, '', routeUrl(pendingReadingWrite)); return; }
    if (!discardSavedEditor()) { history.pushState({}, '', routeUrl(`/reading/${encodeURIComponent(savedEditor.id)}`)); return; }
    if (draftActive) { scheduleDraft(); draftWriter.flush(); }
    const target = parseRoute(routePath()).name;
    if (startedReadingIdentity !== null && target === (practiceSession ? "practice" : "new")) resumingDraft = true;
    renderCurrentRoute(false);
  });
  window.addEventListener("online", () => {
    appState.network = "online";
    renderCurrentRoute(true);
  });
  window.addEventListener("offline", () => {
    appState.network = "offline";
    renderCurrentRoute(true);
  });
  window.addEventListener("resize", queueResponsiveStripSync);
  // One app-lifetime listener; look up the current setup only when needed.
  let questionResizeFrame = null;
  window.addEventListener("resize", () => {
    if (questionResizeFrame !== null) return;
    questionResizeFrame = requestAnimationFrame(() => {
      questionResizeFrame = null;
      syncQuestionSize();
    });
  });
  window.addEventListener("keydown", handleGlobalKeydown);
  bindHeaderNavigation();

  // Metadata loading must not take focus from a control used during startup.
  renderCurrentRoute(false, !document.activeElement || document.activeElement === document.body);
}

async function loadDecks() {
  const discoveredDefs = await fetchDeckDefinitions();
  appState.deckDefinitions = discoveredDefs;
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
          manifestPath: def.manifestPath,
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

  appState.decks = loadedDecks;
}

async function fetchDeckDefinitions() {
  try {
    const res = await fetch(DECK_DISCOVERY_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error("Deck catalog unavailable");
    return normalizeDeckDefinitions(await res.json());
  } catch (_) {
    // The worker supplies last-known-good catalog data when available offline.
    return [];
  }
}

function deckById(deckId) {
  return appState.decks.find((d) => d.id === deckId) || appState.decks[0];
}

function deckLabel(deckId) {
  return deckById(deckId)?.label || deckId || "Unavailable deck";
}

import { saveInterpretation, createInterpretationEditor } from './saved-interpretation.js';
let savedEditor = null;
function discardSavedEditor() {
  if (savedEditor && savedEditor.text !== savedEditor.original && !window.confirm('Discard unsaved interpretation changes?')) return false;
  savedEditor = null;
  return true;
}

function navigate(path, freshPractice = true) {
  if (pendingReadingWrite !== null) return;
  if (!discardSavedEditor()) return;
  if (draftActive) { scheduleDraft(); draftWriter.flush(); }
  if ([APP_ROUTES.NEW, APP_ROUTES.PRACTICE].includes(path)) {
    if (!freshPractice) resumingDraft = true;
    else if (path === APP_ROUTES.PRACTICE) practiceSession = false;
  }
  history.pushState({}, "", routeUrl(path));
  renderCurrentRoute();
  scheduleDraft();
}

function guardRoute(route) {
  if (route.name === "draw" && (startedReadingIdentity === null
    || !validateReadingSetup(appState.draft, appState.decks).valid
    || readingRuntimeIdentity(appState.draft) !== startedReadingIdentity)) return APP_ROUTES.NEW;
  if (route.name === "reading") {
    const exists = appState.readings.some((r) => r.id === route.readingId);
    if (!exists) return APP_ROUTES.HISTORY;
  }
  return null;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register(resourceUrl('sw.js'), { scope: BASE }).catch(() => {});
}

let disposeViewerDialog = null;
let restoreViewerFocus = null;
let closeActiveShareSheet = null;

function renderCurrentRoute(preserveScroll = false, focusFreshQuestion = true) {
  if (pendingReadingWrite !== null) return;
  closeActiveShareSheet?.();
  disposeViewerDialog?.({ restore: false });
  disposeViewerDialog = null;
  const route = parseRoute(routePath());
  const isSetup = route.name === "new" || route.name === "practice";
  if (!isSetup || !preserveScroll) pendingStart = null;
  const redirect = guardRoute(route);
  if (redirect) {
    history.replaceState({}, "", routeUrl(redirect));
    return renderCurrentRoute(preserveScroll, focusFreshQuestion);
  }

  const app = document.getElementById("app");
  if (!app) return;
  const savedScroll = preserveScroll ? window.scrollY : 0;
  if (!isSetup || !preserveScroll) refreshNewSetup = null;
  document.body.classList.toggle(
    "zoom-open",
    appState.viewer.kind !== null,
  );

  switch (route.name) {
    case "home":
      app.innerHTML = renderHome();
      bindHome();
      break;
    case "new":
    case "practice": {
      const freshSetup = !resumingDraft && (route.name === "practice" ? !practiceSession : !preserveScroll);
      resumingDraft = false;
      if (freshSetup) {
        draftWriter.cancel();
        draftActive = true;
        practiceSession = route.name === "practice";
        startedReadingIdentity = null;
        const setupDefaults = pendingSetupDefaults ?? appState.draft;
        pendingSetupDefaults = null;
        appState.draft = {
          ...createReadingDraft(),
          deckId: setupDefaults.deckId,
          cardCount: setupDefaults.cardCount,
          drawnCards: [],
          revealed: {},
          interpretationText: "",
          interpretationDirty: false,
        };
        if (practiceSession) {
          const { description, question } = generatePracticeQuery();
          appState.draft.question = `${description}\n\n${question}`;
        }
        lastDraftObservation = JSON.stringify(draftSnapshot(appState.draft, practiceSession ? "practice" : "ordinary", "setup"));
      }
      if (preserveScroll && refreshNewSetup && document.getElementById("question")) {
        refreshNewSetup();
      } else {
        app.innerHTML = renderNew();
        bindNew();
      }
      if (freshSetup && focusFreshQuestion) document.getElementById("question")?.focus();
      break;
    }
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
    case "history": {
      const list = document.querySelector(".reading-journal-list");
      if (preserveScroll && list && document.getElementById("history-search")) {
        list.innerHTML = renderHistoryList();
        bindHistoryEntries();
        const badge = app.querySelector(".pill");
        if (badge) {
          const online = appState.network === "online";
          badge.textContent = online ? "Online" : "Offline";
          badge.classList.toggle("online", online);
          badge.classList.toggle("offline", !online);
        }
      } else {
        app.innerHTML = renderHistory();
        bindHistory();
      }
      break;
    }
    case "settings":
      app.innerHTML = renderSettings();
      bindSettings();
      break;
    default:
      app.innerHTML = "<section class='panel'><h2>Not Found</h2></section>";
  }
  if (preserveScroll) {
    requestAnimationFrame(() => window.scrollTo(0, savedScroll));
  }
  syncHeaderNavigation();
  queueResponsiveStripSync();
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
      if (routePath() !== target) {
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
    if (getComputedStyle(toggle).display === "none") {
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
  const currentPath = routePath();
  document.querySelectorAll("[data-header-nav]").forEach((el) => {
    const target = el.getAttribute("data-header-nav");
    const active = target === currentPath;
    el.classList.toggle("nav-active", Boolean(active));
  });
}

function renderBackButton(href) {
  const label = href === APP_ROUTES.NEW ? "Start a new reading"
    : href === APP_ROUTES.PRACTICE ? "Reading setup"
      : href === APP_ROUTES.HISTORY ? "History" : "Home";
  return `<button class="back-btn" data-back="${escapeHtml(href)}" type="button">&#8592; ${label}</button>`;
}

function bindBackButton() {
  const backButton = document.querySelector(".back-btn");
  backButton?.addEventListener("click", () => {
    const target = backButton.getAttribute("data-back");
    if (target) navigate(target, false);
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
      ${renderStorageFeedback()}
      ${body}
    </section>
  `;
}

function renderMetaLine(items) {
  const safeItems = items.filter(Boolean).map((item) => `<span class="meta-chip">${escapeHtml(item)}</span>`);
  if (safeItems.length === 0) return "";
  return `<div class="meta-row">${safeItems.join("")}</div>`;
}

function titleCaseStatus(status) {
  return String(status || "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function renderSettingsDeckCard(deck) {
  const status = appState.deckCacheStatus[deck.id] || "not-cached";
  const metadata = [
    `${deck.cards.length} cards`,
    titleCaseStatus(status),
    deck.license || "",
  ].filter(Boolean);

  return `
    <article class="deck-library-card">
      <div class="deck-library-card-media">
        ${renderDeckTile(deck, {
          detail: "full",
          metaItems: metadata,
          interactive: false,
        })}
      </div>
      <div class="deck-library-card-body">
        <div class="deck-library-links">
          ${deck.attribution ? `<p class="deck-library-attribution">${escapeHtml(deck.attribution)}</p>` : ""}
          ${deck.url ? `<a class="deck-library-link" href="${escapeHtml(deck.url)}" target="_blank" rel="noopener noreferrer">Source</a>` : ""}
        </div>
      </div>
    </article>
  `;
}

function renderSettingsChecklist(title, items) {
  return `
    <section class="share-option settings-section">
      <h4>${escapeHtml(title)}</h4>
      <ul class="content-list">
        ${items.map((item) => `<li>${item}</li>`).join("")}
      </ul>
    </section>
  `;
}

function renderHome() {
  const hasReadings = appState.readings.length > 0;
  return `
    <section class="panel landing-panel">
      ${renderSectionHeader("Home")}
      ${renderStorageFeedback()}
      ${unfinished ? '<button id="resume-draft">Resume unfinished reading</button>' : ''}
      ${unfinished || storageMessages.has("draft-load") || storageMessages.has("draft-clear") ? '<button id="discard-draft">Discard unfinished reading</button>' : ''}
      <div class="landing-tiles">
      <button class="landing-tile landing-tile--new" id="tile-new">
        <span class="landing-tile-icon landing-icon-new" aria-hidden="true"></span>
        <span class="landing-tile-copy">
          <span class="landing-tile-title">New Reading</span>
          <span class="landing-tile-subtitle">Ask a question and draw your cards</span>
        </span>
      </button>
      <button class="landing-tile landing-tile--new" id="tile-practice">
        <span class="landing-tile-icon landing-icon-practice" aria-hidden="true"></span>
        <span class="landing-tile-copy">
          <span class="landing-tile-title">Practice Query</span>
          <span class="landing-tile-subtitle">Practise with a fictional querent and question</span>
        </span>
      </button>
      <button class="landing-tile landing-tile--history${hasReadings ? "" : " landing-tile--dim"}" id="tile-history">
        <span class="landing-tile-icon landing-icon-history" aria-hidden="true"></span>
        <span class="landing-tile-copy">
          <span class="landing-tile-title">History</span>
          <span class="landing-tile-subtitle">${hasReadings ? `${appState.readings.length} reading${appState.readings.length !== 1 ? "s" : ""} saved` : "No readings yet"}</span>
        </span>
      </button>
      <button class="landing-tile landing-tile--browse" id="tile-browse">
        <span class="landing-tile-icon landing-icon-browse" aria-hidden="true"></span>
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
  document.getElementById("discard-draft")?.addEventListener("click", () => {
    if (!window.confirm("Discard the unfinished reading? This cannot be undone.")) return;
    abandonDraft("Unfinished reading could not be discarded from browser storage. Allow storage and retry Discard.");
    storageMessages.delete("draft-load");
    renderCurrentRoute();
  });
  document.getElementById("resume-draft")?.addEventListener("click", () => {
    const checked = validateDraft(unfinished, appState.decks);
    if (!checked) {
      reportStorage("draft-load", { ok: false }, "Unfinished reading is invalid or unsupported. Discard it to start again.");
      return;
    }
    draftWriter.cancel();
    pendingStart = null;
    closeSharedViewer(false);
    const { version, origin, stage, ...draft } = checked.snapshot;
    appState.draft = draft;
    practiceSession = origin === "practice";
    draftActive = true;
    startedReadingIdentity = stage === "draw" ? readingRuntimeIdentity(draft) : null;
    lastDraftObservation = JSON.stringify(draftSnapshot(draft, origin, stage));
    resumingDraft = stage === "setup";
    if (checked.unavailable) storageMessages.set("draft-deck", "The unfinished reading's deck is unavailable. Your question is preserved. Choose an available deck and select or draw cards again; no cards were substituted.");
    else storageMessages.delete("draft-deck");
    navigate(stage === "draw" ? APP_ROUTES.DRAW : practiceSession ? APP_ROUTES.PRACTICE : APP_ROUTES.NEW, false);
  });
  document.getElementById("tile-new")?.addEventListener("click", () => navigate(APP_ROUTES.NEW));
  document.getElementById("tile-practice")?.addEventListener("click", () => navigate(APP_ROUTES.PRACTICE));
  document.getElementById("tile-history")?.addEventListener("click", () => navigate(APP_ROUTES.HISTORY));
  document.getElementById("tile-browse")?.addEventListener("click", () => navigate(APP_ROUTES.BROWSE));
}

function renderChosenSetup() {
  const deck = appState.decks.find((deck) => deck.id === appState.draft.deckId);
  return `
    <p id="chosen-availability" role="status">Choose ${appState.draft.cardCount} cards in reading order; move cards earlier or later, or remove them below to change your selection.</p>
    ${appState.draft.selectionMode === "choose" && deck ? renderChosenCards(deck, appState.draft) : ""}
  `;
}

function renderNew() {
  const validation = validateReadingSetup(appState.draft, appState.decks);
  const hasQuestion = appState.draft.question.trim().length > 0;
  const hasDeck = Boolean(appState.draft.deckId);
  const hasCount = Boolean(appState.draft.cardCount);

  const deckTiles = appState.decks.map((deck) => renderDeckTile(deck, {
    selected: deck.id === appState.draft.deckId,
    dataAttribute: "data-deck-id",
  })).join("");

  const countButtons = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    const isSelected = n === appState.draft.cardCount;
    return `<button class="count-btn${isSelected ? " selected" : ""}" data-count="${n}" type="button" aria-describedby="setup-validation" aria-pressed="${isSelected}">${n}</button>`;
  }).join("");

  const showDeck = hasQuestion;
  const showCount = hasQuestion && hasDeck;
  const showDraw = hasQuestion && hasDeck && hasCount;
  const isChosen = appState.draft.selectionMode === "choose";
  const modeButtons = [["random", "Random draw"], ["choose", "Choose cards"]]
    .map(([mode, label]) => `<button class="mode-btn${appState.draft.selectionMode === mode ? " selected" : ""}" data-selection-mode="${mode}" type="button" aria-describedby="setup-validation" aria-pressed="${appState.draft.selectionMode === mode}">${label}</button>`)
    .join("");

  return renderPagePanel({
    backHref: "/",
    title: "New Reading",
    body: `
      <div id="setup-validation" role="status" aria-live="polite">${validation.errors.map(escapeHtml).join(" ")}</div>
      ${appState.decks.length ? "" : '<p role="status">No published decks are available. Connect and reload, or ask the developer to check the deck catalog and assets.</p>'}
      <div class="home-step" id="home-step-question">
        <label class="home-question-label">
          <textarea id="question" aria-describedby="setup-validation" rows="2" placeholder="${escapeHtml(QUESTION_PLACEHOLDER)}">${escapeHtml(appState.draft.question)}</textarea>
        </label>
      </div>

      <div class="home-step${showDeck ? "" : " step-hidden"}" id="home-step-deck">
        <p class="home-step-eyebrow">Choose a deck</p>
        <div id="setup-deck-tiles" class="deck-tiles" role="group" aria-describedby="setup-validation" aria-label="Deck selection">${deckTiles}</div>
      </div>

      <div class="home-step${showCount ? "" : " step-hidden"}" id="home-step-count">
        <p class="home-step-eyebrow">How many cards?</p>
        <div class="count-buttons" role="group" aria-label="Card count">${countButtons}</div>
      </div>

      <div class="home-step${showCount ? "" : " step-hidden"}" id="home-step-mode">
        <p class="home-step-eyebrow">How will you select cards?</p>
        <div class="setup-mode-group" role="group" aria-label="Card selection mode">${modeButtons}</div>
      </div>

      <div class="home-step${showCount && isChosen ? "" : " step-hidden"}" id="home-step-chosen">
        ${renderChosenSetup()}
      </div>

      <div class="home-step${showDraw ? "" : " step-hidden"}" id="home-step-draw">
        <div class="button-row">
          ${appState.draft.drawnCards.length ? `<p>Starting again replaces the current cards and interpretation.</p>${startedReadingIdentity === readingRuntimeIdentity(appState.draft) ? '<button id="return-reading" type="button" class="secondary">Return to reading</button>' : ''}` : ''}
          <button id="start-draw" type="button" aria-describedby="setup-validation${isChosen ? " chosen-availability" : ""}"${!validation.valid ? " disabled" : ""}>${isChosen ? "Start reading" : "Draw cards"}</button>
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
  syncQuestionSize(questionInput);

  const updateValidation = () => {
    const validation = validateReadingSetup(appState.draft, appState.decks);
    document.getElementById("setup-validation").textContent = validation.errors.join(" ");
    const button = document.getElementById("start-draw");
    const isChosen = appState.draft.selectionMode === "choose";
    button.disabled = !validation.valid;
    button.setAttribute("aria-describedby", `setup-validation${isChosen ? " chosen-availability" : ""}`);
  };

  const startDraw = async () => {
    appState.draft.question = questionInput.value || "";
    updateValidation();
    if (pendingStart || !["new", "practice"].includes(parseRoute(routePath()).name)
      || !validateReadingSetup(appState.draft, appState.decks).valid) return;
    const setupIdentity = () => JSON.stringify([
      appState.draft.selectionMode, appState.draft.deckId, appState.draft.cardCount,
      appState.draft.question, [...appState.draft.chosenCardIds],
    ]);
    const mode = appState.draft.selectionMode;
    const identity = mode === "choose" ? setupIdentity() : null;
    const request = {};
    pendingStart = request;
    try {
      await cacheDeckAssets(appState.draft.deckId);
      if (pendingStart !== request || !["new", "practice"].includes(parseRoute(routePath()).name)
        || appState.draft.selectionMode !== mode
        || !validateReadingSetup(appState.draft, appState.decks).valid
        || (mode === "choose" && setupIdentity() !== identity)) return;
      if (mode === "choose") {
        const deck = appState.decks.find((deck) => deck.id === appState.draft.deckId);
        appState.draft.drawnCards = appState.draft.chosenCardIds.map((id, index) => {
          const { name, filename, imagePath } = deck.cards.find((card) => card.id === id);
          return { id, name, filename, imagePath, position: index + 1 };
        });
        appState.draft.revealed = Object.fromEntries(appState.draft.drawnCards.map((_, index) => [index, true]));
      } else {
        appState.draft.drawnCards = drawCards(appState.draft.deckId, appState.draft.cardCount);
        appState.draft.revealed = {};
      }
      closeSharedViewer(false);
      appState.draft.interpretationText = buildInterpretationDraft(appState.draft.drawnCards, appState.draft.revealed);
      appState.draft.interpretationDirty = false;
      appState.draft.cardNamesPrefix = appState.draft.interpretationText;
      startedReadingIdentity = readingRuntimeIdentity(appState.draft);
      scheduleDraft();
      drawEntranceDone = false;
      navigate(APP_ROUTES.DRAW);
    } finally {
      // A cancelled request must not unlock a newer start.
      if (pendingStart === request) pendingStart = null;
    }
  };

  // Compare attribute values rather than constructing selectors from card IDs.
  const findControl = (attribute, id, offset) => [...document.querySelectorAll(`[${attribute}]`)]
    .find((node) => node.getAttribute(attribute) === id && !node.disabled
      && (offset === undefined || node.getAttribute("data-move-offset") === String(offset)));
  const focusControl = (node) => { if (node && !node.disabled) node.focus(); };
  const restoreChosenFocus = (focused) => {
    const attribute = ["data-choose-card-id", "data-remove-chosen-card-id", "data-move-chosen-card-id"]
      .find((name) => focused?.getAttribute(name) != null);
    if (attribute) focusControl(findControl(attribute, focused.getAttribute(attribute),
      focused.getAttribute("data-move-offset") ?? undefined));
  };
  const cardName = (deck, id) => deck.cards.find((card) => card.id === id)?.name || id;
  const chosenSetupKey = () => JSON.stringify([
    appState.draft.selectionMode, appState.draft.deckId, appState.draft.cardCount,
  ]);
  const chosenContentKey = () => JSON.stringify([
    appState.decks.find((deck) => deck.id === appState.draft.deckId),
    appState.draft.chosenCardIds, appState.draft.gallerySearch, chosenSetupKey(),
  ]);
  let renderedChosenContent = chosenContentKey();
  let renderedChosenKey = chosenSetupKey();
  const refreshChosenGallery = (deck) => {
    const focused = document.activeElement;
    const gallery = renderChosenGallery(deck, appState.draft);
    const galleryNode = document.getElementById("chosen-gallery");
    galleryNode.innerHTML = gallery.html;
    document.getElementById("chosen-gallery-count").textContent = gallery.count;
    renderedChosenContent = chosenContentKey();
    galleryNode.querySelectorAll("button").forEach((button) => {
      button.setAttribute("aria-describedby", "setup-validation chosen-availability");
      button.addEventListener("click", () => {
        const cardId = button.getAttribute("data-choose-card-id");
        const status = document.getElementById("chosen-availability");
        if (appState.draft.chosenCardIds.includes(cardId)) {
          status.textContent = "This card is already selected. Remove it below before selecting it again.";
          return;
        }
        if (appState.draft.chosenCardIds.length >= appState.draft.cardCount) {
          status.textContent = `Selection is full (${appState.draft.cardCount} cards). Remove a selected card below or increase the card count.`;
          return;
        }
        const next = addChosenCard(appState.draft, deck, cardId);
        if (next === appState.draft) return;
        const restoreFocus = document.activeElement === button;
        appState.draft = next;
        refreshChosenSelection(deck);
        if (restoreFocus) focusControl(findControl("data-choose-card-id", cardId));
        status.textContent = "Card selected.";
      });
    });
    restoreChosenFocus(focused);
  };
  const refreshChosenSelection = (deck) => {
    const focused = document.activeElement;
    updateValidation();
    refreshChosenGallery(deck);
    const selection = renderChosenSelection(deck, appState.draft);
    document.getElementById("chosen-gallery-help").textContent = selection.help;
    document.getElementById("chosen-selection-empty").textContent = selection.empty;
    const summary = document.getElementById("chosen-selection");
    summary.innerHTML = selection.html;
    summary.querySelectorAll("[data-remove-chosen-card-id]").forEach((button) => {
      button.setAttribute("aria-describedby", "setup-validation chosen-availability");
      button.addEventListener("click", () => {
        const cardId = button.getAttribute("data-remove-chosen-card-id");
        const index = appState.draft.chosenCardIds.indexOf(cardId);
        const next = removeChosenCard(appState.draft, cardId);
        if (next === appState.draft) return;
        const restoreFocus = document.activeElement === button;
        appState.draft = next;
        refreshChosenSelection(deck);
        if (restoreFocus) {
          const neighbors = [...next.chosenCardIds.slice(index), ...next.chosenCardIds.slice(0, index).reverse()];
          const neighbor = neighbors.map((id) => findControl("data-remove-chosen-card-id", id)).find(Boolean);
          focusControl(neighbor || findControl("data-choose-card-id", cardId) || document.getElementById("chosen-search"));
        }
        document.getElementById("chosen-availability").textContent = `${cardName(deck, cardId)} removed. ${next.chosenCardIds.length} of ${next.cardCount} cards selected.`;
      });
    });
    summary.querySelectorAll("[data-move-chosen-card-id]").forEach((button) => {
      button.setAttribute("aria-describedby", "setup-validation chosen-availability");
      button.addEventListener("click", () => {
        const cardId = button.getAttribute("data-move-chosen-card-id");
        const offset = Number(button.getAttribute("data-move-offset"));
        const next = moveChosenCard(appState.draft, cardId, offset);
        if (next === appState.draft) return;
        const restoreFocus = document.activeElement === button;
        appState.draft = next;
        refreshChosenSelection(deck);
        if (restoreFocus) focusControl(findControl("data-move-chosen-card-id", cardId, offset)
          || findControl("data-move-chosen-card-id", cardId, -offset)
          || findControl("data-remove-chosen-card-id", cardId));
        document.getElementById("chosen-availability").textContent = `${cardName(deck, cardId)} moved to position ${next.chosenCardIds.indexOf(cardId) + 1} of ${next.chosenCardIds.length}.`;
      });
    });
    restoreChosenFocus(focused);
  };
  const bindChosenControls = () => {
    const search = document.getElementById("chosen-search");
    const deck = appState.decks.find((deck) => deck.id === appState.draft.deckId);
    if (!search || !deck) return;
    refreshChosenSelection(deck);
    search.addEventListener("input", (event) => {
      appState.draft.gallerySearch = event.target.value;
      const currentDeck = appState.decks.find((entry) => entry.id === appState.draft.deckId);
      if (currentDeck) refreshChosenGallery(currentDeck);
    });
  };
  bindChosenControls();

  const updateSteps = () => {
    const hasQ = (questionInput?.value || "").trim().length > 0;
    const hasDeck = Boolean(appState.draft.deckId);
    const hasCount = Boolean(appState.draft.cardCount);

    const isChosen = appState.draft.selectionMode === "choose";
    const steps = {
      "home-step-deck": hasQ,
      "home-step-count": hasQ && hasDeck,
      "home-step-mode": hasQ && hasDeck,
      "home-step-chosen": hasQ && hasDeck && isChosen,
      "home-step-draw": hasQ && hasDeck && hasCount,
    };
    Object.entries(steps).forEach(([id, visible]) => {
      if (visible) showHomeStep(id);
      else hideHomeStep(id);
    });
    document.querySelectorAll(".mode-btn").forEach((button) => {
      const selected = button.getAttribute("data-selection-mode") === appState.draft.selectionMode;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    const startButton = document.getElementById("start-draw");
    if (startButton) {
      startButton.textContent = isChosen ? "Start reading" : "Draw cards";
    }
    updateValidation();
    const chosenStep = document.getElementById("home-step-chosen");
    if (chosenStep && renderedChosenKey !== chosenSetupKey()) {
      chosenStep.innerHTML = renderChosenSetup();
      renderedChosenKey = chosenSetupKey();
      bindChosenControls();
    }
  };

  questionInput?.addEventListener("input", (e) => {
    appState.draft.question = e.target.value;
    syncQuestionSize(e.target);
    updateSteps();
  });

  // Enter and Shift+Enter retain the textarea's native newline behavior.

  const bindDeckControls = () => document.querySelectorAll(".deck-tile").forEach((el) => {
    el.setAttribute("aria-describedby", "setup-validation");
    el.addEventListener("keydown", (event) => {
      const direction = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (!direction) return; // Native Enter/Space activation still selects, never starts.
      event.preventDefault();
      const tiles = Array.from(document.querySelectorAll(".deck-tile"));
      // Follow DOM order in either axis; clamp rather than wrap at the ends.
      tiles[Math.max(0, Math.min(tiles.length - 1, tiles.indexOf(el) + direction))]?.focus();
    });
    el.addEventListener("click", () => {
      const deckId = el.getAttribute("data-deck-id");
      if (!deckId) return;
      if (deckId !== appState.draft.deckId) {
        appState.draft = changeDraftDeck(appState.draft, deckId);
      }
      document.querySelectorAll(".deck-tile").forEach((t) => {
        const isThis = t.getAttribute("data-deck-id") === deckId;
        t.classList.toggle("selected", isThis);
        t.setAttribute("aria-pressed", String(isThis));
      });
      updateSteps();
    });
  });

  bindDeckControls();

  document.querySelectorAll(".count-btn").forEach((el) => {
    el.addEventListener("click", () => {
      const count = clampCardCount(el.getAttribute("data-count"));
      if (count !== appState.draft.cardCount) {
        appState.draft = changeDraftCount(appState.draft, count);
      }
      document.querySelectorAll(".count-btn").forEach((b) => {
        const isThis = Number(b.getAttribute("data-count")) === count;
        b.classList.toggle("selected", isThis);
        b.setAttribute("aria-pressed", String(isThis));
      });
      updateSteps();
    });
  });

  document.querySelectorAll(".mode-btn").forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.getAttribute("data-selection-mode");
      if (mode === appState.draft.selectionMode) return;
      appState.draft = changeSelectionMode(appState.draft, mode);
      updateSteps();
    });
  });

  document.getElementById("return-reading")?.addEventListener("click", () => {
    if (startedReadingIdentity === readingRuntimeIdentity(appState.draft)) navigate(APP_ROUTES.DRAW, false);
  });
  document.getElementById("start-draw")?.addEventListener("click", startDraw);

  const deckMarkup = () => appState.decks.map((deck) => renderDeckTile(deck, {
    selected: deck.id === appState.draft.deckId, dataAttribute: "data-deck-id",
  })).join("");
  let renderedDeckMarkup = deckMarkup();
  // Keep the setup nodes (and pending start) alive during cache/network updates.
  refreshNewSetup = () => {
    const badge = document.querySelector(".section-header")?.querySelector(".pill");
    if (badge) {
      const online = appState.network === "online";
      badge.textContent = online ? "Online" : "Offline";
      badge.classList.toggle("online", online);
      badge.classList.toggle("offline", !online);
    }
    const focused = document.activeElement;
    const attributes = ["data-choose-card-id", "data-remove-chosen-card-id", "data-move-chosen-card-id", "data-deck-id"];
    const attribute = attributes.find((name) => focused?.getAttribute(name) != null);
    const id = attribute && focused.getAttribute(attribute);
    const offset = focused?.getAttribute("data-move-offset");
    const nextDeckMarkup = deckMarkup();
    if (nextDeckMarkup !== renderedDeckMarkup) {
      document.getElementById("setup-deck-tiles").innerHTML = nextDeckMarkup;
      bindDeckControls();
      renderedDeckMarkup = nextDeckMarkup;
    }
    if (questionInput.value !== appState.draft.question) questionInput.value = appState.draft.question;
    syncQuestionSize(questionInput);
    document.querySelectorAll(".count-btn").forEach((button) => {
      const selected = Number(button.getAttribute("data-count")) === appState.draft.cardCount;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    const nextChosenContent = chosenContentKey();
    const panelChanged = renderedChosenKey !== chosenSetupKey();
    updateSteps();
    const search = document.getElementById("chosen-search");
    if (search && search.value !== appState.draft.gallerySearch) search.value = appState.draft.gallerySearch;
    if (!panelChanged && nextChosenContent !== renderedChosenContent) {
      const deck = appState.decks.find((entry) => entry.id === appState.draft.deckId);
      if (deck && document.getElementById("chosen-search")) refreshChosenSelection(deck);
    }
    renderedChosenContent = nextChosenContent;
    if (attribute) focusControl(findControl(attribute, id, offset ?? undefined));
  };

  bindBackButton();
}

function renderBrowse() {
  if (appState.browse.stage === "spread" && !appState.decks.some(deck => deck.id === appState.browse.deckId)) {
    appState.browse.stage = "select";
  }

  if (appState.browse.stage !== "spread") {
    const deckTiles = appState.decks.map((deck) => renderDeckTile(deck, {
      selected: deck.id === appState.browse.deckId,
      dataAttribute: "data-browse-deck",
      detail: "full",
      metaItems: [`${deck.cards.length} cards`],
    })).join("");

    return renderPagePanel({
      backHref: "/",
      title: "Browse Cards",
      subtitle: "Choose a deck first, then open any card and move through the pack.",
      body: `
        <div class="browse-select-intro">
          <p class="home-step-eyebrow">Choose a deck</p>
          ${renderMetaLine([`${appState.decks.length} decks available`])}
          ${appState.decks.length ? "" : '<p>No published decks are available. Connect and reload, or ask the developer to check the deck catalog and assets.</p>'}
        </div>
        <div class="deck-tiles deck-tiles--browse deck-tiles--catalog" role="group" aria-label="Deck selection">${deckTiles}</div>
      `,
    });
  }

  const deck = deckById(appState.browse.deckId);
  const cards = deck?.cards || [];
  const total = cards.length;
  const idx = Math.max(0, Math.min((appState.viewer.kind === "browse" ? appState.viewer.index : appState.browse.cardIndex) ?? 0, total - 1));
  const card = cards[idx];

  return renderPagePanel({
    backHref: null,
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
    `,
  }) + (appState.viewer.kind === "browse" && card ? renderSharedViewerOverlay() : "");
}

function bindBrowse() {
  const deck = deckById(appState.browse.deckId);
  const total = deck?.cards?.length || 0;

  document.querySelectorAll("[data-browse-deck]").forEach((el) => {
    el.addEventListener("click", () => {
      const deckId = el.getAttribute("data-browse-deck");
      if (!deckId) return;
      appState.browse.deckId = deckId;
      appState.browse.cardIndex = 0;
      closeSharedViewer(false);
      appState.browse.stage = "spread";
      renderCurrentRoute(true);
    });
  });

  document.getElementById("browse-change-deck")?.addEventListener("click", () => {
    appState.browse.stage = "select";
    closeSharedViewer(false);
    renderCurrentRoute(true);
  });

  document.querySelectorAll("[data-browse-card]").forEach((el) => {
    el.addEventListener("click", () => {
      const idx = Number(el.getAttribute("data-browse-card"));
      if (!Number.isFinite(idx)) return;
      appState.browse.cardIndex = idx;
      openSharedViewer("browse", idx);
      renderCurrentRoute(true);
    });
  });

  if (appState.browse.stage === "spread") {
    document.querySelector(".back-btn")?.addEventListener("click", (event) => {
      event.preventDefault();
      appState.browse.stage = "select";
      closeSharedViewer(false);
      renderCurrentRoute(true);
    });
  } else {
    bindBackButton();
  }

  bindSharedViewerOverlay();
}

function drawCards(deckId, count) {
  const deck = appState.decks.find((candidate) => candidate.id === deckId);
  const bag = [...new Map((deck?.cards || [])
    .filter((card) => typeof card?.id === "string" && card.id.length > 0)
    .map((card) => [card.id, card])).values()];
  if (!Number.isInteger(count) || count < 1 || count > 7 || count > bag.length) return [];
  const picked = [];
  const drawCount = count;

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
  const isChosen = appState.draft.selectionMode === "choose";
  const deck = deckById(appState.draft.deckId);
  const revealedCount = Object.values(appState.draft.revealed).filter(Boolean).length;
  const allRevealed = appState.draft.drawnCards.length > 0 && revealedCount >= appState.draft.drawnCards.length;
  if (appState.viewer.kind === "draw"
    && (!Number.isInteger(appState.viewer.index) || !appState.draft.drawnCards[appState.viewer.index])) {
    closeSharedViewer(false);
  }

  return `${renderPagePanel({
    backHref: practiceSession ? APP_ROUTES.PRACTICE : APP_ROUTES.NEW,
    title: appState.draft.question || "Draw Cards",
    panelClass: "draw-panel",
    body: `
      ${renderMetaLine([deck.label, `${appState.draft.drawnCards.length} card${appState.draft.drawnCards.length !== 1 ? "s" : ""}`])}
      ${renderCardGrid(appState.draft.drawnCards, {
        deckCardback: deck.cardback,
        revealedMap: appState.draft.revealed,
        interactiveAttribute: "data-reveal",
        forceFaceUp: isChosen,
        interactiveFaceUp: isChosen,
        gridClass: isChosen ? "draw-cards draw-cards--chosen" : "draw-cards",
        emptyLabel: "Draw a spread to begin",
        showFaceDownInstruction: false,
      })}
      <p class='draw-reveal-instruction muted'>${allRevealed ? "Tap any card to examine it." : "Tap any card to reveal it."}</p>
      <div class="button-row">
        ${allRevealed ? "" : "<button id='reveal-all' class='secondary'>Reveal All</button>"}
      </div>
      <hr class="separator">
      <label class="draw-interpretation-label"><span class="draw-interpretation-title">Interpretation</span>
        <textarea id="interpretation">${escapeHtml(appState.draft.interpretationText)}</textarea>
      </label>
      <div class="button-row">
        <button id="copy-card-names" type="button" class="secondary" aria-describedby="copy-card-names-feedback">Copy card names to interpretation</button>
      </div>
      <p id="copy-card-names-feedback" role="status" aria-live="polite"></p>
      <div class="button-row">
        <button id="edit-setup" class="secondary">Edit setup</button>
        <button id="fresh-reading" class="secondary">Start new reading</button>
        <button id="save-reading">Save Reading</button>
      </div>
      ${appState.network === "offline" ? "<p class='muted'>Saving stays local while offline. Sharing depends on the apps available on your device and may still need a connection.</p>" : ""}
    `,
  })}
    ${renderSharedViewerOverlay()}`;
}

function syncInterpretationDraft() {
  if (appState.draft.interpretationDirty) return;
  const nextText = buildInterpretationDraft(appState.draft.drawnCards, appState.draft.revealed);
  appState.draft.interpretationText = nextText;
  appState.draft.cardNamesPrefix = nextText;
  const field = document.getElementById("interpretation");
  if (field && field.value !== nextText) {
    const { selectionStart, selectionEnd } = field;
    field.value = nextText;
    if (document.activeElement === field) {
      field.setSelectionRange(selectionStart, selectionEnd);
    }
  }
}

function bindDraw() {
  document.getElementById("edit-setup")?.addEventListener("click", () => navigate(practiceSession ? APP_ROUTES.PRACTICE : APP_ROUTES.NEW, false));
  document.getElementById("fresh-reading")?.addEventListener("click", () => navigate(practiceSession ? APP_ROUTES.PRACTICE : APP_ROUTES.NEW));
  const updateDrawRevealInstruction = () => {
    const hint = document.querySelector(".draw-reveal-instruction");
    if (!hint) return;
    const revealedCount = Object.values(appState.draft.revealed).filter(Boolean).length;
    const allRevealed = appState.draft.drawnCards.length > 0 && revealedCount >= appState.draft.drawnCards.length;
    hint.textContent = allRevealed
      ? "Tap any card to examine it."
      : "Tap any card to reveal it.";
  };

  const syncRevealAllButton = () => {
    const button = document.getElementById("reveal-all");
    if (!button) return;
    const revealedCount = Object.values(appState.draft.revealed).filter(Boolean).length;
    const allRevealed = appState.draft.drawnCards.length > 0 && revealedCount >= appState.draft.drawnCards.length;
    button.hidden = allRevealed;
  };

  document.querySelectorAll("[data-reveal]").forEach((el) => {
    el.addEventListener("mousedown", (event) => {
      event.preventDefault();
    });
    el.addEventListener("click", () => {
      const idx = Number(el.getAttribute("data-reveal"));
      if (appState.draft.revealed[idx]) {
        openSharedViewer("draw", idx);
        renderCurrentRoute(true);
        return;
      }
      appState.draft.revealed[idx] = true;
      el.classList.add("revealed");
      updateDrawRevealInstruction();
      syncInterpretationDraft();
      syncRevealAllButton();
    });
  });
  document.getElementById("reveal-all")?.addEventListener("click", () => {
    appState.draft.drawnCards.forEach((_, idx) => {
      appState.draft.revealed[idx] = true;
    });
    document.querySelectorAll("[data-reveal]").forEach((el) => {
      el.classList.add("revealed");
    });
    updateDrawRevealInstruction();
    syncInterpretationDraft();
    syncRevealAllButton();
  });
  const field = document.getElementById("interpretation");
  let editorSource = appState.draft.interpretationText;
  let draftEditor = createInterpretationEditor(editorSource);
  const alignEditor = () => {
    if (editorSource !== appState.draft.interpretationText) {
      editorSource = appState.draft.interpretationText;
      draftEditor = createInterpretationEditor(editorSource);
    }
  };
  // Set via the native value API; HTML parsing must not normalize source CR.
  if (field) field.value = appState.draft.interpretationText;
  field?.addEventListener('beforeinput', event => {
    alignEditor();
    draftEditor.beforeInput({ selectionStart: field.selectionStart, selectionEnd: field.selectionEnd, inputType: event.inputType });
  });
  field?.addEventListener("input", () => {
    // Reveal auto-updates may have changed the source since this binding.
    alignEditor();
    appState.draft.interpretationText = draftEditor.input(field.value);
    editorSource = appState.draft.interpretationText;
    appState.draft.cardNamesPrefix = recoverCardPrefix(appState.draft);
    appState.draft.interpretationDirty = true;
    scheduleDraft();
  });
  document.getElementById('copy-card-names')?.addEventListener('click', () => {
    const result = copyCardNames(appState.draft);
    if (result.refused) {
      document.getElementById('copy-card-names-feedback').textContent = `Card names could not be copied: the result would exceed ${MAX_INTERPRETATION_LENGTH.toLocaleString('en-US')} UTF-16 code units. Shorten the interpretation, then retry. Your text is unchanged.`;
      return;
    }
    const oldLength = textareaText(appState.draft.interpretationText.slice(0, result.replacedLength)).length;
    const newLength = textareaText(result.prefix).length;
    const move = offset => offset >= oldLength ? offset + newLength - oldLength : newLength;
    const start = move(field.selectionStart ?? oldLength);
    const end = move(field.selectionEnd ?? oldLength);
    appState.draft.interpretationText = result.text;
    appState.draft.cardNamesPrefix = result.prefix;
    editorSource = result.text;
    draftEditor = createInterpretationEditor(result.text);
    field.value = result.text;
    field.focus();
    field.setSelectionRange(start, end);
    document.getElementById('copy-card-names-feedback').textContent = result.fallback
      ? 'The previous card list was changed or could not be verified. A current list was added above your text; all existing text was kept.'
      : 'Card names refreshed. Your interpretation was kept.';
    scheduleDraft();
  });
  document.getElementById("save-reading")?.addEventListener("click", async () => {
    if (pendingReadingWrite !== null) return;
    const reading = createReadingFromDraft(appState.draft, deckLabel);
    const result = await persistReading('save-reading', async () => {
      // Timestamp IDs are legacy behavior; never upsert over an existing one.
      if (await readingStorage.get(reading.id)) throw new Error('Reading id already exists; retry Save Reading');
      return readingStorage.save(reading);
    },
      "Reading could not be saved. Your cards and interpretation are unchanged. Free browser storage or allow site storage, then retry Save Reading.");
    if (!result.ok) return;
    const readings = [reading, ...appState.readings];
    abandonDraft("Reading was saved, but its unfinished draft could not be removed. Allow storage, then use Discard on Home to remove the stale draft.");
    startedReadingIdentity = null;
    closeSharedViewer(false);
    appState.readings = readings;
    navigate(`/reading/${encodeURIComponent(reading.id)}`);
  });

  bindBackButton();

  bindSharedViewerOverlay();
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
            ? `${card.imagePath ? `<img class="card-zoom-image" src="${escapeHtml(imageUrl(card.imagePath))}" alt="${escapeHtml(card.name)}" />` : "<div class='card-zoom-placeholder'>Revealed card</div>"}`
            : `
              <button class="card-zoom-flip" id="card-viewer-flip" type="button" aria-label="Turn card over">
                ${deckCardback ? `<img class="card-zoom-image" src="${escapeHtml(deckCardback)}" alt="Card back" />` : "<div class='card-zoom-placeholder'>Face Down</div>"}
              </button>
            `}
          <figcaption class="card-zoom-caption">
            <div class="card-zoom-identity" id="card-viewer-identity" role="region" aria-label="Card name, context and count" tabindex="0">
              ${isRevealed ? `<p class="zoom-card-name">${escapeHtml(card.name)}</p>` : `<strong>${escapeHtml(faceDownLabel)}</strong>`}
              <span class="card-zoom-context">${[captionPrefix, countLabel].filter(Boolean).map(escapeHtml).join(" · ")}</span>
            </div>
            <div class="card-zoom-hints muted">
              <span>Swipe left/right or use arrow keys</span>
              <span>Swipe up/down or press Escape to close</span>
            </div>
          </figcaption>
        </figure>
      </div>
    </div>
  `;
}

function openSharedViewer(kind, index, readingId = "") {
  if (appState.viewer.kind === null) restoreViewerFocus = captureDialogReturnFocus(document);
  appState.viewer.kind = kind;
  appState.viewer.index = index;
  appState.viewer.readingId = readingId;
}

function closeSharedViewer(shouldRender = true) {
  if (appState.viewer.kind === null) return;
  appState.viewer.kind = null;
  appState.viewer.index = null;
  appState.viewer.readingId = "";
  disposeViewerDialog?.({ restore: false });
  disposeViewerDialog = null;
  const restore = restoreViewerFocus;
  restoreViewerFocus = null;
  if (shouldRender) renderCurrentRoute(true);
  restore?.();
}

function getSharedViewerContext() {
  if (appState.viewer.kind === "draw") {
    const idx = appState.viewer.index;
    if (idx === null || idx < 0 || idx >= appState.draft.drawnCards.length) return null;
    const deck = deckById(appState.draft.deckId);
    return {
      card: appState.draft.drawnCards[idx],
      deckCardback: deck.cardback,
      isRevealed: Boolean(appState.draft.revealed[idx]),
      countLabel: `${idx + 1} of ${appState.draft.drawnCards.length}`,
      faceDownLabel: "Face down - click to turn over",
      captionPrefix: "",
      total: appState.draft.drawnCards.length,
      index: idx,
    };
  }

  if (appState.viewer.kind === "browse") {
    const deck = deckById(appState.browse.deckId);
    const idx = appState.viewer.index;
    if (!deck || idx === null || idx < 0 || idx >= deck.cards.length) return null;
    return {
      card: deck.cards[idx],
      deckCardback: deck.cardback,
      isRevealed: true,
      countLabel: `${idx + 1} of ${deck.cards.length}`,
      captionPrefix: deck.label,
      total: deck.cards.length,
      index: idx,
    };
  }

  if (appState.viewer.kind === "reading") {
    const reading = appState.readings.find((item) => item.id === appState.viewer.readingId);
    const idx = appState.viewer.index;
    if (!reading || idx === null || idx < 0 || idx >= reading.cards.length) return null;
    const deck = deckById(reading.deckId);
    return {
      card: reading.cards[idx],
      deckCardback: deck?.cardback || "",
      isRevealed: true,
      countLabel: `${idx + 1} of ${reading.cards.length}`,
      captionPrefix: reading.deckLabel || deckLabel(reading.deckId),
      total: reading.cards.length,
      index: idx,
    };
  }

  return null;
}

function renderSharedViewerOverlay() {
  const context = getSharedViewerContext();
  if (!context) return "";

  return renderCardViewerOverlay({
    card: context.card,
    deckCardback: context.deckCardback,
    isRevealed: context.isRevealed,
    countLabel: context.countLabel,
    faceDownLabel: context.faceDownLabel,
    captionPrefix: context.captionPrefix,
  });
}

function shiftSharedViewer(delta) {
  const context = getSharedViewerContext();
  if (!context || context.total <= 1) return;
  const next = (context.index + delta + context.total) % context.total;

  if (appState.viewer.kind === "browse") {
    appState.browse.cardIndex = next;
  }

  openSharedViewer(appState.viewer.kind, next, appState.viewer.readingId);
  renderCurrentRoute(true);
}

function animateCardsEntrance() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll(".card-slot").forEach((el, i) => {
    el.classList.add("entering");
    el.style.setProperty("--entrance-index", String(i));
  });
}

function queueResponsiveStripSync() {
  if (responsiveStripFrame) {
    cancelAnimationFrame(responsiveStripFrame);
  }
  responsiveStripFrame = requestAnimationFrame(() => {
    responsiveStripFrame = 0;
    syncResponsiveStripLayouts();
  });
}

function syncResponsiveStripLayouts() {
  applyResponsiveStripLayout(document.querySelector(".draw-cards"), ".card-slot:not(.card-slot--empty)", {
    ...stripPolicy.draw,
    widthVar: "--responsive-card-width",
    overlapVar: "--responsive-card-overlap",
    gapVar: "--responsive-card-gap",
  });

  document.querySelectorAll(".journal-thumbs").forEach((container) => {
    applyResponsiveStripLayout(container, ".journal-thumb", {
      ...stripPolicy.journal,
      widthVar: "--journal-thumb-size",
      overlapVar: "--journal-thumb-overlap",
      gapVar: "--journal-thumb-gap",
    });
  });
}

function applyResponsiveStripLayout(container, itemSelector, options) {
  if (!container) return;
  const items = Array.from(container.querySelectorAll(itemSelector));
  if (items.length === 0) return;

  const layout = computeFittedStripLayout({
    containerWidth: container.clientWidth,
    itemCount: items.length,
    maxItemWidth: options.maxItemWidth,
    minItemWidth: options.minItemWidth,
    maxOverlapRatio: options.maxOverlapRatio,
    maxGap: options.maxGap,
  });

  container.style.setProperty(options.widthVar, `${layout.itemWidth}px`);
  container.style.setProperty(options.overlapVar, `${layout.overlap}px`);
  container.style.setProperty(options.gapVar, `${layout.gap}px`);
}

function bindSharedViewerOverlay() {
  const context = getSharedViewerContext();
  if (!context) return;

  bindCardViewerOverlay({
    onFlip: () => {
      if (appState.viewer.kind !== "draw") return;
      const idx = appState.viewer.index;
      if (idx === null) return;
      appState.draft.revealed[idx] = true;
      syncInterpretationDraft();
      scheduleDraft();
      renderCurrentRoute(true);
    },
    onClose: () => closeSharedViewer(true),
    onShift: shiftSharedViewer,
  });
}

function bindCardViewerOverlay({ onFlip, onClose, onShift }) {
  const backdrop = document.getElementById("card-viewer-backdrop");
  const figure = document.getElementById("card-viewer-figure");
  if (!backdrop || !figure) return;
  disposeViewerDialog = activateDialog(backdrop, {
    onClose,
    initialFocus: document.getElementById("card-viewer-flip") || document.getElementById("card-viewer-identity"),
    restoreFocus: () => restoreViewerFocus?.(),
  });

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

  const identity = document.getElementById("card-viewer-identity");
  const swipeState = { touch: null, pointer: null };
  const minSwipeDistance = 42;

  // Observe identity-origin events, but never cancel their native scrolling/zoom.
  // Track each input independently so cancelled or end-outside gestures cannot
  // leave a start point behind or turn a touch into a duplicate pointer swipe.
  function onStart(kind, event, x, y) {
    swipeState[kind] = identity?.contains(event.target) ? null : { x, y };
  }

  function onEnd(kind, x, y) {
    const start = swipeState[kind];
    swipeState[kind] = null;
    if (!start) return;
    const dx = x - start.x;
    const dy = y - start.y;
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
    onStart("touch", event, touch.clientX, touch.clientY);
  }, { passive: true });
  figure.addEventListener("touchend", (event) => {
    const touch = event.changedTouches[0];
    if (!touch) return;
    onEnd("touch", touch.clientX, touch.clientY);
  }, { passive: true });
  figure.addEventListener("touchcancel", () => {
    swipeState.touch = null;
  }, { passive: true });

  figure.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") return;
    onStart("pointer", event, event.clientX, event.clientY);
  });
  figure.addEventListener("pointerup", (event) => {
    if (event.pointerType === "touch") return;
    onEnd("pointer", event.clientX, event.clientY);
  });
  figure.addEventListener("pointercancel", () => {
    swipeState.pointer = null;
  });
}

function handleGlobalKeydown(event) {
  if (pendingReadingWrite !== null) return;
  if (appState.viewer.kind === null) return;

  if (event.key === "Escape") {
    event.preventDefault();
    closeSharedViewer(true);
    return;
  }

  if (document.getElementById("card-viewer-identity")?.contains(event.target)) return;

  if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    event.preventDefault();
    shiftSharedViewer(-1);
    return;
  }

  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    event.preventDefault();
    shiftSharedViewer(1);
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
  const interpretation = reading.interpretation || "";

  return renderPagePanel({
    backHref: "/history",
    title: reading.question,
    panelClass: "reading-detail-panel",
    body: `
      ${renderMetaLine([date, time, deckName, `${n} card${n !== 1 ? "s" : ""}`])}
      ${renderCardGrid(reading.cards, {
        deckCardback: deck?.cardback || "",
        forceFaceUp: true,
        interactiveFaceUp: true,
        interactiveAttribute: "data-reading-card",
        gridClass: "reading-detail-cards",
      })}
      <p>Created: ${escapeHtml(reading.createdAt)}</p>
      ${(reading.editTimestamps || []).map(date => `<p>Edited: ${escapeHtml(date)}</p>`).join('')}
      ${savedEditor?.id === reading.id
        ? `<label>Interpretation<textarea id="saved-interpretation"></textarea></label><div class="button-row"><button id="save-interpretation">Save changes</button><button id="cancel-interpretation" class="secondary">Cancel</button></div>`
        : `<div class="reading-detail-interpretation"><p>${escapeHtml(interpretation).replace(/\r\n|\r|\n/g, "<br>")}</p></div><button id="edit-interpretation" class="secondary">Edit interpretation</button>`}
      <div class="button-row">
        <button id="share-reading" class="secondary">Share Reading</button>
      </div>
    `,
  }) + renderSharedViewerOverlay();
}

function bindReading() {
  const route = parseRoute(routePath());
  const reading = appState.readings.find((r) => r.id === route.readingId);

  document.querySelectorAll("[data-reading-card]").forEach((el) => {
    el.addEventListener("click", () => {
      const idx = Number(el.getAttribute("data-reading-card"));
      if (!Number.isFinite(idx) || !reading) return;
      openSharedViewer("reading", idx, reading.id);
      renderCurrentRoute(true);
    });
  });

  const editor = document.getElementById('saved-interpretation');
  if (editor && savedEditor) {
    editor.value = savedEditor.text;
    editor.addEventListener('beforeinput', event => {
      savedEditor.reconciler.beforeInput({ selectionStart: editor.selectionStart, selectionEnd: editor.selectionEnd, inputType: event.inputType });
    });
    editor.addEventListener('input', () => { savedEditor.text = savedEditor.reconciler.input(editor.value); });
  }
  document.getElementById('edit-interpretation')?.addEventListener('click', () => {
    savedEditor = { id: reading.id, original: reading.interpretation, text: reading.interpretation, reconciler: createInterpretationEditor(reading.interpretation) };
    renderCurrentRoute(true);
    document.getElementById('saved-interpretation')?.focus();
  });
  document.getElementById('cancel-interpretation')?.addEventListener('click', () => {
    if (!discardSavedEditor()) return;
    renderCurrentRoute(true);
  });
  document.getElementById('save-interpretation')?.addEventListener('click', async () => {
    if (pendingReadingWrite !== null) return;
    const result = await persistReading('edit-reading', () => saveInterpretation(appState.readings, reading.id, savedEditor.text,
      patch => readingStorage.save(patch)), 'Changes could not be saved. Your input is retained; allow storage or free space and retry.');
    if (!result.ok || !result.value.ok) return;
    appState.readings = result.value.readings;
    savedEditor = null;
    renderCurrentRoute(true);
  });

  document.getElementById("share-reading")?.addEventListener("click", () => {
    if (!reading) return;
    openShareSheet({ kind: "reading", reading });
  });

  bindBackButton();
  bindSharedViewerOverlay();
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

  const list = renderHistoryList();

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

function renderHistoryList() {
  return filteredReadings().length > 0
    ? filteredReadings().map((r) => {
      const thumbs = r.cards.slice(0, 4).map((card) => {
        const src = card.imagePath || deckById(r.deckId)?.cardback || "";
        const alt = card.imagePath ? escapeHtml(card.name) : "";
        const cardback = deckById(r.deckId)?.cardback || "";
        return src ? `<img class="journal-thumb" src="${escapeHtml(imageUrl(src))}" data-history-cardback="${escapeHtml(cardback)}" data-history-fallback="${!card.imagePath}" alt="${alt}" loading="lazy" />` : `<span class="journal-thumb" aria-hidden="true"></span>`;
      }).join("");

      const excerpt = Array.from((r.interpretation || "").trim()).slice(0, 120).join("");
      const deckName = escapeHtml(r.deckLabel || deckLabel(r.deckId));
      const dateStr = new Date(r.createdAt).toLocaleDateString();

      return `
        <li>
          <div class="reading-journal-card">
          <a data-reading-id="${escapeHtml(r.id)}" href="${routeUrl(`/reading/${escapeHtml(encodeURIComponent(r.id))}`)}">
            ${thumbs ? `<div class="journal-thumbs" data-responsive-strip="history">${thumbs}</div>` : ""}
            <h3 class="journal-question">${escapeHtml(r.question)}</h3>
            ${excerpt ? `<p class="journal-excerpt">${escapeHtml(excerpt)}</p>` : ""}
            <div class="journal-meta">
              <span class="journal-deck-badge">${deckName}</span>
              <span class="journal-date">${dateStr}</span>
            </div>
          </a>
            <button class="journal-delete" data-delete-reading-id="${escapeHtml(r.id)}" aria-label="Delete reading" title="Delete reading">
              <img src="${resourceUrl('icons/cancelled-svgrepo-com.svg')}" alt="" />
            </button>
          </div>
        </li>`;
    }).join("")
    : "<li class='muted'>No readings match this filter.</li>";

}

let historyImageErrorsBound = false;

function handleHistoryImageError(event) {
  const image = event.target;
  if (!image?.classList?.contains("journal-thumb") || !image.getAttribute("data-history-fallback")) return;
  const cardback = image.getAttribute("data-history-cardback");
  if (image.getAttribute("data-history-fallback") === "false" && cardback) {
    image.setAttribute("data-history-fallback", "true");
    image.setAttribute("alt", "");
    image.setAttribute("src", cardback);
  } else {
    const placeholder = document.createElement("span");
    placeholder.className = "journal-thumb";
    placeholder.setAttribute("aria-hidden", "true");
    image.replaceWith(placeholder);
  }
}

function bindHistory() {
  bindBackButton();
  // Errors do not bubble. One native capture listener survives subtree renders.
  if (!historyImageErrorsBound) {
    document.addEventListener("error", handleHistoryImageError, true);
    historyImageErrorsBound = true;
  }

  document.getElementById("history-search")?.addEventListener("input", (e) => {
    appState.historyFilter.search = e.target.value;
    renderCurrentRoute(true);
  });
  document.getElementById("history-deck")?.addEventListener("change", (e) => {
    appState.historyFilter.deckId = e.target.value;
    renderCurrentRoute(true);
  });
  bindHistoryEntries();
}

function bindHistoryEntries() {
  document.querySelectorAll("[data-reading-id]").forEach((el) => {
    el.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button > 0) return;
      event.preventDefault();
      navigate(`/reading/${encodeURIComponent(el.getAttribute("data-reading-id"))}`);
    });
  });
  document.querySelectorAll("[data-delete-reading-id]").forEach((el) => {
    el.addEventListener("click", async (event) => {
      event.stopPropagation();
      if (pendingReadingWrite !== null) return;
      const readingId = el.getAttribute("data-delete-reading-id");
      if (!readingId) return;
      const reading = appState.readings.find((r) => r.id === readingId);
      const label = reading ? `"${reading.question || "(untitled)"}"` : "this reading";
      const confirmed = window.confirm(`Delete ${label} from history?`);
      if (!confirmed) return;
      const result = await persistReading('delete-reading', () => readingStorage.remove(readingId),
        "Reading could not be deleted. History is unchanged. Allow browser storage or free space, then retry Delete.");
      if (!result.ok) return;
      const readings = appState.readings.filter((r) => r.id !== readingId);
      appState.readings = readings;
      renderCurrentRoute(true);
    });
  });
}

function renderSettings() {
  const cachedCount = appState.decks.filter((deck) => appState.deckCacheStatus[deck.id] === "cached").length;
  const deckCards = appState.decks.map((deck) => renderSettingsDeckCard(deck)).join("");

  return renderPagePanel({
    backHref: "/",
    title: "Settings & Decks",
    subtitle: "Defaults, offline controls, and deck management in one place.",
    panelClass: "settings-panel",
    body: `
      <div class="settings-sections settings-sections--info">
        ${renderSettingsChecklist("Install & Offline Help", [
          "<strong>iOS:</strong> Share -> Add to Home Screen",
          "<strong>Android:</strong> Add to Home Screen from browser menu",
          "<strong>Desktop:</strong> Use browser install option",
          "<strong>Offline:</strong> Existing readings can be saved to file offline; sharing depends on the apps available on your device and may still need a connection.",
        ])}
      </div>
      <section class="settings-controls-card">
        <div class="settings-summary">
          <article class="settings-summary-card">
            <span class="settings-summary-label">Cached decks</span>
            <strong>${cachedCount} / ${appState.decks.length}</strong>
          </article>
        </div>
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
      </section>
      <section class="settings-deck-library">
        <div class="settings-block-header">
          <div>
            <p class="home-step-eyebrow">Deck library</p>
            <h3>Available decks</h3>
          </div>
          ${renderMetaLine([`${appState.decks.length} decks`, `${cachedCount} cached`])}
        </div>
        <div class="deck-library-grid">
          ${deckCards}
        </div>
      </section>
      <div class="settings-sections settings-sections--info">
        ${renderSettingsChecklist("Publish a Deck (Developers)", [
          "<strong>1. Create the folder:</strong> add <code>web/decks/&lt;deck-id&gt;/</code>, using lowercase kebab-case for the deck id.",
          "<strong>2. Add the manifest:</strong> create <code>web/decks/&lt;deck-id&gt;/&lt;deck-id&gt;.json</code>.",
          "<strong>3. Fill in the deck details:</strong> include <code>menuName</code>, <code>description</code>, <code>license</code>, <code>attribution</code>, optional <code>url</code>, and a <code>cards</code> array.",
          "<strong>4. List the cards:</strong> each card entry must include <code>filename</code> and can also include <code>index</code> and <code>name</code>.",
          "<strong>5. Add the images:</strong> place all referenced card images in that same folder and add a <code>cardback.jpg</code> file.",
          "<strong>6. Publish the catalog:</strong> run <code>npm run decks:generate</code> and <code>npm run decks:check</code>, then deploy the catalog and all deck assets together. Reload the app to see the published deck. This is a developer operation, not an in-app upload.",
        ])}
        ${renderSettingsChecklist("Licenses & Attribution", [
          "<strong>Icons:</strong> Industrial Sharp UI Icons by Siemens (MIT License).",
          "<strong>CBD Tarot de Marseille:</strong> Dr. Yoav Ben-Dov, Creative Commons BY-NC-SA 3.0 International. <a href=\"https://www.cbdtarot.com\" target=\"_blank\" rel=\"noopener noreferrer\">cbdtarot.com</a>.",
          "<strong>Rider-Waite Tarot:</strong> Public Domain. Source: <a href=\"https://sacred-texts.com/tarot/index.htm\" target=\"_blank\" rel=\"noopener noreferrer\">sacred-texts.com/tarot/index.htm</a>.",
        ])}
      </div>
    `,
  });
}

function bindSettings() {
  bindBackButton();
  document.getElementById("save-defaults")?.addEventListener("click", () => {
    const defaults = {
      deckId: document.getElementById("default-deck").value,
      cardCount: clampCardCount(document.getElementById("default-count").value),
    };
    const result = storage.saveDefaults(defaults);
    if (result.ok) storageMessages.delete("load-defaults");
    if (!reportStorage("save-defaults", result,
      "Defaults could not be saved. Your selections are unchanged. Allow browser storage or free space, then retry Save Defaults.")) return;
    appState.defaults = defaults;
    pendingSetupDefaults = { ...defaults };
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
  if (!deck) return;
  if ((await findCachedDeckIds([deck])).has(deckId)) {
    appState.cachedDeckIds.add(deckId);
    appState.deckCacheStatus[deckId] = "cached";
    return;
  }

  appState.cachedDeckIds.delete(deckId);
  appState.deckCacheStatus[deckId] = "caching";
  renderCurrentRoute(true);
  try {
    await cacheDeckForOffline(deck, appState.deckDefinitions);
    if (!(await findCachedDeckIds([deck])).has(deckId)) {
      throw new Error("Deck catalog or required assets are unavailable offline.");
    }
    appState.cachedDeckIds.add(deckId);
    saveCacheMetadata([...appState.cachedDeckIds]);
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
  saveCacheMetadata([]);
  for (const deck of appState.decks) {
    appState.deckCacheStatus[deck.id] = "not-cached";
  }
}

function openShareSheet(params) {
  closeActiveShareSheet?.();
  const { kind } = params;
  const isArchive = kind === "archive";

  let body;

  if (!isArchive) {
    body = `
      <div class="share-backdrop" id="share-backdrop">
        <section class="share-modal" role="dialog" aria-modal="true" aria-labelledby="share-dialog-title">
          <div class="share-modal-header">
            <h3 id="share-dialog-title">Share Reading</h3>
            <button class="share-close-btn" data-share="close" type="button" aria-label="Close">&#215;</button>
          </div>
          <p class="share-how-label">Preview only — choose a format below. Use Share as to send or save.</p>
          <div class="share-preview-controls" role="tablist" aria-label="Preview only: share format">
            <button class="secondary preview-mode-btn selected" type="button" data-preview-mode="message">Message</button>
            <button class="secondary preview-mode-btn" type="button" data-preview-mode="email">Email</button>
            <button class="secondary preview-mode-btn" type="button" data-preview-mode="save-text">Text</button>
            <button class="secondary preview-mode-btn" type="button" data-preview-mode="save-html">HTML</button>
          </div>
          <div class="share-preview-frame" id="share-preview-frame">
            <p class="muted">Preparing preview…</p>
          </div>
          <hr class="separator share-zero-margin">
          <div>
            <p class="share-how-label">Share as</p>
            <div class="share-actions">
              <button data-share="save-text">Save as Text</button>
              <button class="secondary" data-share="save-html">Save as HTML</button>
              <button data-share="message">Send as Message</button>
              <a class="button share-email-link" data-email-link>Send as email</a>
            </div>
            <p class='muted share-device-note'>Sharing opens your device's share options. Sending may still depend on the app you choose and your connection.</p>
          </div>
        </section>
      </div>
    `;
  } else {
    const archiveOptions = appState.readings.map((reading) => `
        <label class="archive-option">
          <input type="checkbox" data-archive-reading-id="${escapeHtml(reading.id)}" checked />
          <span>${escapeHtml(new Date(reading.createdAt).toLocaleDateString())} • ${escapeHtml(reading.question || "(untitled)")}</span>
        </label>
      `).join("");

    body = `
      <div class="share-backdrop" id="share-backdrop">
        <section class="share-modal" role="dialog" aria-modal="true" aria-labelledby="share-dialog-title">
          <div class="share-modal-header">
            <h3 id="share-dialog-title">Share Archive</h3>
            <button class="share-close-btn" data-share="close" type="button" aria-label="Close">&#215;</button>
          </div>
          <p class="muted share-zero-margin">Choose one or more readings, then select how to share.</p>
          <p class='muted share-device-note share-zero-margin'>Sharing opens your device's share options. Sending may still depend on the app you choose and your connection.</p>
          <p class="share-how-label">Preview only — choose a format below. Use Share as to send or save.</p>
          <div class="share-preview-controls" role="tablist" aria-label="Preview only: share format">
            <button class="secondary preview-mode-btn selected" type="button" data-preview-mode="message">Message</button>
            <button class="secondary preview-mode-btn" type="button" data-preview-mode="email">Email</button>
            <button class="secondary preview-mode-btn" type="button" data-preview-mode="save-text">Text</button>
            <button class="secondary preview-mode-btn" type="button" data-preview-mode="save-html">HTML</button>
          </div>
          <div class="share-preview-frame" id="share-preview-frame">
            <p class="muted">Preparing preview…</p>
          </div>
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
            <p class="muted">Download selected readings as HTML or Text</p>
            <div class="button-row">
              <button data-share="save-text">Save as Text</button>
              <button class="secondary" data-share="save-html">Save as HTML</button>
            </div>
          </div>
          <div class="share-option">
            <h4>Send as Message</h4>
            <p class="muted">Send using your device's share options</p>
            <button data-share="message">Send as Message</button>
          </div>
          <div class="share-option">
            <h4>Send as Email</h4>
            <p class="muted">Open an editable, unsent text draft. View the Email preview to copy text or copy/save card images separately.</p>
            <a class="button share-email-link" data-email-link>Send as email</a>
          </div>
        </section>
      </div>
    `;
  }

  document.body.insertAdjacentHTML("beforeend", body);
  const backdrop = document.getElementById("share-backdrop");
  if (!backdrop) return;

  let closed = false;
  let selectionRevision = 0;
  let disposeShareDialog;
  function closeSheet() {
    if (closed) return;
    closed = true;
    ++previewRequest;
    backdrop.remove();
    disposeShareDialog?.();
    if (closeActiveShareSheet === closeSheet) closeActiveShareSheet = null;
  }
  closeActiveShareSheet = closeSheet;
  disposeShareDialog = activateDialog(backdrop.querySelector(".share-modal"), {
    onClose: closeSheet,
    initialFocus: backdrop.querySelector('[data-share="close"]'),
  });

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
      ++selectionRevision;
      updatePreview();
    });
  });

  backdrop.querySelectorAll("[data-archive-reading-id]").forEach((input) => {
    input.addEventListener("change", () => {
      ++selectionRevision;
      updatePreview();
    });
  });

  let previewMode = "message";
  let previewRequest = 0;
  const shareOpenedAt = new Date().toISOString();
  const preparedContents = new Map();

  function currentShareContent() {
    const selectedIds = isArchive ? getSelectedArchiveIds() : [];
    const key = JSON.stringify(selectedIds);
    if (preparedContents.has(key)) return preparedContents.get(key);

    const payload = isArchive
      ? buildArchivePayload(appState.readings, selectedIds, { deckLabelResolver: deckLabel, nowIso: shareOpenedAt })
      : buildReadingPayload(params.reading, { deckLabelResolver: deckLabel });
    if (!payload) return null;

    const content = createShareContent(payload, {
      loadCardImageFile: buildCardImageFile,
      loadFileDataUrl: blobToDataUrl,
      canShareFiles: (files) => Boolean(navigator.share && navigator.canShare?.({ files })),
    });
    preparedContents.set(key, content);
    return content;
  }

  async function updatePreview(mode = previewMode) {
    if (closed) return;
    previewMode = mode;
    const requestId = ++previewRequest;
    const frame = backdrop.querySelector("#share-preview-frame");
    if (!frame) return;

    backdrop.querySelectorAll("[data-preview-mode]").forEach((button) => {
      button.classList.toggle("selected", button.getAttribute("data-preview-mode") === mode);
    });

    const content = currentShareContent();
    // The actual protocol link is ready synchronously, even while Message images load.
    backdrop.querySelectorAll("[data-email-link]").forEach((link) => {
      if (content) {
        link.href = content.getEmail().href;
        link.removeAttribute("aria-disabled");
      } else {
        link.removeAttribute("href");
        link.setAttribute("aria-disabled", "true");
      }
    });
    if (!content) {
      frame.innerHTML = `<p class="muted">${isArchive ? "Select at least one reading to preview." : "No reading available to preview."}</p>`;
      return;
    }

    frame.innerHTML = "<p class='muted'>Preparing preview…</p>";
    try {
      const markup = await buildSharePreviewMarkup(mode, content);
      if (requestId !== previewRequest) return;
      frame.innerHTML = markup;
    } catch (_) {
      if (requestId === previewRequest) {
        frame.innerHTML = "<p class='muted'>Couldn't prepare this preview. Try another format or Save to File.</p>";
      }
    }
  }

  backdrop.querySelectorAll("[data-preview-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      const mode = button.getAttribute("data-preview-mode");
      if (!mode) return;
      updatePreview(mode);
    });
  });

  backdrop.querySelectorAll("[data-share]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (closed) return;
      const action = button.getAttribute("data-share");
      if (action === "close") {
        closeSheet();
        return;
      }

      const content = currentShareContent();
      if (!content) {
        alert(isArchive ? "Select at least one reading to share." : "No readings available to share yet.");
        return;
      }

      const { payload } = content;
      if (action === "save-text") {
        downloadFile(payload.textFilename, payload.textContent, "text/plain;charset=utf-8");
        closeSheet();
        return;
      }
      if (action === "save-html") {
        const revision = selectionRevision;
        const html = await content.getHtml();
        if (closed || revision !== selectionRevision) return;
        const filename = `${sanitizeFilename(payload.textFilename.replace(/\.txt$/, "")).slice(0, 91)}.html`;
        downloadFile(filename, html, "text/html;charset=utf-8");
        closeSheet();
        return;
      }

      if (action === "message") {
        await sendAsMessage(content);
        return;
      }
    });
  });

  updatePreview(previewMode);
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

async function sendAsMessage(content) {
  if (!navigator.share) {
    alert("Messaging share is not available on this device. You can Save to File instead.");
    return;
  }

  try {
    const { title, text, files } = await content.getMessage();
    if (files.length > 0) {
      await navigator.share({ title, text, files });
      return;
    }

    await navigator.share({ title, text });
  } catch (error) {
    if (error && error.name === "AbortError") {
      return;
    }
    alert("Couldn't open sharing options. You can Save to File instead.");
  }
}

async function buildCardImageFile(card) {
  const url = absoluteUrl(card?.imagePath);
  if (!url) return null;

  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    const type = blob.type || guessImageMimeType(card.imagePath);
    const extension = extensionForMimeType(type, card.imagePath);
    const baseName = sanitizeFilename(`${String(card.position || "").padStart(2, "0")}-${card.name || "card"}`) || "card";
    return new File([blob], `${baseName}.${extension}`, { type });
  } catch (_) {
    return null;
  }
}

function guessImageMimeType(path) {
  const ext = String(path || "").split(".").pop()?.toLowerCase();
  switch (ext) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "svg":
      return "image/svg+xml";
    default:
      return "image/jpeg";
  }
}

function extensionForMimeType(type, path) {
  switch (type) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/svg+xml":
      return "svg";
    case "image/jpeg":
    default:
      return String(path || "").split(".").pop()?.toLowerCase() || "jpg";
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

bootstrap();
