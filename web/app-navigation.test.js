import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { parseRoute } from "./app-core.js";
import { createReadingDraft } from "./reading-draft.js";

// Exercise the entry point's route handling without bootstrapping browser I/O.
const source = readFileSync(new URL("./app.js", import.meta.url), "utf8")
  .replace(/^import[\s\S]*?from ["'][^"']+["'];\n/gm, "")
  .replace(/\nbootstrap\(\);\s*$/, "\n");

function newReadingPage() {
  const app = { innerHTML: "" };
  const context = createContext({
    navigator: { onLine: true },
    parseRoute,
    createReadingDraft,
    document: { getElementById: () => app, body: { classList: { toggle() {} } } },
    window: { location: { pathname: "/new" }, scrollY: 0, scrollTo() {} },
    requestAnimationFrame(callback) { callback(); },
  });
  runInContext(source, context);
  runInContext(`
    renderNew = () => appState.draft.question;
    bindNew = () => {};
    syncHeaderNavigation = () => {};
    queueResponsiveStripSync = () => {};
    appState.draft.question = "Keep this question";
  `, context);
  return { app, context };
}

test("cache-progress and network rerenders retain the new-reading question", () => {
  const { app, context } = newReadingPage();
  runInContext("renderCurrentRoute(true)", context);
  assert.equal(app.innerHTML, "Keep this question");
  assert.equal(runInContext("appState.draft.question", context), "Keep this question");
});

test("fresh navigation to New Reading still clears the previous question", () => {
  const { app, context } = newReadingPage();
  runInContext("renderCurrentRoute()", context);
  assert.equal(app.innerHTML, "");
  assert.equal(runInContext("appState.draft.question", context), "");
});
