const APP_ROUTES = {
  HOME: "/",
  DRAW: "/draw",
  INTERPRET: "/interpret",
  HISTORY: "/history",
  SETTINGS: "/settings",
  HELP: "/help/install-offline",
};

const DEMO_DECKS = [
  { id: "deck-a", label: "Deck A" },
  { id: "deck-b", label: "Deck B" },
];

const FALLBACK_CARDS = [
  "The Wanderer",
  "The Lantern",
  "River of Cups",
  "Seven of Winds",
  "Stone Gate",
  "Moon Mirror",
  "Field of Sparks",
  "Keeper of Roots",
];

const storage = {
  load() {
    const defaultsRaw = localStorage.getItem("card_reader_defaults");
    const readingsRaw = localStorage.getItem("card_reader_readings");
    return {
      defaults: defaultsRaw ? JSON.parse(defaultsRaw) : { deckId: "deck-a", cardCount: 3 },
      readings: readingsRaw ? JSON.parse(readingsRaw) : [],
    };
  },
  saveDefaults(defaults) {
    localStorage.setItem("card_reader_defaults", JSON.stringify(defaults));
  },
  saveReadings(readings) {
    localStorage.setItem("card_reader_readings", JSON.stringify(readings));
  },
};

const appState = {
  network: navigator.onLine ? "online" : "offline",
  defaults: { deckId: "deck-a", cardCount: 3 },
  draft: {
    question: "",
    deckId: "deck-a",
    cardCount: 3,
    drawnCards: [],
    revealed: {},
    interpretationText: "",
  },
  readings: [],
};

function bootstrap() {
  const loaded = storage.load();
  appState.defaults = loaded.defaults;
  appState.readings = loaded.readings;
  appState.draft.deckId = loaded.defaults.deckId;
  appState.draft.cardCount = loaded.defaults.cardCount;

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
  if (route.name === "draw" && !canStartDraw()) {
    return APP_ROUTES.HOME;
  }
  if (route.name === "interpret" && appState.draft.drawnCards.length === 0) {
    return APP_ROUTES.HOME;
  }
  if (route.name === "reading") {
    const exists = appState.readings.find((r) => r.id === route.readingId);
    if (!exists) return APP_ROUTES.HISTORY;
  }
  return null;
}

function canStartDraw() {
  const q = appState.draft.question.trim();
  return q.length > 0 && appState.draft.cardCount >= 1 && appState.draft.cardCount <= 7;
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
      bindReading(route.readingId);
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
      break;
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
  const deckOptions = DEMO_DECKS.map((d) => {
    const selected = d.id === appState.draft.deckId ? "selected" : "";
    return `<option value="${d.id}" ${selected}>${d.label}</option>`;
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
    appState.draft.cardCount = Number(e.target.value);
  });
  document.getElementById("start-draw")?.addEventListener("click", () => {
    if (!canStartDraw()) return;
    appState.draft.drawnCards = drawCards(appState.draft.cardCount);
    appState.draft.revealed = {};
    navigate(APP_ROUTES.DRAW);
  });
}

function drawCards(count) {
  const bag = [...FALLBACK_CARDS];
  const picked = [];
  while (picked.length < count && bag.length > 0) {
    const idx = Math.floor(Math.random() * bag.length);
    picked.push({ name: bag.splice(idx, 1)[0], position: picked.length + 1 });
  }
  return picked;
}

function renderDraw() {
  const slots = appState.draft.drawnCards.map((card, idx) => {
    const open = appState.draft.revealed[idx] ? card.name : "Face Down";
    return `<button class="card-slot secondary" data-reveal="${idx}">${escapeHtml(open)}</button>`;
  }).join("");
  return `
    <section class="panel">
      <h2>Draw Cards ${networkBadge()}</h2>
      <p class="muted">${escapeHtml(appState.draft.question)}</p>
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
      ${appState.network === "offline" ? "<p class='muted'>Saving is disabled offline in this first implementation phase.</p>" : ""}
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
      <p><strong>Deck:</strong> ${escapeHtml(reading.deckId)}</p>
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
    alert("Share actions are planned in card-reader-codex-b7a.3.");
  });
}

function renderHistory() {
  const list = appState.readings.length
    ? appState.readings.map((r) => `
      <li>
        <button class="secondary" data-reading-id="${r.id}">
          ${new Date(r.createdAt).toLocaleDateString()} - ${escapeHtml(r.question.slice(0, 60))}
        </button>
      </li>`).join("")
    : "<li class='muted'>No readings saved yet.</li>";
  return `
    <section class="panel">
      <h2>History ${networkBadge()}</h2>
      <ul>${list}</ul>
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindHistory() {
  bindShellActions();
  document.querySelectorAll("[data-reading-id]").forEach((el) => {
    el.addEventListener("click", () => {
      navigate(`/reading/${el.getAttribute("data-reading-id")}`);
    });
  });
}

function renderSettings() {
  return `
    <section class="panel">
      <h2>Settings / Decks ${networkBadge()}</h2>
      <div class="form-grid">
        <label>Default Deck
          <select id="default-deck">${DEMO_DECKS.map((d) => `<option value="${d.id}" ${d.id === appState.defaults.deckId ? "selected" : ""}>${d.label}</option>`).join("")}</select>
        </label>
        <label>Default Card Count
          <select id="default-count">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}" ${n === appState.defaults.cardCount ? "selected" : ""}>${n}</option>`).join("")}</select>
        </label>
      </div>
      <div class="button-row">
        <button id="save-defaults">Save Defaults</button>
        <button id="share-archive" class="secondary">Share Archive</button>
      </div>
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindSettings() {
  bindShellActions();
  document.getElementById("save-defaults")?.addEventListener("click", () => {
    appState.defaults = {
      deckId: document.getElementById("default-deck").value,
      cardCount: Number(document.getElementById("default-count").value),
    };
    storage.saveDefaults(appState.defaults);
    appState.draft.deckId = appState.defaults.deckId;
    appState.draft.cardCount = appState.defaults.cardCount;
  });
  document.getElementById("share-archive")?.addEventListener("click", () => {
    alert("Archive sharing is planned in card-reader-codex-b7a.3.");
  });
}

function renderHelp() {
  return `
    <section class="panel">
      <h2>Install & Offline Help</h2>
      <p><strong>iOS:</strong> Share -> Add to Home Screen</p>
      <p><strong>Android:</strong> Add to Home Screen from browser menu</p>
      <p><strong>Desktop:</strong> Use browser install option.</p>
      <p><strong>Offline:</strong> In this initial phase, reading save is online-only.</p>
    </section>
    <section class="panel">${renderShellActions()}</section>
  `;
}

function bindHelp() {
  bindShellActions();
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
