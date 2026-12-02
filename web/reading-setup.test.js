import { installDeployment } from '../scripts/vm-deployment.mjs';
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { activateDialog, captureDialogReturnFocus } from './dialog-lifecycle.js';
import * as core from "./app-core.js";
import { draftSnapshot, validateDraft, createDraftWriter } from "./unfinished-draft.js";
import { createReadingStorage } from "./reading-storage.js";
import { DECK_CACHE_NAME } from "./deck-cache.js";
import { saveInterpretation, createInterpretationEditor, textareaText } from './saved-interpretation.js';
import { MAX_INTERPRETATION_LENGTH, copyCardNames, recoverCardPrefix } from './draft-card-names.js';
import { renderCardGrid } from "./app-ui.js";
import { validateReadingSetup } from "./reading-validation.js";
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

const source = readFileSync(new URL("./app.js", import.meta.url), "utf8")
  .replace(/^import[\s\S]*?from ["'][^"']+["'];\n/gm, "")
  .replace(/\nbootstrap\(\);\s*$/, "\n");

test("unfinished draw resumes only via Home, preserves cards/edits, save cancels stale writes", async () => {
  const h = setup({ realPanel: true });
  h.run(`appState.decks[0].cards.forEach((c) => { c.filename = c.id + '.jpg'; c.imagePath = '/decks/deck/' + c.filename; }); navigate('/new');`);
  await h.ready();
  await h.get('start-draw').emit('click');
  h.get('interpretation').value = 'Unfinished edit';
  await h.get('interpretation').emit('input');
  h.run("scheduleDraft(); draftWriter.flush(); navigate('/');");
  const stored = h.stored.get('card_reader_unfinished');
  const cards = JSON.parse(stored).drawnCards;
  h.run("draftActive = false; startedReadingIdentity = null; appState.draft = { ...createReadingDraft(), drawnCards: [], revealed: {}, interpretationText: '', interpretationDirty: false }; unfinished = JSON.parse(" + JSON.stringify(stored) + "); renderCurrentRoute();");
  assert.equal(h.run('startedReadingIdentity'), null);
  await h.get('resume-draft').emit('click');
  assert.equal(h.run('window.location.pathname'), '/draw');
  assert.equal(h.get('interpretation').value, 'Unfinished edit');
  assert.deepEqual(JSON.parse(h.run('JSON.stringify(appState.draft.drawnCards)')), cards);
  h.run('scheduleDraft()');
  await h.get('save-reading').emit('click');
  h.run('draftWriter.flush()');
  assert.equal(h.stored.has('card_reader_unfinished'), false);
  assert.equal(JSON.parse(h.stored.get('card_reader_readings'))[0].interpretation, 'Unfinished edit');
});

test('unavailable deck resumes question in setup without replacement cards; malformed draft rejected', async () => {
  const h = setup({ realPanel: true });
  h.run(`unfinished = draftSnapshot({ ...appState.draft, question: 'Keep this question', deckId: 'missing' }, 'ordinary', 'setup'); navigate('/');`);
  await h.get('resume-draft').emit('click');
  assert.equal(h.get('question').value, 'Keep this question');
  assert.equal(h.run('appState.draft.drawnCards.length'), 0);
  assert.match(h.get('storage-feedback').textContent, /unavailable/);
  h.run("unfinished = { version: 99 }; navigate('/');");
  await h.get('resume-draft').emit('click');
  assert.equal(h.run('window.location.pathname'), '/');
  assert.match(h.get('storage-feedback').textContent, /invalid/);
});

test('pagehide flush, zoom reveal persistence and distinct failed draft clear warning', async () => {
  const storageFailure = {};
  const h = setup({ realPanel: true, storageFailure });
  await h.bindLifecycle();
  h.run(`appState.decks[0].cards.forEach((c) => { c.filename = c.id + '.jpg'; c.imagePath = '/decks/deck/' + c.filename; }); navigate('/new');`);
  await h.ready();
  await h.get('start-draw').emit('click');
  h.run("appState.viewer = { kind: 'draw', readingId: '', index: 0 }; renderCurrentRoute(true)");
  await h.get('card-viewer-flip').emit('click', { preventDefault() {}, stopPropagation() {} });
  h.listeners.get('pagehide')();
  assert.equal(JSON.parse(h.stored.get('card_reader_unfinished')).revealed[0], true);
  storageFailure.remove = true;
  h.run('closeSharedViewer(true)');
  await h.get('save-reading').emit('click');
  assert.match(h.get('storage-feedback').textContent, /Reading was saved, but/);
  h.run('draftWriter.flush()');
  assert.equal(JSON.parse(h.stored.get('card_reader_readings')).length, 1);
  storageFailure.remove = false;
  h.run("navigate('/')");
  await h.get('discard-draft').emit('click');
  assert.equal(h.stored.has('card_reader_unfinished'), false);
});

test('real bootstrap loads slot without automatic recovery; fresh Practice stays generated; explicit setup resume restores origin', async () => {
  const original = draftSnapshot({ ...createReadingDraft(), question: 'Recovered practice consultation', deckId: 'deck', drawnCards: [], revealed: {}, interpretationText: '', interpretationDirty: false }, 'practice', 'setup');
  const h = setup({ realPanel: true, storedDraft: JSON.stringify(original) });
  await h.bindLifecycle();
  assert.equal(h.get('question').value, '');
  h.run("navigate('/')");
  await h.get('resume-draft').emit('click');
  assert.equal(h.run('window.location.pathname'), '/practice');
  assert.equal(h.get('question').value, original.question);
  h.run("navigate('/'); navigate('/practice');");
  assert.notEqual(h.get('question').value, original.question);
  assert.match(h.get('question').value, /Visitor/);
  h.listeners.get('pagehide')();
  assert.equal(JSON.parse(h.stored.get('card_reader_unfinished')).origin, 'practice');
});

test("deck arrows move focus with clamped boundaries and do not select or start", async () => {
  const h = setup();
  await h.input("My question");
  const tiles = h.document.querySelectorAll(".deck-tile");
  const before = h.run("JSON.stringify(appState.draft)");
  tiles[0].focus();
  for (const [index, key, expected] of [[0, "ArrowLeft", 0], [0, "ArrowRight", 1], [1, "ArrowDown", 1], [1, "ArrowUp", 0]]) {
    let prevented = false;
    await tiles[index].emit("keydown", { key, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(h.document.activeElement, tiles[expected]);
    assert.equal(h.run("JSON.stringify(appState.draft)"), before);
  }
  await tiles[1].emit("click"); // Native button Enter/Space dispatch this click.
  assert.equal(h.run("appState.draft.deckId"), "other-deck");
  assert.equal(h.calls.draw, 0);
  assert.deepEqual(h.calls.routes, []);
});

test("history uses bounded Unicode excerpts, captured image fallback survives renders, help comes first", () => {
  const h = setup();
  h.run(`appState.decks[0].cardback = "/back.jpg";
    appState.readings = [{ id: "saved", deckId: "deck", question: "Question", createdAt: 1,
      cards: appState.decks[0].cards, interpretation: "😀".repeat(121) }];
    navigate("/history");`);
  assert.equal(h.document.querySelector(".journal-excerpt").textContent, "😀".repeat(120));
  assert.equal(h.run("appState.readings[0].interpretation"), "😀".repeat(121));
  const onError = h.listeners.get("document:error:true");
  let image = h.document.querySelector(".journal-thumb");
  assert.equal(image.getAttribute("alt"), "The Sun");
  assert.equal(image.getAttribute("loading"), "lazy");
  onError({ target: image });
  assert.equal(image.getAttribute("src"), "/back.jpg");
  assert.equal(image.getAttribute("alt"), "");
  onError({ target: image });
  assert.equal(h.document.querySelector(".journal-thumb").tag, "span");
  h.rerender();
  assert.equal(h.listeners.get("document:error:true"), onError);
  image = h.document.querySelector(".journal-thumb");
  onError({ target: image });
  assert.equal(image.getAttribute("src"), "/back.jpg");
  h.run(`appState.readings[0].cards = [{ name: "Missing" }];
    appState.readings[0].interpretation = ""; renderCurrentRoute(true);`);
  assert.equal(h.document.querySelector(".journal-excerpt"), undefined);
  image = h.document.querySelector(".journal-thumb");
  assert.equal(image.getAttribute("src"), "/back.jpg");
  assert.equal(image.getAttribute("alt"), "");
  onError({ target: image });
  assert.equal(h.document.querySelector(".journal-thumb").tag, "span");
  h.run(`delete appState.decks[0].cardback;
    appState.readings[0].cards = [{ name: "Missing", imagePath: "/missing.jpg" }];
    renderCurrentRoute(true);`);
  onError({ target: h.document.querySelector(".journal-thumb") });
  assert.equal(h.document.querySelector(".journal-thumb").tag, "span");
  h.run('navigate("/settings")');
  assert.ok(h.app.innerHTML.indexOf("Install & Offline Help") < h.app.innerHTML.indexOf("settings-controls-card"));
});

test('saved editor beforeinput listener identifies which identical newline was deleted', async () => {
  for (const [position, expected] of [[1, 'A\nB'], [2, 'A\r\nB']]) {
    const reading = { id: 'breaks', createdAt: '2020-01-01T00:00:00.000Z', question: 'Breaks', deckId: 'deck', cards: [{ id: 'one', name: 'Sun', imagePath: '/sun.jpg' }], interpretation: 'A\r\n\nB' };
    const h = setup({ realPanel: true, storedReadings: JSON.stringify([reading]) });
    await h.bindLifecycle();
    h.run('navigate("/reading/breaks")');
    await h.get('edit-interpretation').emit('click');
    const field = h.get('saved-interpretation');
    field.selectionStart = field.selectionEnd = position;
    await field.emit('beforeinput', { inputType: 'deleteContentForward' });
    field.value = 'A\nB';
    await field.emit('input');
    await h.get('save-interpretation').emit('click');
    assert.equal(h.run('appState.readings[0].interpretation'), expected);
  }
});

test('saved editor native normalization alone never writes, including after input and rerender', async () => {
  const reading = { id: 'mixed', createdAt: '2020-01-01T00:00:00.000Z', question: 'Mixed', deckId: 'deck', cards: [{ id: 'one', name: 'Sun', imagePath: '/sun.jpg' }], interpretation: '雪𝄞\rfirst\r\nsecond\nlast😀' };
  const h = setup({ realPanel: true, storedReadings: JSON.stringify([reading]) });
  await h.bindLifecycle();
  h.run('navigate("/reading/mixed")');
  const before = h.stored.get('card_reader_readings');
  const writes = h.storageWrites.length;
  await h.get('edit-interpretation').emit('click');
  h.get('saved-interpretation').value = reading.interpretation.replace(/\r\n?/g, '\n');
  await h.get('saved-interpretation').emit('input');
  h.run('renderCurrentRoute(true)');
  await h.get('save-interpretation').emit('click');
  assert.equal(h.storageWrites.length, writes);
  assert.equal(h.stored.get('card_reader_readings'), before);
  assert.equal(h.run('appState.readings[0].interpretation'), reading.interpretation);
  assert.equal(h.run('Object.hasOwn(appState.readings[0], "editTimestamps")'), false);
});

test('saved interpretation real app listeners retain failed input, cancel, guard navigation and preserve ordering', async () => {
  const readings = core.normalizeStoredReadings([
    { id: 'newer', createdAt: '2025-01-01T00:00:00.000Z', question: 'New', deckId: 'deck', cards: [{ id: 'one', name: 'Sun', imagePath: '/sun.jpg' }], interpretation: 'new' },
    { id: 'older', createdAt: '2020-01-01T00:00:00.000Z', question: 'Old', deckId: 'deck', cards: [{ id: 'one', name: 'Sun', imagePath: '/sun.jpg' }], interpretation: 'old' },
  ]);
  const failure = {};
  const h = setup({ realPanel: true, storedReadings: JSON.stringify(readings), storageFailure: failure });
  await h.bindLifecycle();
  const state = () => JSON.parse(h.run('JSON.stringify(appState.readings)'));
  h.run('navigate("/reading/older")');
  await h.get('edit-interpretation').emit('click');
  const field = h.get('saved-interpretation');
  assert.equal(h.document.activeElement, field);
  // Native textarea input exposes LF, even when pasted text contains CR.
  field.value = '\n雪<script>\n𝄞';
  await field.emit('input');
  failure.write = true;
  await h.get('save-interpretation').emit('click');
  assert.equal(h.get('saved-interpretation'), field);
  assert.equal(field.value, '\n雪<script>\n𝄞');
  assert.match(h.get('storage-feedback').textContent, /Changes could not be saved.*input is retained/);
  assert.deepEqual(state(), readings);
  assert.equal(h.stored.get('card_reader_readings'), JSON.stringify(readings));
  h.run('window.confirm = () => false; navigate("/history")');
  assert.equal(h.run('window.location.pathname'), '/reading/older');
  assert.equal(h.get('saved-interpretation'), field);
  failure.write = false;
  await h.get('save-interpretation').emit('click');
  const edited = state();
  assert.deepEqual(edited.map(r => r.id), ['newer', 'older']);
  assert.deepEqual(edited[0], readings[0]);
  assert.deepEqual({ ...edited[1], interpretation: 'old', editTimestamps: undefined }, { ...readings[1], editTimestamps: undefined });
  assert.equal(edited[1].interpretation, '\n雪<script>\n𝄞');
  assert.equal(edited[1].editTimestamps.length, 1);
  assert.equal(new Date(edited[1].editTimestamps[0]).toISOString(), edited[1].editTimestamps[0]);
  assert.deepEqual(JSON.parse(h.stored.get('card_reader_readings')), edited);
  await h.get('edit-interpretation').emit('click');
  h.get('saved-interpretation').value = 'discard';
  await h.get('saved-interpretation').emit('input');
  const cancelField = h.get('saved-interpretation');
  const writesBeforeCancel = h.storageWrites.length;
  const storedBeforeCancel = h.stored.get('card_reader_readings');
  h.run('window.confirm = () => false');
  await h.get('cancel-interpretation').emit('click');
  assert.equal(h.get('saved-interpretation'), cancelField);
  assert.equal(cancelField.value, 'discard');
  assert.deepEqual(state(), edited);
  assert.equal(h.storageWrites.length, writesBeforeCancel);
  assert.equal(h.stored.get('card_reader_readings'), storedBeforeCancel);
  h.run('window.confirm = () => true');
  await h.get('cancel-interpretation').emit('click');
  assert.equal(h.get('saved-interpretation'), undefined);
  assert.deepEqual(state(), edited);
  assert.equal(h.storageWrites.length, writesBeforeCancel);
  assert.equal(h.stored.get('card_reader_readings'), storedBeforeCancel);
  await h.get('edit-interpretation').emit('click');
  h.get('saved-interpretation').value = 'leave';
  await h.get('saved-interpretation').emit('input');
  h.run('window.confirm = () => true; navigate("/history"); navigate("/reading/older")');
  assert.equal(h.get('saved-interpretation'), undefined);
  assert.deepEqual(state(), edited);
});

test('Draw copy real bindings preserve notes through reveal, viewer, recovery and failed storage', async () => {
  const storageFailure = {};
  const h = setup({ realPanel: true, storageFailure });
  h.run(`appState.decks[0].cards.forEach(c => { c.filename = c.id + '.jpg'; c.imagePath = '/decks/deck/' + c.filename; }); navigate('/new');`);
  await h.ready();
  await h.get('start-draw').emit('click');
  assert.equal(h.get('copy-card-names').textContent, 'Copy card names to interpretation');
  assert.equal(h.get('copy-card-names').getAttribute('type'), 'button');
  await h.document.querySelectorAll('[data-reveal]')[0].emit('click');
  const initial = h.run('appState.draft.interpretationText');
  assert.equal(initial, h.run('buildInterpretationDraft(appState.draft.drawnCards, appState.draft.revealed)'));
  const body = '\r\n雪𝄞\rNotes\nCards (3):\n- 1. authored\r\n';
  h.run('appState.draft.interpretationText += ' + JSON.stringify(body));
  h.rerender();
  const field = h.get('interpretation');
  field.value = textareaText(initial + body) + '!';
  await field.emit('input');
  assert.equal(h.run('appState.draft.interpretationText'), initial + body + '!');
  await h.get('reveal-all').emit('click');
  assert.equal(h.run('appState.draft.interpretationText'), initial + body + '!');
  field.setSelectionRange(field.value.length, field.value.length);
  for (let i = 0; i < 3; i++) await h.get('copy-card-names').emit('click');
  const expected = h.run('buildInterpretationDraft(appState.draft.drawnCards, appState.draft.revealed)') + body + '!';
  assert.equal(h.run('appState.draft.interpretationText'), expected);
  assert.equal(h.get('interpretation'), field);
  assert.equal(h.document.activeElement, field);
  assert.equal(field.selectionStart, textareaText(expected).length);
  assert.equal(h.run('appState.draft.interpretationDirty'), true);
  storageFailure.write = true;
  h.run('draftWriter.flush()');
  assert.match(h.get('storage-feedback').textContent, /Unfinished reading could not be saved/);
  assert.equal(h.run('appState.draft.interpretationText'), expected);
  storageFailure.write = false;
  h.run('draftWriter.schedule(draftSnapshot(appState.draft, "ordinary", "draw")); draftWriter.flush(); navigate("/");');
  await h.get('resume-draft').emit('click');
  await h.get('copy-card-names').emit('click');
  assert.equal(h.run('appState.draft.interpretationText'), expected);
  h.run('appState.draft.revealed[1] = false; appState.viewer = { kind: "draw", index: 1, readingId: "" }; renderCurrentRoute(true);');
  await h.get('card-viewer-flip').emit('click', { stopPropagation() {} });
  h.run('closeSharedViewer(true)');
  await h.get('copy-card-names').emit('click');
  assert.equal(h.run('appState.draft.interpretationText'), expected);
  await h.get('save-reading').emit('click');
  assert.equal(h.get('copy-card-names'), undefined);
  assert.equal(h.run('Object.hasOwn(appState.readings[0], "cardNamesPrefix")'), false);
  assert.equal(h.run('appState.readings[0].interpretation'), expected);
});

test('Draw copy at the body boundary survives actual autosave and Resume for fallback and growing prefixes', async () => {
  for (const fallback of [true, false]) {
    const h = setup({ realPanel: true });
    h.run(`appState.decks[0].cards.forEach(c => { c.name = 'A much longer revealed card name 雪'; c.filename = c.id + '.jpg'; c.imagePath = '/decks/deck/' + c.filename; }); navigate('/new');`);
    await h.ready();
    await h.get('start-draw').emit('click');
    const initial = h.run('appState.draft.interpretationText');
    const body = '\r\n雪𝄞\rCards (3):\nkeep\r\n'.padEnd(fallback ? 100000 : 100000 - initial.length, 'x');
    h.run(`appState.draft.interpretationText = ${JSON.stringify(fallback ? body : initial + body)}; appState.draft.cardNamesPrefix = ${JSON.stringify(fallback ? null : initial)}; appState.draft.interpretationDirty = true; renderCurrentRoute(true);`);
    // Reveal cannot overwrite dirty notes; Copy must use the current longer list.
    await h.get('reveal-all').emit('click');
    const current = h.run('buildInterpretationDraft(appState.draft.drawnCards, appState.draft.revealed)');
    assert.ok(current.length > initial.length);
    await h.get('copy-card-names').emit('click');
    const expected = current + body;
    assert.ok(expected.length > 100000);
    assert.equal(h.run('appState.draft.interpretationText'), expected);
    h.run('draftWriter.flush(); navigate("/");');
    assert.ok(h.get('resume-draft'), 'oversized total still offers explicit recovery');
    await h.get('resume-draft').emit('click');
    assert.equal(h.run('appState.draft.interpretationText'), expected);
    assert.equal(h.get('interpretation').value, expected);
    await h.get('copy-card-names').emit('click');
    assert.equal(h.run('appState.draft.interpretationText'), expected);
    h.run('draftWriter.flush(); navigate("/");');
    await h.get('resume-draft').emit('click');
    assert.equal(h.run('appState.draft.interpretationText'), expected);
  }
});

test('100k notes survive Copy, manual header edit, autosave, fresh Resume, fallback Copy and reload exactly', async () => {
  let h = setup({ realPanel: true });
  h.run(`appState.decks[0].cards.forEach(c => { c.filename = c.id + '.jpg'; c.imagePath = '/decks/deck/' + c.filename; }); navigate('/new');`);
  await h.ready();
  await h.get('start-draw').emit('click');
  const body = '\r\n雪𝄞😀\rCards (3):\nkeep\r\n'.padEnd(100000, 'x');
  h.run(`appState.draft.interpretationText += ${JSON.stringify(body)}; appState.draft.interpretationDirty = true; renderCurrentRoute(true);`);
  await h.get('copy-card-names').emit('click');
  const copied = h.run('appState.draft.interpretationText');
  const field = h.get('interpretation');
  field.setSelectionRange(0, 0);
  await field.emit('beforeinput', { inputType: 'insertText' });
  field.value = 'Edited ' + textareaText(copied);
  await field.emit('input');
  const edited = 'Edited ' + copied;
  assert.equal(h.run('appState.draft.interpretationText'), edited);
  assert.equal(h.run('appState.draft.cardNamesPrefix'), null);
  h.run('draftWriter.flush()');
  const reload = async () => {
    h = setup({ realPanel: true, storedDraft: h.stored.get('card_reader_unfinished') });
    h.run(`appState.decks[0].cards.forEach(c => { c.filename = c.id + '.jpg'; c.imagePath = '/decks/deck/' + c.filename; });`);
    await h.bindLifecycle();
    h.run(`navigate('/');`);
    assert.ok(h.get('resume-draft'));
    await h.get('resume-draft').emit('click');
  };
  await reload();
  assert.equal(h.run('appState.draft.interpretationText'), edited);
  const prefix = h.run('buildInterpretationDraft(appState.draft.drawnCards, appState.draft.revealed)');
  await h.get('copy-card-names').emit('click');
  assert.match(h.get('copy-card-names-feedback').textContent, /all existing text was kept/);
  assert.equal(h.run('appState.draft.interpretationText'), prefix + edited);
  h.run('draftWriter.flush()');
  await reload();
  assert.equal(h.run('appState.draft.interpretationText'), prefix + edited);
  await h.get('copy-card-names').emit('click');
  assert.equal(h.run('appState.draft.interpretationText'), prefix + edited);
});

test('Draw total-cap refusal preserves exact state, textarea, provenance, caret and storage', async () => {
  for (const managed of [true, false]) {
    for (const delta of [-1, 0, 1]) {
      const h = setup({ realPanel: true });
      h.run(`navigate('/new');`);
      await h.ready();
      await h.get('start-draw').emit('click');
      const prefix = h.run('appState.draft.interpretationText');
      const body = '\r\n😀雪'.padEnd(MAX_INTERPRETATION_LENGTH - prefix.length + delta, 'x');
      h.run(`appState.draft.interpretationText = ${JSON.stringify((managed ? prefix : '') + body)}; appState.draft.cardNamesPrefix = ${JSON.stringify(managed ? prefix : null)}; renderCurrentRoute(true); draftWriter.flush();`);
      const before = h.run('JSON.stringify(appState.draft)');
      const field = h.get('interpretation');
      field.setSelectionRange(5, 7);
      const oldValue = field.value;
      const stored = h.stored.get('card_reader_unfinished');
      const writes = h.storageWrites.length;
      await h.get('copy-card-names').emit('click');
      if (delta > 0) {
        assert.match(h.get('copy-card-names-feedback').textContent, /exceed 1,048,576 UTF-16 code units.*Shorten.*retry/);
        assert.equal(h.run('JSON.stringify(appState.draft)'), before);
        assert.equal(field.value, oldValue);
        assert.equal(field.selectionStart, 5);
        assert.equal(field.selectionEnd, 7);
        h.run('draftWriter.flush()');
        assert.equal(h.storageWrites.length, writes);
        assert.equal(h.stored.get('card_reader_unfinished'), stored);
      } else {
        assert.equal(h.run('appState.draft.interpretationText'), prefix + body);
        assert.equal(h.run('appState.draft.interpretationText.length'), MAX_INTERPRETATION_LENGTH + delta);
      }
      assert.equal(h.get('interpretation'), field);
    }
  }
});

test('Draw copy changed-list fallback is explanatory and idempotent; chosen offline order retained', async () => {
  const h = setup({ realPanel: true });
  await h.ready();
  await h.mode('choose').emit('click');
  h.run('appState.draft.chosenCardIds = ["three", "one", "two"]; appState.network = "offline"; renderCurrentRoute(true);');
  await h.get('start-draw').emit('click');
  const prefix = h.run('appState.draft.interpretationText');
  h.get('interpretation').value = 'My changed list\nCards (3):\n- 1. Do not remove 😀';
  await h.get('interpretation').emit('input');
  const unknown = h.run('appState.draft.interpretationText');
  await h.get('copy-card-names').emit('click');
  assert.match(h.get('copy-card-names-feedback').textContent, /all existing text was kept/);
  assert.equal(h.run('appState.draft.interpretationText'), prefix + unknown);
  await h.get('copy-card-names').emit('click');
  assert.equal(h.run('appState.draft.interpretationText'), prefix + unknown);
  assert.match(prefix, /- 1\. Star\n- 2\. The Sun\n- 3\. The Moon\n$/);
});

// A small DOM adapter parses the actual setup markup and dispatches its real
// listeners. No setup rendering or binding functions are replaced.
function setup({ cache = async () => {}, reducedMotion = false, realPanel = false, storedReadings, storedDefaults, storedDraft, storageFailure = {} } = {}) {
  const calls = { cache: 0, draw: 0, routes: [] };
  Object.defineProperty(calls, "generate", { value: 0, writable: true });
  const storageWrites = [];
  const stored = new Map(storedReadings === undefined ? [] : [["card_reader_readings", storedReadings]]);
  if (storedDefaults !== undefined) stored.set("card_reader_defaults", storedDefaults);
  if (storedDraft !== undefined) stored.set("card_reader_unfinished", storedDraft);
  const browserStorage = {
    getItem(key) {
      if (storageFailure.read) throw new Error("Storage read blocked");
      return stored.get(key) ?? null;
    },
    removeItem(key) {
      if (storageFailure.remove) throw new Error("Storage removal blocked");
      stored.delete(key);
    },
    setItem(key, value) {
      if (storageFailure.write) throw Object.assign(new Error("Quota exceeded"), { name: "QuotaExceededError" });
      stored.set(key, value);
      storageWrites.push({ key, value });
    },
  };
  const listeners = new Map();
  // Parse nested setup markup, including real paragraphs and input attributes.
  // Subtree replacement detaches only that subtree; focus and values belong to nodes.
  const decode = (text) => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[entity]);
  let document;
  class Element {
    constructor(tag, attrs = {}) {
      this.tag = tag;
      this.attrs = attrs;
      this.children = [];
      this.listeners = new Map();
      this.value = attrs.value || "";
      this.disabled = "disabled" in attrs;
      this.style = { setProperty(name, value) { this[name] = value; } };
      const classes = new Set((attrs.class || "").split(/\s+/));
      this.classList = {
        contains: (name) => classes.has(name),
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
      };
    }
    set className(value) {
      this.attrs.class = value;
      for (const name of value.split(/\s+/)) this.classList.add(name);
    }
    replaceWith(node) {
      const parent = [app, ...app.descendants()].find((el) => el.children.includes(this));
      parent.children[parent.children.indexOf(this)] = node;
    }
    contains(node) { return node === this || this.descendants().includes(node); }
    getAttribute(name) { return this.attrs[name]; }
    setAttribute(name, value) { this.attrs[name] = value; }
    removeAttribute(name) { delete this.attrs[name]; }
    addEventListener(name, fn) {
      if (!this.listeners.has(name)) this.listeners.set(name, []);
      this.listeners.get(name).push(fn);
    }
    async emit(name, event = {}) {
      for (const fn of this.listeners.get(name) || []) await fn({ target: this, preventDefault() {}, ...event });
    }
    get ownerDocument() { return document; }
    get isConnected() { return app.contains(this); }
    get id() { return this.getAttribute('id'); }
    get tabIndex() { return Number(this.attrs.tabindex ?? (['button', 'input', 'textarea', 'select', 'a'].includes(this.tag) ? 0 : -1)); }
    getClientRects() { return this.isConnected ? [1] : []; }
    closest() { return null; }
    focus() {
      if (app.contains(this) && !this.disabled
        && (["button", "input", "textarea", "select", "a"].includes(this.tag) || "tabindex" in this.attrs)) {
        document.activeElement = this;
      }
    }
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
    blur() { if (document.activeElement === this) document.activeElement = null; }
    descendants() { return this.children.filter((child) => child instanceof Element).flatMap((child) => [child, ...child.descendants()]); }
    querySelectorAll(selector) {
      if (selector.includes(',')) return [...new Set(selector.split(',').flatMap(part => this.querySelectorAll(part.trim())))];
      return this.descendants().filter((el) => selector.startsWith(".") ? el.classList.contains(selector.slice(1)) : selector.startsWith("[") ? el.getAttribute(selector.slice(1, -1)) !== undefined : el.tag === selector);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0]; }
    get textContent() { return this.children.map((child) => typeof child === "string" ? child : child.textContent).join(""); }
    set textContent(text) { this.children = [text]; }
    get innerHTML() { return this.markup; }
    set innerHTML(html) {
      if (this.descendants().includes(document?.activeElement)) document.activeElement = null;
      this.markup = html;
      this.children = [];
      const stack = [this];
      for (const token of html.match(/<[^>]+>|[^<]+/g) || []) {
        if (token.startsWith("</")) { stack.pop(); continue; }
        if (token.startsWith("<")) {
          const [, tag, raw] = token.match(/^<(\w+)\b([^>]*)>/);
          const attrs = Object.fromEntries([...raw.matchAll(/([\w-]+)(?:="([^"]*)"|='([^']*)')?/g)].map((m) => [m[1], decode(m[2] ?? m[3] ?? "")]));
          const node = new Element(tag, attrs);
          stack.at(-1).children.push(node);
          if (!["input", "img", "br", "hr"].includes(tag)) stack.push(node);
        } else stack.at(-1).children.push(decode(token));
      }
      for (const el of this.descendants()) if (el.tag === "textarea") el.value = el.textContent;
    }
  }
  const app = new Element("main");
  document = {
    activeElement: null,
    addEventListener(type, listener, capture) { listeners.set(`document:${type}:${capture}`, listener); },
    removeEventListener(type, listener, capture) { listeners.delete(`document:${type}:${capture}`); },
    createElement: (tag) => new Element(tag),
    getElementById: (id) => id === "app" ? app : app.descendants().find((el) => el.getAttribute("id") === id),
    querySelectorAll: (selector) => app.querySelectorAll(selector),
    querySelector: (selector) => app.querySelector(selector),
    body: { classList: { toggle() {} } },
  };
  const context = createContext({
    activateDialog, captureDialogReturnFocus, saveInterpretation, createInterpretationEditor, textareaText,
    MAX_INTERPRETATION_LENGTH, copyCardNames, recoverCardPrefix,
    draftSnapshot, validateDraft, createDraftWriter, setTimeout, clearTimeout,
    createReadingStorage, DECK_CACHE_NAME,
    generatePracticeQuery: () => ({ description: `Visitor ${++calls.generate}.`, question: "Will my journey succeed?" }),
    ...core, validateReadingSetup, createReadingDraft, changeSelectionMode, changeDraftDeck, changeDraftCount, addChosenCard, removeChosenCard, moveChosenCard, document,
    renderChosenCards, renderChosenGallery, renderChosenSelection, renderCardGridRaw: renderCardGrid,
    crypto: { randomUUID: () => "saved-reading" },
    get localStorage() {
      if (storageFailure.getter) throw new Error("Storage getter blocked");
      return browserStorage;
    },
    history: {
      pushState(_, __, path) { context.window.location.pathname = path; calls.routes.push(path); },
      replaceState(_, __, path) { context.window.location.pathname = path; },
    },
    navigator: { onLine: true },
    window: {
      location: { pathname: "/new" }, scrollY: 0, scrollTo() {},
      confirm: () => true,
      matchMedia: () => ({ matches: reducedMotion }),
      addEventListener(type, listener) { listeners.set(type, listener); },
    },
    findCachedDeckIds: async () => new Set(),
    requestAnimationFrame(fn) { fn(); },
    renderDeckTile: (deck, { selected }) => `<button type="button" class="deck-tile${selected ? " selected" : ""}" data-deck-id="${deck.id}" aria-pressed="${selected}"></button>`,
    cache: async () => { calls.cache++; await cache(); },
    cacheDeckForOffline: cache,
    realDrawCards: null,
    recordDraw: () => { calls.draw++; },
  });
  installDeployment(context);
  runInContext(source, context);
  runInContext(`
    if (!${realPanel}) renderPagePanel = ({ body }) => body;
    syncHeaderNavigation = () => {};
    queueResponsiveStripSync = () => {};
    globalThis.realCacheDeckAssets = cacheDeckAssets;
    cacheDeckAssets = cache;
    realDrawCards = drawCards;
    drawCards = (deckId, count) => { recordDraw(); return realDrawCards(deckId, count); };
    appState.decks = [
      { id: "deck", cards: [
        { id: "one", name: "The Sun", imagePath: "/moon.jpg" },
        { id: "two", name: "The Moon", imagePath: "/sun.jpg" },
        { id: "three", name: "Star", imagePath: "/star.jpg" },
      ] },
      { id: "other-deck", cards: [{ id: "foreign", name: "Sun elsewhere", imagePath: "/foreign.jpg" }] },
    ];
  `, context);
  const run = (js) => runInContext(js, context);
  const rerender = () => run("renderCurrentRoute(true)");
  rerender();
  const get = (id) => document.getElementById(id);
  const mode = (value) => document.querySelectorAll(".mode-btn").find((el) => el.getAttribute("data-selection-mode") === value);
  const input = async (value) => { get("question").value = value; await get("question").emit("input"); };
  const ready = async () => { await input("My question"); await document.querySelectorAll(".deck-tile")[0].emit("click"); };
  const bindLifecycle = async () => {
    run("globalThis.originalLoadDecks = loadDecks; loadDecks = async () => {};");
    await run("bootstrap()");
    run("loadDecks = originalLoadDecks");
  };
  return { run, rerender, get, mode, input, ready, calls, app, document, listeners, bindLifecycle, storageWrites, stored };
}

for (const failure of ["getter", "read", "write"]) {
  test(`bootstrap survives storage ${failure} failure and reports it accessibly`, async () => {
    const h = setup({ realPanel: true, storageFailure: { [failure]: true } });
    await h.bindLifecycle();
    assert.ok(h.get("question"));
    assert.equal(h.get("storage-feedback").getAttribute("role"), "alert");
    assert.match(h.get("storage-feedback").textContent, /could not be (read|saved)/);
    assert.equal(h.run("appState.defaults.deckId"), "deck");
    assert.equal(h.run("appState.defaults.cardCount"), 3);
  });
}

for (const storedDefaults of ["null", "[]", "{", '"wrong"']) {
  test(`bootstrap safely rejects defaults ${storedDefaults}`, async () => {
    const h = setup({ realPanel: true, storedDefaults });
    await h.bindLifecycle();
    assert.equal(h.run("appState.defaults.cardCount"), 3);
    assert.match(h.get("storage-feedback").textContent, /Saved defaults could not be read/);
  });
}

for (const failure of ["getter", "write"]) {
  test(`failed reading save (${failure}) preserves draw and edit nodes, then retries`, async () => {
    const storageFailure = {};
    const h = setup({ realPanel: true, storageFailure });
    await h.ready();
    await h.get("start-draw").emit("click");
    const field = h.get("interpretation");
    field.value = "Keep my interpretation";
    await field.emit("input");
    field.focus();
    const before = h.run("JSON.stringify(appState.draft)");
    storageFailure[failure] = true;
    await h.get("save-reading").emit("click");
    assert.equal(h.calls.routes.at(-1), "/draw");
    assert.equal(h.run("appState.readings.length"), 0);
    assert.equal(h.run("JSON.stringify(appState.draft)"), before);
    assert.equal(h.get("interpretation"), field);
    assert.equal(h.document.activeElement, field);
    assert.equal(h.storageWrites.length, 0);
    assert.match(h.get("storage-feedback").textContent, /Reading could not be saved.*retry Save Reading/);
    storageFailure[failure] = false;
    await h.get("save-reading").emit("click");
    const saved = JSON.parse(h.storageWrites[0].value)[0];
    assert.equal(h.calls.routes.at(-1), `/reading/${saved.id}`);
    assert.equal(h.run("appState.readings.length"), 1);
    assert.equal(h.storageWrites.length, 1);
    assert.equal(h.get("storage-feedback").textContent, "");
  });
}

test("failed delete keeps History and persisted reading, then retries", async () => {
  const storageFailure = {};
  const h = setup({ realPanel: true, storageFailure });
  await h.ready();
  await h.get("start-draw").emit("click");
  await h.get("save-reading").emit("click");
  h.run('navigate("/history")');
  const button = h.document.querySelectorAll("[data-delete-reading-id]")[0];
  storageFailure.write = true;
  await button.emit("click", { stopPropagation() {} });
  assert.equal(h.run("appState.readings.length"), 1);
  assert.equal(h.storageWrites.length, 1);
  assert.equal(h.document.querySelectorAll("[data-delete-reading-id]")[0], button);
  assert.equal(h.calls.routes.at(-1), "/history");
  assert.match(h.get("storage-feedback").textContent, /could not be deleted.*retry Delete/);
  storageFailure.write = false;
  await button.emit("click", { stopPropagation() {} });
  assert.equal(h.run("appState.readings.length"), 0);
  assert.equal(h.storageWrites.at(-1).value, "[]");
  assert.equal(h.get("storage-feedback").textContent, "");
});

test("failed defaults write preserves committed defaults, draft and selected controls for retry", async () => {
  const storageFailure = { write: true };
  const h = setup({ realPanel: true, storageFailure });
  h.run('navigate("/settings")');
  const before = h.run("JSON.stringify({ defaults: appState.defaults, draft: appState.draft })");
  const deck = h.get("default-deck");
  const count = h.get("default-count");
  deck.value = "other-deck";
  count.value = "5";
  await h.get("save-defaults").emit("click");
  assert.equal(h.run("JSON.stringify({ defaults: appState.defaults, draft: appState.draft })"), before);
  assert.equal(h.get("default-deck"), deck);
  assert.equal(deck.value, "other-deck");
  assert.equal(count.value, "5");
  assert.equal(h.storageWrites.length, 0);
  assert.match(h.get("storage-feedback").textContent, /Defaults could not be saved.*retry Save Defaults/);
  storageFailure.write = false;
  await h.get("save-defaults").emit("click");
  assert.equal(h.run("appState.defaults.deckId"), "other-deck");
  assert.equal(h.run("JSON.stringify(appState.draft)"), JSON.parse(before).draft && JSON.stringify(JSON.parse(before).draft));
  h.run('navigate("/new")');
  assert.equal(h.run("appState.draft.cardCount"), 5);
  assert.equal(h.run("appState.draft.deckId"), "other-deck");
  assert.equal(h.get("storage-feedback").textContent, "");
  assert.equal(h.storageWrites.length, 1);
});

test("saved defaults isolate active reading, survive Resume, and apply only once", async () => {
  const h = setup({ realPanel: true });
  h.run('navigate("/new")');
  await h.ready();
  h.run("appState.decks[0].cards.forEach((c) => { c.filename = c.id + '.jpg'; c.imagePath = '/decks/deck/' + c.filename; });");
  await h.get('start-draw').emit('click');
  h.get('interpretation').value = 'Keep interpretation';
  await h.get('interpretation').emit('input');
  h.run('scheduleDraft(); draftWriter.flush();');
  const before = h.run('JSON.stringify({ draft: appState.draft, identity: startedReadingIdentity })');
  h.run('navigate("/settings")');
  h.get('default-deck').value = 'deck';
  h.get('default-count').value = '5';
  await h.get('save-defaults').emit('click');
  assert.equal(h.run('JSON.stringify({ draft: appState.draft, identity: startedReadingIdentity })'), before);
  h.run('navigate("/")');
  await h.get('resume-draft').emit('click');
  assert.equal(h.get('interpretation').value, 'Keep interpretation');
  assert.equal(h.run('pendingSetupDefaults.cardCount'), 5);
  h.run('navigate("/new")');
  assert.equal(h.run('appState.draft.cardCount'), 5);
  assert.equal(h.run('pendingSetupDefaults'), null);
  h.run('appState.draft.cardCount = 2; navigate("/"); navigate("/new")');
  assert.equal(h.run('appState.draft.cardCount'), 2);
});

test("History filter events preserve focused control and caret; opener is a native link", async () => {
  const h = setup({ realPanel: true });
  await h.ready();
  await h.get('start-draw').emit('click');
  await h.get('save-reading').emit('click');
  h.run('navigate("/history")');
  const search = h.get('history-search');
  const deck = h.get('history-deck');
  search.focus();
  for (const value of ['a', 'ab', 'abc', '']) {
    search.value = value;
    search.selectionStart = search.selectionEnd = value.length;
    await search.emit('input');
    assert.equal(h.get('history-search'), search);
    assert.equal(h.get('history-deck'), deck);
    assert.equal(h.document.activeElement, search);
    assert.equal(search.selectionStart, value.length);
    assert.equal(search.selectionEnd, value.length);
  }
  for (const state of ['offline', 'online']) {
    h.run(`appState.network = ${JSON.stringify(state)}; renderCurrentRoute(true)`);
    const badge = h.document.querySelector('.pill');
    assert.equal(badge.textContent, state === 'online' ? 'Online' : 'Offline');
    assert.equal(badge.classList.contains(state), true);
    assert.equal(h.get('history-search'), search);
    assert.equal(h.get('history-deck'), deck);
    assert.equal(h.document.activeElement, search);
    assert.equal(search.selectionStart, search.value.length);
  }
  const link = h.document.querySelectorAll('[data-reading-id]')[0];
  assert.equal(link.tag, 'a');
  assert.match(link.getAttribute('href'), /^\/reading\//);
  assert.equal(link.querySelectorAll('[data-delete-reading-id]').length, 0);
  for (const modifier of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
    await link.emit('click', { [modifier]: true, preventDefault() { assert.fail('native link action prevented'); } });
    assert.equal(h.run('window.location.pathname'), '/history');
  }
  await link.emit('click', { button: 0, detail: 0 }); // keyboard-generated click
  assert.match(h.run('window.location.pathname'), /^\/reading\//);
});

test("cache advisory write failure neither aborts bootstrap nor hides complete caches", async () => {
  const h = setup({ realPanel: true, storageFailure: { write: true } });
  h.run('findCachedDeckIds = async () => new Set(["deck"])');
  await h.bindLifecycle();
  assert.equal(h.run('appState.deckCacheStatus.deck'), "cached");
  h.run('window.caches = {}; appState.deckCacheStatus.deck = "not-cached"');
  await h.run('realCacheDeckAssets("deck")');
  assert.equal(h.run('appState.deckCacheStatus.deck'), "cached");
  assert.match(h.get("storage-feedback").textContent, /Complete cached decks are still available/);
});

test("newly completed and cleared caches stay authoritative when advisory writes fail", async () => {
  const h = setup({ realPanel: true, storageFailure: { write: true } });
  h.run(`window.caches = {};
    globalThis.cacheChecks = 0;
    findCachedDeckIds = async () => ++cacheChecks === 1 ? new Set() : new Set(["deck"]);
    cacheDeckForOffline = async () => {};
    navigate("/settings");`);
  await h.run('realCacheDeckAssets("deck")');
  assert.equal(h.run('appState.deckCacheStatus.deck'), "cached");
  assert.equal(h.run('appState.cachedDeckIds.has("deck")'), true);
  assert.match(h.get("storage-feedback").textContent, /cache metadata could not be saved/);
  h.run('globalThis.caches = { delete: async () => true }');
  await h.run("clearDeckCache()");
  assert.equal(h.run('appState.deckCacheStatus.deck'), "not-cached");
  assert.equal(h.run("appState.cachedDeckIds.size"), 0);
});

test("empty published deck catalog does not invent playable fallback decks", async () => {
  const h = setup({ realPanel: true });
  h.run('appState.decks = []; appState.draft.deckId = ""; renderCurrentRoute(false)');
  assert.equal(h.document.querySelectorAll(".deck-tile").length, 0);
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.app.innerHTML, /No published decks are available/);
  await h.input("A question without a published deck");
  assert.equal(h.get("start-draw").disabled, true);
  h.run('navigate("/browse")');
  assert.match(h.app.innerHTML, /No published decks are available/);
  assert.equal(h.document.querySelectorAll(".deck-tile").length, 0);
});

test("practice: Home entry prefills once, refresh/resume preserve edits, and fresh entry resets", async () => {
  const h = setup({ realPanel: true });
  h.run('navigate("/")');
  await h.get("tile-practice").emit("click");
  assert.equal(h.run('window.location.pathname'), "/practice");
  assert.equal(h.get("question").value, "Visitor 1.\n\nWill my journey succeed?");
  assert.equal(h.calls.generate, 1);
  assert.equal(h.document.activeElement, h.get("question"));
  assert.equal(h.get("home-step-deck").classList.contains("step-hidden"), false);
  await h.input("Edited visitor.\n\nEdited question?");
  const before = draft(h);
  h.rerender();
  h.run('window.location.pathname = "/practice"; renderCurrentRoute(false)');
  assert.deepEqual(draft(h), before);
  assert.equal(h.calls.generate, 1);
  await h.input("   ");
  assert.equal(h.get("start-draw").disabled, true);
  h.run('navigate("/"); navigate("/practice")');
  assert.equal(h.calls.generate, 2);
  assert.equal(h.get("question").value, "Visitor 2.\n\nWill my journey succeed?");
  assert.equal(draft(h).selectionMode, "random");
  h.run('navigate("/new")');
  assert.equal(h.get("question").value, "");
  assert.equal(h.calls.generate, 2);
});

for (const origin of ["new", "practice"]) {
  test(`${origin}: native newline, Edit setup, unchanged return and explicit fresh`, async () => {
    const h = setup({ realPanel: true });
    await h.bindLifecycle();
    h.run(`navigate('/${origin}')`);
    await h.input('Question\nSecond line');
    for (const shiftKey of [false, true]) {
      let prevented = false;
      await h.get('question').emit('keydown', { key: 'Enter', shiftKey, preventDefault() { prevented = true; } });
      assert.equal(prevented, false);
      assert.equal(h.calls.draw, 0);
    }
    await h.document.querySelectorAll('.deck-tile')[0].emit('click');
    await h.get('start-draw').emit('click');
    h.get('interpretation').value = 'Keep interpretation';
    await h.get('interpretation').emit('input');
    const before = draft(h);
    const generations = h.calls.generate;
    h.run(`window.location.pathname = '/${origin}'`);
    h.listeners.get('popstate')();
    assert.deepEqual(draft(h), before);
    await h.get('return-reading').emit('click');
    await h.get('edit-setup').emit('click');
    assert.deepEqual(draft(h), before);
    await h.get('return-reading').emit('click');
    assert.equal(h.run('window.location.pathname'), '/draw');
    assert.deepEqual(draft(h), before);
    assert.equal(h.calls.generate, generations);
    await h.get('edit-setup').emit('click');
    await h.input('Replacement question');
    assert.match(h.run('renderNew()'), /Starting again replaces the current cards and interpretation/);
    await h.get('return-reading').emit('click');
    assert.equal(h.run('window.location.pathname'), `/${origin}`);
    assert.deepEqual(draft(h).drawnCards, before.drawnCards);
    assert.equal(draft(h).interpretationText, 'Keep interpretation');
    const draws = h.calls.draw;
    await h.get('start-draw').emit('click');
    assert.equal(h.calls.draw, draws + 1);
    assert.equal(h.run('window.location.pathname'), '/draw');
    assert.notEqual(draft(h).interpretationText, 'Keep interpretation');
    await h.get('fresh-reading').emit('click');
    assert.equal(draft(h).drawnCards.length, 0);
    assert.equal(draft(h).interpretationText, '');
    assert.equal(h.calls.generate, generations + (origin === 'practice' ? 1 : 0));
  });
}

for (const practiceMode of ["random", "choose"]) {
  test(`practice ${practiceMode}: start, resume, save and share ordinary combined text`, async () => {
    const h = setup({ realPanel: true });
    h.run('navigate("/practice")');
    const text = h.get("question").value;
    await h.document.querySelectorAll(".deck-tile")[0].emit("click");
    if (practiceMode === "choose") {
      await h.mode("choose").emit("click");
      h.run('appState.draft.chosenCardIds = ["three", "one", "two"]');
      h.rerender();
    }
    await h.get("start-draw").emit("click");
    assert.equal(h.run('window.location.pathname'), "/draw");
    assert.equal(h.calls.generate, 1);
    const active = draft(h);
    const back = h.document.querySelectorAll("[data-back]")[0];
    await back.emit("click");
    assert.equal(h.run('window.location.pathname'), "/practice");
    assert.deepEqual(draft(h), active);
    assert.equal(h.calls.generate, 1);
    h.run('navigate("/draw")');
    h.get("interpretation").value = "My practice interpretation";
    await h.get("interpretation").emit("input");
    await h.get("save-reading").emit("click");
    const reading = JSON.parse(h.run('JSON.stringify(appState.readings[0])'));
    assert.equal(reading.question, text);
    assert.equal(reading.interpretation, "My practice interpretation");
    assert.equal(Object.hasOwn(reading, "practice"), false);
    assert.equal(Object.hasOwn(reading, "description"), false);
    assert.ok(core.buildReadingPayload(reading).textContent.includes(text));
    if (practiceMode === "choose") assert.deepEqual(reading.cards.map(card => card.id), ["three", "one", "two"]);
  });
}

for (const mode of ["random", "choose"]) {
  test(`${mode}: readiness and even matching cards do not authorize Draw before Start`, async () => {
    const h = setup();
    await h.ready();
    if (mode === "choose") {
      await h.mode(mode).emit("click");
      h.run('appState.draft.chosenCardIds = ["one", "two", "three"]');
    }
    h.run('appState.draft.drawnCards = realDrawCards("deck", 3)');
    if (mode === "choose") h.run('appState.draft.drawnCards = appState.decks[0].cards');
    assert.equal(h.run('guardRoute({ name: "draw" })'), "/new");
    h.run('navigate("/draw")');
    assert.equal(h.run('window.location.pathname'), "/new");
    assert.equal(h.get("save-reading"), undefined);
    assert.deepEqual(draft(h).drawnCards, []);
  });

  for (const complete of [false, true]) {
    test(`${mode}: fresh New abandons runtime before ${complete ? "valid" : "incomplete"} replacement and history return`, async () => {
      const h = setup();
      await h.ready();
      if (mode === "choose") {
        await h.mode(mode).emit("click");
        h.run('appState.draft.chosenCardIds = ["one", "two", "three"]');
      }
      await h.get("start-draw").emit("click");
      assert.equal(h.run('window.location.pathname'), "/draw");
      h.run('appState.draft.revealed = { 0: true }; appState.draft.interpretationText = "Abandoned edit"; appState.draft.interpretationDirty = true');
      const active = draft(h);
      h.rerender();
      assert.deepEqual(draft(h), active);
      h.run('navigate("/"); navigate("/draw")');
      assert.equal(h.run('window.location.pathname'), "/draw", "nonfresh return retains eligibility");
      assert.deepEqual(draft(h), active);
      h.run('navigate("/"); navigate("/new")');
      assert.deepEqual(draft(h), { ...createReadingDraft(), deckId: "deck", cardCount: 3,
        drawnCards: [], revealed: {}, interpretationText: "", interpretationDirty: false });
      assert.equal(h.run("startedReadingIdentity"), null);
      if (complete) {
        await h.ready();
        await h.mode("choose").emit("click");
        h.run('appState.draft.chosenCardIds = ["three", "two", "one"]');
        h.rerender();
        assert.equal(h.get("start-draw").disabled, false);
      }
      h.run('window.location.pathname = "/draw"; renderCurrentRoute(false)');
      assert.equal(h.run('window.location.pathname'), "/new");
      assert.equal(h.get("save-reading"), undefined);
      assert.equal(h.get("interpretation"), undefined);
      assert.equal(h.document.querySelector(".draw-cards"), undefined);
      assert.deepEqual(draft(h).drawnCards, []);
    });
  }

  test(`${mode}: started Draw rejects changed setup or ordered runtime identities`, async () => {
    const h = setup();
    await h.ready();
    if (mode === "choose") {
      await h.mode(mode).emit("click");
      h.run('appState.draft.chosenCardIds = ["one", "two", "three"]');
    }
    await h.get("start-draw").emit("click");
    const original = draft(h);
    for (const mutation of ['question = "Replacement"', 'deckId = "other-deck"',
      'cardCount = 1', `selectionMode = "${mode === "choose" ? "random" : "choose"}"`,
      'drawnCards = []', 'drawnCards = [...appState.draft.drawnCards].reverse()',
      'drawnCards = appState.draft.drawnCards.map((card, i) => i ? card : { ...card, id: "foreign" })']) {
      h.run(`appState.draft = ${JSON.stringify(original)}; appState.draft.${mutation}`);
      assert.equal(h.run('guardRoute({ name: "draw" })'), "/new", mutation);
    }
  });
}

test("deliberate Home entry focuses the empty question and later setup handlers retain focus", async () => {
  const h = setup();
  h.run('appState.draft.question = "Old question"; navigate("/")');
  assert.notEqual(h.document.activeElement, h.get("question"));
  await h.get("tile-new").emit("click");
  const question = h.get("question");
  assert.equal(question.value, "");
  assertCurrentFocus(h, question);
  await h.input("New question");
  assertCurrentFocus(h, question);
  await h.document.querySelectorAll(".deck-tile")[0].emit("click");
  const count = h.document.querySelectorAll(".count-btn")[1];
  count.focus();
  await count.emit("click");
  assertCurrentFocus(h, count);
  const mode = h.mode("choose");
  mode.focus();
  await mode.emit("click");
  assertCurrentFocus(h, mode);
  const search = h.get("chosen-search");
  search.focus();
  search.value = "Sun";
  await search.emit("input");
  assertCurrentFocus(h, search);
  h.rerender();
  assertCurrentFocus(h, search);
  h.run('navigate("/")');
  const detachedQuestion = question;
  detachedQuestion.focus();
  assert.notEqual(h.document.activeElement, detachedQuestion);
  await h.get("tile-new").emit("click");
  assert.equal(h.get("question").value, "");
  assertCurrentFocus(h, h.get("question"));
});

for (const focus of ["question", "search", "gallery"]) {
  test(`real cache progress and completion preserve ${focus} focus`, async () => {
    let finish;
    let started;
    const pending = new Promise((resolve) => { finish = resolve; });
    const caching = new Promise((resolve) => { started = resolve; });
    const h = setup({ cache: () => { started(); return pending; } });
    await h.bindLifecycle();
    await h.ready();
    await h.mode("choose").emit("click");
    const control = focus === "question" ? h.get("question") : focus === "search" ? h.get("chosen-search") : chosenButton(h, "one");
    control.focus();
    const before = draft(h);
    h.run('window.caches = {};');
    const completion = h.run('realCacheDeckAssets("deck")');
    await caching;
    try {
      assert.equal(h.run('appState.deckCacheStatus.deck'), "caching");
      assertCurrentFocus(h, control);
      for (const event of ["offline", "online"]) {
        await h.listeners.get(event)();
        assertCurrentFocus(h, control);
      }
    } finally {
      h.run('findCachedDeckIds = async () => new Set(["deck"])');
      finish();
      await completion;
    }
    assert.equal(h.run('appState.deckCacheStatus.deck'), "cached");
    assertCurrentFocus(h, control);
    assert.deepEqual(draft(h), before);
  });
}

test("shared viewer groups primary context separately from smaller hints in every context", async () => {
  const h = setup();
  const label = '<img src=x> "&雪';
  h.run(`
    appState.decks[0].label = ${JSON.stringify(label)};
    appState.draft.drawnCards = appState.decks[0].cards;
    appState.draft.revealed = { 0: true };
    appState.browse.deckId = "deck";
    appState.readings = [{ id: "saved", deckId: "deck", deckLabel: ${JSON.stringify(label)}, cards: appState.decks[0].cards }];
    renderCurrentRoute = () => {
      document.getElementById("app").innerHTML = renderSharedViewerOverlay();
      bindSharedViewerOverlay();
    };
  `);
  for (const kind of ["draw", "browse", "reading"]) {
    h.run(`openSharedViewer(${JSON.stringify(kind)}, 0, "saved"); renderCurrentRoute()`);
    assert.equal(h.document.querySelector(".zoom-card-name").textContent, "The Sun");
    assert.equal(h.document.querySelector(".card-zoom-context").textContent, kind === "draw" ? "1 of 3" : `${label} · 1 of 3`);
    const hints = h.document.querySelector(".card-zoom-hints");
    assert.equal(hints.tag, "div");
    assert.deepEqual(hints.querySelectorAll("span").map(el => el.textContent), [
      "Swipe left/right or use arrow keys", "Swipe up/down or press Escape to close",
    ]);
    assert.equal(h.document.querySelectorAll("img").length, 1, "stored context must not inject an image");
    h.run('handleGlobalKeydown({ key: "ArrowRight", preventDefault() {} })');
    assert.equal(h.run("appState.viewer.index"), 1);
    assert.equal(h.document.querySelector(".card-zoom-context").textContent, kind === "draw" ? "2 of 3" : `${label} · 2 of 3`);
    const figure = h.get("card-viewer-figure");
    await figure.emit("touchstart", { changedTouches: [{ clientX: 10, clientY: 10 }] });
    await figure.emit("touchend", { changedTouches: [{ clientX: 100, clientY: 10 }] });
    assert.equal(h.run("appState.viewer.index"), 0);
    assert.equal(h.document.querySelector(".card-zoom-context").textContent, kind === "draw" ? "1 of 3" : `${label} · 1 of 3`);
    await h.get("card-viewer-backdrop").emit("click");
    assert.equal(h.run("appState.viewer.kind"), null);
  }
  h.run('openSharedViewer("draw", 1); renderCurrentRoute()');
  assert.equal(h.document.querySelector("strong").textContent, "Face down - click to turn over");
  await h.get("card-viewer-flip").emit("click", { stopPropagation() {} });
  assert.equal(h.document.querySelector(".zoom-card-name").textContent, "The Moon");
  h.run('handleGlobalKeydown({ key: "Escape", preventDefault() {} })');
  assert.equal(h.run("appState.viewer.kind"), null);

  h.app.innerHTML = h.run(`renderCardViewerOverlay({ card: { name: 'x' }, isRevealed: false, faceDownLabel: ${JSON.stringify(label)}, countLabel: ${JSON.stringify(label)} })`);
  assert.equal(h.document.querySelector("strong").textContent, label);
  assert.equal(h.document.querySelector(".card-zoom-context").textContent, label);
  assert.equal(h.document.querySelectorAll("img").length, 0);
});

test("identity gestures and keys preserve the viewer without cancelling native scrolling", async () => {
  const h = setup();
  h.run(`
    appState.browse.deckId = "deck";
    openSharedViewer("browse", 0);
    document.getElementById("app").innerHTML = renderSharedViewerOverlay();
    bindSharedViewerOverlay();
  `);
  const identity = h.get("card-viewer-identity");
  const figure = h.get("card-viewer-figure");
  assert.equal(identity.getAttribute("role"), "region");
  assert.equal(identity.getAttribute("tabindex"), "0");
  assert.equal(identity.getAttribute("aria-label"), "Card name, context and count");
  assert.equal(identity.contains(h.document.querySelector(".card-zoom-context")), true);
  assert.equal(identity.contains(h.document.querySelector(".card-zoom-hints")), false);
  h.document.activeElement = identity;
  for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageDown", "End"]) {
    h.run(`handleGlobalKeydown({ key: ${JSON.stringify(key)}, target: document.activeElement,
      preventDefault() { throw Error("native identity key cancelled"); } })`);
    assert.equal(h.run("appState.viewer.index"), 0);
  }
  const preventDefault = () => { throw Error("native identity gesture cancelled"); };
  // Explicit targets model bubbling here; trusted native scrolling is checked in Chrome.
  for (const target of [identity, h.document.querySelector(".card-zoom-context")]) {
    await figure.emit("touchstart", { target, preventDefault, changedTouches: [{ clientX: 100, clientY: 100 }] });
    await figure.emit("touchend", { preventDefault, changedTouches: [{ clientX: 10, clientY: 200 }] });
    await figure.emit("pointerdown", { target, preventDefault, clientX: 100, clientY: 100 });
    await figure.emit("pointerup", { preventDefault, clientX: 10, clientY: 200 });
    assert.equal(h.run("appState.viewer.kind"), "browse");
    assert.equal(h.run("appState.viewer.index"), 0);
  }
  for (const [start, cancel, end] of [["touchstart", "touchcancel", "touchend"], ["pointerdown", "pointercancel", "pointerup"]]) {
    const point = { clientX: 100, clientY: 100 };
    await figure.emit(start, { ...point, changedTouches: [point] });
    await figure.emit(cancel);
    await figure.emit(end, { clientX: 0, clientY: 200, changedTouches: [{ clientX: 0, clientY: 200 }] });
    assert.equal(h.run("appState.viewer.kind"), "browse");
    assert.equal(h.run("appState.viewer.index"), 0);
  }
  h.run('handleGlobalKeydown({ key: "Escape", target: document.activeElement, preventDefault() {} })');
  assert.equal(h.run("appState.viewer.kind"), null);
});

test("viewer hint typography is scoped and does not shrink primary context", () => {
  const css = readFileSync(new URL("./design/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.card-zoom-context\s*\{[^}]*font-size: 1rem;/);
  assert.match(css, /\.card-zoom-hints\s*\{[^}]*display: grid;[^}]*margin-top: 0\.4rem;[^}]*font-size: 0\.75rem;/);
  assert.match(css, /\.zoom-card-name\s*\{[^}]*font-size: clamp\(1rem, 2\.5vw, 1\.35rem\);/);
});

function visible(h, id) {
  return !h.get(`home-step-${id}`).classList.contains("step-hidden");
}

function selection(h) {
  return h.run("JSON.stringify([appState.draft.question, appState.draft.deckId, appState.draft.cardCount])");
}

test("question-first disclosure updates on typing, whitespace and restoration without selection loss", async () => {
  const h = setup();
  assert.equal(h.run("appState.draft.selectionMode"), "random");
  for (const id of ["deck", "count", "mode", "chosen", "draw"]) assert.equal(visible(h, id), false);
  await h.input("A question");
  assert.equal(visible(h, "deck"), true);
  assert.equal(visible(h, "mode"), false);
  await h.document.querySelectorAll(".deck-tile")[0].emit("click");
  assert.equal(visible(h, "count"), true);
  assert.equal(visible(h, "mode"), true);
  assert.equal(visible(h, "draw"), true);
  await h.mode("choose").emit("click");
  assert.equal(visible(h, "chosen"), true);
  await h.input(" \n ");
  for (const id of ["deck", "count", "mode", "chosen", "draw"]) assert.equal(visible(h, id), false);
  await h.input("Restored");
  assert.equal(h.run("appState.draft.deckId"), "deck");
  assert.equal(h.run("appState.draft.selectionMode"), "choose");
  assert.equal(visible(h, "chosen"), true);
  assert.equal(h.get("start-draw").disabled, true);
});

test("mode buttons update immediately, preserve setup/runtime fields, and only switches clear choices", async () => {
  const h = setup();
  await h.ready();
  await h.document.querySelectorAll(".count-btn")[4].emit("click");
  h.run('appState.draft.drawnCards = ["existing"]; appState.draft.chosenCardIds = ["one"]; appState.draft.gallerySearch = "Keep search"');
  const before = selection(h);
  await h.mode("random").emit("click");
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 1);
  await h.mode("choose").emit("click");
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 0);
  assert.equal(selection(h), before);
  assert.equal(h.run("appState.draft.drawnCards[0]"), "existing");
  assert.equal(h.run("appState.draft.gallerySearch"), "Keep search");
  assert.equal(h.mode("choose").getAttribute("aria-pressed"), "true");
  assert.equal(h.mode("random").getAttribute("aria-pressed"), "false");
  assert.equal(h.mode("choose").classList.contains("selected"), true);
  assert.equal(h.mode("choose").getAttribute("type"), "button");
  assert.equal(h.get("start-draw").disabled, true);
  assert.equal(h.get("start-draw").textContent, "Start reading");
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "setup-validation chosen-availability");
  assert.match(h.get("chosen-availability").textContent, /Choose 5 cards in reading order/);
  h.run('appState.draft.chosenCardIds = ["two"]');
  await h.mode("choose").emit("click");
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 1);
  h.rerender();
  assert.equal(selection(h), before);
  assert.equal(h.mode("choose").getAttribute("aria-pressed"), "true");
  assert.equal(h.get("start-draw").disabled, true);
  assert.equal(visible(h, "chosen"), true);
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "setup-validation chosen-availability");
  assert.match(h.get("chosen-availability").textContent, /Choose 5 cards in reading order/);
  await h.mode("random").emit("click");
  assert.equal(selection(h), before);
  assert.equal(h.run("appState.draft.chosenCardIds.length"), 0);
  assert.equal(h.run("appState.draft.gallerySearch"), "Keep search");
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.get("setup-validation").textContent, /too few distinct cards/);
  await h.document.querySelectorAll(".count-btn")[2].emit("click");
  assert.equal(h.get("start-draw").disabled, false);
  assert.equal(h.get("start-draw").textContent, "Draw cards");
  assert.equal(h.get("start-draw").getAttribute("aria-describedby"), "setup-validation");
  assert.equal(h.mode("random").getAttribute("aria-pressed"), "true");
  assert.equal(visible(h, "chosen"), false);
  h.rerender();
  assert.equal(h.mode("random").getAttribute("aria-pressed"), "true");
  assert.equal(h.get("start-draw").disabled, false);

  await h.mode("choose").emit("click");
  await h.document.querySelectorAll(".count-btn")[2].emit("click");
  assert.equal(visible(h, "chosen"), true);
  assert.match(h.get("chosen-availability").textContent, /Choose 3 cards in reading order/);
  assert.equal(h.get("start-draw").disabled, true);
});

test("every mode activation is mode-only and retains the native button nodes", async () => {
  const h = setup();
  await h.ready();
  const random = h.mode("random");
  const choose = h.mode("choose");
  const start = h.get("start-draw");
  const before = structuredClone(h.calls);
  for (const mode of ["random", "choose", "choose", "random", "random"]) {
    const button = mode === "random" ? random : choose;
    button.focus();
    await button.emit("click");
    assert.deepEqual(h.calls, before, `${mode} must not cache, draw or route`);
    assert.equal(h.mode("random"), random);
    assert.equal(h.mode("choose"), choose);
    assert.equal(h.get("start-draw"), start);
    assert.equal(h.document.activeElement, button);
    assert.equal(random.getAttribute("aria-pressed"), String(mode === "random"));
    assert.equal(choose.getAttribute("aria-pressed"), String(mode === "choose"));
  }
});

test("enabled Choose mode activations retain choices and nodes without starting a reading", async () => {
  const h = setup();
  await h.ready();
  await h.mode("choose").emit("click");
  const ids = ["three", "one", "two"];
  for (const id of ids) {
    const card = h.document.querySelectorAll("[data-choose-card-id]")
      .find((el) => el.getAttribute("data-choose-card-id") === id);
    await card.emit("click");
  }
  const random = h.mode("random");
  const choose = h.mode("choose");
  const start = h.get("start-draw");
  assert.equal(start.textContent, "Start reading");
  assert.equal(start.disabled, false);
  assert.deepEqual(draft(h).chosenCardIds, ids);
  const before = structuredClone(h.calls);
  const setupBefore = selection(h);
  for (const mode of ["choose", "random"]) {
    const button = mode === "choose" ? choose : random;
    button.focus();
    await button.emit("click");
    assert.deepEqual(h.calls, before, `${mode} must not cache, draw or route`);
    assert.equal(h.mode("random"), random);
    assert.equal(h.mode("choose"), choose);
    assert.equal(h.get("start-draw"), start);
    assert.equal(h.document.activeElement, button);
    assert.equal(random.getAttribute("aria-pressed"), String(mode === "random"));
    assert.equal(choose.getAttribute("aria-pressed"), String(mode === "choose"));
    assert.deepEqual(draft(h).chosenCardIds, mode === "choose" ? ids : []);
    assert.equal(selection(h), setupBefore);
    assert.equal(start.disabled, false);
    assert.equal(start.textContent, mode === "choose" ? "Start reading" : "Draw cards");
  }
});

function populateDraft(h) {
  h.run(`
    Object.assign(appState.draft, {
      question: "Keep this question", deckId: "deck", cardCount: 3,
      selectionMode: "choose", chosenCardIds: ["three", "one", "two"],
      gallerySearch: "Keep search", drawnCards: ["existing"],
      revealed: { existing: true }, interpretationText: "Keep interpretation",
      interpretationDirty: true,
    });
  `);
  h.rerender();
}

function draft(h) {
  return JSON.parse(h.run("JSON.stringify(appState.draft)"));
}

test("mode transitions preserve every unrelated field and same-mode clicks retain the draft", async () => {
  const h = setup();
  populateDraft(h);
  const before = draft(h);
  for (const mode of ["choose", "random", "choose"]) {
    h.run("globalThis.previousDraft = appState.draft");
    const sameMode = draft(h).selectionMode === mode;
    const expected = sameMode ? draft(h) : { ...before, selectionMode: mode, chosenCardIds: [] };
    await h.mode(mode).emit("click");
    assert.equal(h.run("appState.draft === previousDraft"), sameMode);
    assert.deepEqual(draft(h), expected);
  }
});

test("deck changes clear only choices/search and same-deck clicks retain the draft", async () => {
  const h = setup();
  populateDraft(h);
  const before = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await h.document.querySelectorAll(".deck-tile")[0].emit("click");
  assert.equal(h.run("appState.draft === previousDraft"), true);
  assert.deepEqual(draft(h), before);

  await h.document.querySelectorAll(".deck-tile")[1].emit("click");
  assert.equal(h.run("appState.draft === previousDraft"), false);
  assert.deepEqual(draft(h), {
    ...before, deckId: "other-deck", chosenCardIds: [], gallerySearch: "",
  });
  assert.equal(h.document.querySelectorAll(".deck-tile")[1].getAttribute("aria-pressed"), "true");
  assert.equal(h.document.querySelectorAll(".deck-tile")[0].getAttribute("aria-pressed"), "false");
});

test("count increases and decreases retain ordered choices/search and unrelated fields", async () => {
  const h = setup();
  populateDraft(h);
  const before = draft(h);
  for (const count of [3, 5, 2, 2]) {
    h.run("globalThis.previousDraft = appState.draft");
    const sameCount = draft(h).cardCount === count;
    await h.document.querySelectorAll(".count-btn")[count - 1].emit("click");
    assert.equal(h.run("appState.draft === previousDraft"), sameCount);
    assert.deepEqual(draft(h), { ...before, cardCount: count });
    assert.equal(h.document.querySelectorAll(".count-btn")[count - 1].getAttribute("aria-pressed"), "true");
    assert.equal(h.get("start-draw").disabled, count !== 3);
  }
  h.rerender();
  assert.deepEqual(draft(h), { ...before, cardCount: 2 });
});

test("Choose mode blocks both start button dispatch and Enter without caching or drawing", async () => {
  const h = setup();
  await h.ready();
  await h.mode("choose").emit("click");
  await h.get("start-draw").emit("click"); // even a synthetic event bypassing disabled
  await h.get("question").emit("keydown", { key: "Enter" });
  assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
});

test("Random to Choose while caching cannot draw after a preserving rerender", async () => {
  let finish;
  const h = setup({ cache: () => new Promise((resolve) => { finish = resolve; }) });
  await h.ready();
  const pending = h.get("start-draw").emit("click");
  assert.equal(h.calls.cache, 1);
  h.rerender();
  await h.mode("choose").emit("click");
  finish();
  await pending;
  assert.equal(h.calls.draw, 0);
  assert.deepEqual(h.calls.routes, []);
});

for (const entry of ["button", "native primary activation"]) {
  test(`Random draw still succeeds via ${entry}`, async () => {
    const h = setup();
    await h.ready();
    if (entry === "button") await h.get("start-draw").emit("click");
    else {
      await h.get("start-draw").emit("click"); // Native Enter/Space on the primary button emits click.
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(h.calls.cache, 1);
    assert.equal(h.calls.draw, 1);
    assert.deepEqual(h.calls.routes, [core.APP_ROUTES.DRAW]);
  });
}

test("consecutive gallery inputs preserve controls, focus, exact value and full selection", async () => {
  const h = setup();
  populateDraft(h);
  const search = h.get("chosen-search");
  const summary = h.get("chosen-selection");
  const help = h.get("chosen-gallery-help");
  const count = h.get("chosen-gallery-count");
  const gallery = h.get("chosen-gallery");
  const selectedIds = () => summary.querySelectorAll("li").map((node) => node.getAttribute("data-card-id"));
  const before = draft(h);
  search.focus();
  for (const [query, expected] of [["sUn", ["one"]], ["SUN ", []], ["mOoN", ["two"]], ["one", []], ["sun.jpg", []], ["Sun elsewhere", []], ["", ["one", "two", "three"]]]) {
    search.value = query;
    await search.emit("input");
    assert.equal(h.get("chosen-search"), search);
    assert.equal(h.document.activeElement, search);
    assert.equal(search.value, query);
    assert.equal(h.get("chosen-selection"), summary);
    assert.equal(h.get("chosen-gallery-help"), help);
    assert.equal(h.get("chosen-gallery-count"), count);
    assert.equal(h.get("chosen-gallery"), gallery);
    assert.deepEqual(gallery.querySelectorAll("button").map((node) => node.getAttribute("data-choose-card-id")), expected);
    assert.equal(count.textContent, `Showing ${expected.length} of 3 cards.`);
    if (!expected.length) assert.match(gallery.textContent, /No cards match your search/);
    assert.deepEqual(selectedIds(), ["three", "one", "two"]);
    assert.deepEqual(draft(h), { ...before, gallerySearch: query });
  }
  await h.input("Edited question");
  assert.equal(h.get("chosen-search"), search);
  assert.equal(h.get("chosen-selection"), summary);
  assert.equal(count.textContent, "Showing 3 of 3 cards.");
  for (const button of [h.mode("choose"), h.document.querySelectorAll(".deck-tile")[0], h.document.querySelectorAll(".count-btn")[2]]) {
    await button.emit("click");
    assert.equal(h.get("chosen-search"), search);
    assert.equal(h.get("chosen-selection"), summary);
  }
  for (const button of gallery.querySelectorAll("button")) await button.emit("click");
  assert.deepEqual(draft(h).chosenCardIds, before.chosenCardIds);
  assert.equal(h.get("start-draw").disabled, false); // exact valid selection can start
  assert.match(h.get("chosen-availability").textContent, /already selected.*Remove/);
  await h.get("start-draw").emit("click");
  assert.deepEqual(h.calls, { cache: 1, draw: 0, routes: ["/draw"] });
});

test("an eligible gallery click replaces the draft and updates ordered selection and pressed positions", async () => {
  const h = setup();
  populateDraft(h);
  h.run('appState.draft.chosenCardIds = ["three", "one"]; appState.draft.gallerySearch = ""');
  h.rerender();
  const before = draft(h);
  const summaryState = () => h.get("chosen-selection").querySelectorAll("li").map((node) => ({
    id: node.getAttribute("data-card-id"), text: node.textContent,
  }));
  const galleryState = () => h.get("chosen-gallery").querySelectorAll("button").map((node) => ({
    id: node.getAttribute("data-choose-card-id"),
    pressed: node.getAttribute("aria-pressed"),
    label: node.getAttribute("aria-label"), text: node.textContent,
  }));
  const summaryBefore = summaryState();
  const galleryBefore = galleryState();
  assert.deepEqual(summaryBefore.map((card) => card.id), ["three", "one"]);
  assert.deepEqual(galleryBefore.map((card) => card.pressed), ["true", "false", "true"]);
  assert.match(h.get("chosen-gallery-help").textContent, /2 of 3 cards selected/);
  const eligible = h.get("chosen-gallery").querySelectorAll("button")
    .find((node) => node.getAttribute("data-choose-card-id") === "two");
  assert.equal(eligible.disabled, false);
  assert.match(eligible.getAttribute("aria-label"), /The Moon — Not selected/);
  h.run("globalThis.previousDraft = appState.draft");
  const previousSnapshot = draft(h);
  await eligible.emit("click");
  assert.deepEqual(JSON.parse(h.run("JSON.stringify(previousDraft)")), previousSnapshot);
  assert.equal(h.run("appState.draft === previousDraft"), false);
  assert.deepEqual(draft(h), { ...before, chosenCardIds: ["three", "one", "two"] });
  assert.deepEqual(summaryState().map((card) => card.id), ["three", "one", "two"]);
  assert.deepEqual(galleryState().map((card) => card.pressed), ["true", "true", "true"]);
  assert.match(galleryState()[1].label, /Selected position 3/);
  assert.match(h.get("chosen-gallery-help").textContent, /3 of 3 cards selected/);
  assert.equal(h.get("start-draw").disabled, false);
  await h.get("start-draw").emit("click");
  assert.deepEqual(h.calls, { cache: 1, draw: 0, routes: ["/draw"] });
});

function chosenButton(h, id, remove = false) {
  return h.get(remove ? "chosen-selection" : "chosen-gallery").querySelectorAll("button")
    .find((button) => button.getAttribute(remove ? "data-remove-chosen-card-id" : "data-choose-card-id") === id);
}

function moveButton(h, id, offset) {
  return h.get("chosen-selection").querySelectorAll("[data-move-chosen-card-id]")
    .find((button) => button.getAttribute("data-move-chosen-card-id") === id && Number(button.getAttribute("data-move-offset")) === offset);
}

for (const [id, offset, expected] of [
  ["three", 1, ["one", "three", "two"]],
  ["one", -1, ["one", "three", "two"]],
  ["one", 1, ["three", "two", "one"]],
  ["two", -1, ["three", "two", "one"]],
]) {
  test(`moving ${id} by ${offset} swaps adjacent cards immutably through search and rerenders`, async () => {
    const h = setup();
    populateDraft(h);
    const search = h.get("chosen-search");
    const gallery = h.get("chosen-gallery");
    const summary = h.get("chosen-selection");
    const assertPositions = (ids) => {
      const rows = h.get("chosen-selection").querySelectorAll("li");
      assert.deepEqual(rows.map((row) => row.getAttribute("data-card-id")), ids);
      rows.forEach((row, index) => {
        assert.match(row.textContent, new RegExp(`Position ${index + 1}:`));
        assert.equal(moveButton(h, ids[index], -1).disabled, index === 0);
        assert.equal(moveButton(h, ids[index], 1).disabled, index === ids.length - 1);
        assert.equal(chosenButton(h, ids[index], true).disabled, false);
        const card = chosenButton(h, ids[index]);
        if (card) assert.match(card.getAttribute("aria-label"), new RegExp(`Selected position ${index + 1}$`));
      });
    };
    assertPositions(["three", "one", "two"]);
    const before = draft(h);
    h.run("globalThis.previousDraft = appState.draft");
    assert.equal(moveButton(h, id, offset).disabled, false);
    await moveButton(h, id, offset).emit("click");
    assert.equal(h.run("appState.draft === previousDraft"), false);
    assert.deepEqual(JSON.parse(h.run("JSON.stringify(previousDraft)")), before);
    assert.deepEqual(draft(h), { ...before, chosenCardIds: expected });
    assert.equal(h.get("chosen-search"), search);
    assert.equal(h.get("chosen-gallery"), gallery);
    assert.equal(h.get("chosen-selection"), summary);
    assert.equal(search.value, "Keep search");
    assert.match(gallery.textContent, /No cards match/);
    assertPositions(expected);
    for (const value of ["Moon", "", "no results"]) {
      search.value = value;
      await search.emit("input");
      assert.deepEqual(draft(h).chosenCardIds, expected);
      assertPositions(expected);
    }
    h.rerender();
    assert.equal(h.get("chosen-search").value, "no results");
    assertPositions(expected);
    assert.equal(h.get("start-draw").disabled, false);
    await chosenButton(h, id, true).emit("click");
    assert.deepEqual(draft(h).chosenCardIds, expected.filter((chosen) => chosen !== id));
    assert.equal(h.get("start-draw").disabled, true);
  });
}

test("chained moves remain bound after summary replacement, filtering and rerendering", async () => {
  const h = setup();
  populateDraft(h);
  const names = { one: "The Sun", two: "The Moon", three: "Star" };
  const assertPositions = (ids) => {
    assert.deepEqual(draft(h).chosenCardIds, ids);
    const rows = h.get("chosen-selection").querySelectorAll("li");
    assert.deepEqual(rows.map((row) => row.getAttribute("data-card-id")), ids);
    rows.forEach((row, index) => {
      assert.equal(row.querySelector("span").textContent, `Position ${index + 1}: ${names[ids[index]]}`);
      assert.equal(moveButton(h, ids[index], -1).disabled, index === 0);
      assert.equal(moveButton(h, ids[index], 1).disabled, index === ids.length - 1);
    });
  };
  assertPositions(["three", "one", "two"]);
  let previousButton;
  for (const expected of [["one", "three", "two"], ["one", "two", "three"]]) {
    const button = moveButton(h, "three", 1);
    assert.notEqual(button, previousButton);
    assert.equal(button.disabled, false);
    await button.emit("click");
    assertPositions(expected);
    previousButton = button;
  }
  const search = h.get("chosen-search");
  search.value = "Moon";
  await search.emit("input");
  assert.deepEqual(h.get("chosen-gallery").querySelectorAll("button")
    .map((button) => button.getAttribute("data-choose-card-id")), ["two"]);
  assertPositions(["one", "two", "three"]);
  h.rerender();
  assert.equal(h.get("chosen-search").value, "Moon");
  assertPositions(["one", "two", "three"]);
  const earlier = moveButton(h, "three", -1);
  assert.equal(earlier.disabled, false);
  await earlier.emit("click");
  assertPositions(["one", "three", "two"]);
});

test("boundary moves are no-ops and over-count moves preserve invalid Start state", async () => {
  const h = setup();
  populateDraft(h);
  const before = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  for (const [id, offset] of [["three", -1], ["two", 1]]) {
    assert.equal(moveButton(h, id, offset).disabled, true);
    await moveButton(h, id, offset).emit("click"); // synthetic dispatch also cannot cross a boundary
    assert.equal(h.run("appState.draft === previousDraft"), true);
    assert.deepEqual(draft(h), before);
  }
  await h.document.querySelectorAll(".count-btn")[0].emit("click");
  assert.equal(h.get("start-draw").disabled, true);
  assert.equal(moveButton(h, "one", 1).disabled, false);
  await moveButton(h, "one", 1).emit("click");
  assert.deepEqual(draft(h).chosenCardIds, ["three", "two", "one"]);
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.get("setup-validation").textContent, /Too many cards selected.*Remove/);
  await h.get("start-draw").emit("click");
  assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
});

for (const removed of ["three", "one", "two"]) {
  test(`removing ${removed} compacts every position and re-adds at the end even through filtering`, async () => {
    const h = setup();
    populateDraft(h);
    const before = draft(h);
    const search = h.get("chosen-search");
    search.focus();
    let inputs = 0;
    search.addEventListener("input", () => inputs++);
    search.value = "no results";
    await search.emit("input");
    h.run("globalThis.previousDraft = appState.draft");
    const previousSnapshot = draft(h);
    await chosenButton(h, removed, true).emit("click");
    assert.deepEqual(JSON.parse(h.run("JSON.stringify(previousDraft)")), previousSnapshot);
    const remaining = before.chosenCardIds.filter((id) => id !== removed);
    assert.equal(h.run("appState.draft === previousDraft"), false);
    assert.deepEqual(draft(h), { ...before, gallerySearch: "no results", chosenCardIds: remaining });
    assert.match(h.get("chosen-gallery").textContent, /No cards match/);
    const rows = h.get("chosen-selection").querySelectorAll("li");
    assert.deepEqual(rows.map((row) => row.getAttribute("data-card-id")), remaining);
    rows.forEach((row, index) => assert.match(row.textContent, new RegExp(`Position ${index + 1}:`)));
    search.value = "";
    await search.emit("input");
    assert.equal(chosenButton(h, removed).getAttribute("aria-pressed"), "false");
    await chosenButton(h, removed).emit("click");
    assert.deepEqual(draft(h).chosenCardIds, [...remaining, removed]);
    assert.equal(h.get("chosen-search"), search);
    assert.equal(h.document.activeElement, search);
    assert.equal(inputs, 2);
    assert.equal(search.value, "");
  });
}

test("duplicate and capacity feedback leave the draft intact and over-capacity removal stays available", async () => {
  const h = setup();
  populateDraft(h);
  await h.document.querySelectorAll(".count-btn")[0].emit("click");
  const search = h.get("chosen-search");
  search.value = "";
  await search.emit("input");
  const before = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "one").emit("click");
  assert.match(h.get("chosen-availability").textContent, /already selected.*Remove/);
  assert.equal(h.get("chosen-availability").getAttribute("role"), "status");
  assert.deepEqual(draft(h), before);
  assert.equal(h.run("appState.draft === previousDraft"), true);
  await chosenButton(h, "three", true).emit("click");
  assert.deepEqual(draft(h).chosenCardIds, ["one", "two"]);
  const over = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "three").emit("click");
  assert.match(h.get("chosen-availability").textContent, /Selection is full.*Remove.*increase/);
  assert.deepEqual(draft(h), over);
  assert.equal(h.run("appState.draft === previousDraft"), true);
  await chosenButton(h, "one", true).emit("click");
  await chosenButton(h, "two", true).emit("click");
  assert.deepEqual(draft(h).chosenCardIds, []);
  assert.match(h.get("chosen-selection-empty").textContent, /No cards selected/);
  await chosenButton(h, "three").emit("click");
  assert.deepEqual(draft(h).chosenCardIds, ["three"]);
  const full = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "one").emit("click");
  assert.match(h.get("chosen-availability").textContent, /Selection is full.*Remove.*increase/);
  assert.deepEqual(draft(h), full);
  assert.equal(h.run("appState.draft === previousDraft"), true);
  assert.equal(chosenButton(h, "three", true).disabled, false);
});

test("increasing count after a rejected click retains choices and rebinds capacity-limited selection", async () => {
  const h = setup();
  await h.ready();
  await h.document.querySelectorAll(".count-btn")[0].emit("click");
  await h.mode("choose").emit("click");
  await chosenButton(h, "one").emit("click");
  const atOne = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "two").emit("click");
  assert.match(h.get("chosen-availability").textContent, /Selection is full.*Remove.*increase/);
  assert.equal(h.get("chosen-availability").getAttribute("role"), "status");
  assert.equal(h.run("appState.draft === previousDraft"), true);
  assert.deepEqual(draft(h), atOne);
  await h.document.querySelectorAll(".count-btn")[1].emit("click");
  assert.deepEqual(draft(h), { ...atOne, cardCount: 2 });
  await chosenButton(h, "two").emit("click");
  assert.deepEqual(draft(h), { ...atOne, cardCount: 2, chosenCardIds: ["one", "two"] });
  assert.deepEqual(h.get("chosen-selection").querySelectorAll("li").map((row) => row.getAttribute("data-card-id")), ["one", "two"]);
  assert.match(h.get("chosen-gallery-help").textContent, /2 of 2 cards selected/);
  const atTwo = draft(h);
  h.run("globalThis.previousDraft = appState.draft");
  await chosenButton(h, "three").emit("click");
  assert.equal(h.run("appState.draft === previousDraft"), true);
  assert.deepEqual(draft(h), atTwo);
  assert.match(h.get("chosen-availability").textContent, /Selection is full.*Remove.*increase/);
});

test("a gallery image click selects exactly its containing card", async () => {
  const h = setup();
  await h.ready();
  await h.mode("choose").emit("click");
  const before = draft(h);
  const button = chosenButton(h, "two");
  const image = button.querySelector("img");
  assert.ok(image);
  await button.emit("click", { target: image });
  assert.deepEqual(draft(h), { ...before, chosenCardIds: ["two"] });
  assert.equal(chosenButton(h, "two").getAttribute("aria-pressed"), "true");
  assert.match(chosenButton(h, "two").getAttribute("aria-label"), /Selected position 1/);
  assert.equal(chosenButton(h, "one").getAttribute("aria-pressed"), "false");
  assert.equal(chosenButton(h, "three").getAttribute("aria-pressed"), "false");
  assert.deepEqual(h.get("chosen-selection").querySelectorAll("li").map((row) => row.getAttribute("data-card-id")), ["two"]);
  assert.match(h.get("chosen-gallery-help").textContent, /1 of 3 cards selected/);
});

test("equal names use independent IDs through filtering and setup lifecycle rebindings", async () => {
  const h = setup();
  await h.ready();
  h.run('appState.decks[0].cards[1].name = "The Sun"');
  await h.mode("choose").emit("click");
  const exercise = async (ids) => {
    const search = h.get("chosen-search");
    search.value = "sun";
    await search.emit("input");
    for (const id of ids) await chosenButton(h, id).emit("click");
    assert.deepEqual(draft(h).chosenCardIds, ids);
    for (const id of ids) assert.equal(chosenButton(h, id).getAttribute("aria-pressed"), "true");
    for (const [index, id] of ids.entries()) {
      await chosenButton(h, id, true).emit("click");
      assert.deepEqual(draft(h).chosenCardIds, ids.slice(index + 1));
      assert.equal(chosenButton(h, id).getAttribute("aria-pressed"), "false");
      for (const remaining of ids.slice(index + 1)) {
        assert.equal(chosenButton(h, remaining).getAttribute("aria-pressed"), "true");
        assert.match(chosenButton(h, remaining).getAttribute("aria-label"), /Selected position 1/);
      }
    }
    assert.deepEqual(draft(h).chosenCardIds, []);
    for (const id of ids) assert.equal(chosenButton(h, id).getAttribute("aria-pressed"), "false");
  };
  await exercise(["two", "one"]);
  await h.document.querySelectorAll(".count-btn")[4].emit("click");
  await exercise(["one", "two"]);
  h.rerender();
  await exercise(["two", "one"]);
  await h.mode("random").emit("click");
  await h.mode("choose").emit("click");
  await exercise(["one", "two"]);
  await h.document.querySelectorAll(".deck-tile")[1].emit("click");
  await exercise(["foreign"]);
});

test("necessary panel rebuilds rebind search and preserve or reset its draft state", async () => {
  const h = setup();
  populateDraft(h);
  const checkReboundSearch = async (expectedIds) => {
    const before = draft(h);
    const summary = h.get("chosen-selection");
    const summaryText = summary.textContent;
    const search = h.get("chosen-search");
    for (const query of ["no matching card name", ""]) {
      search.value = query;
      await search.emit("input");
      assert.deepEqual(draft(h), { ...before, gallerySearch: query });
      assert.equal(h.get("chosen-selection"), summary);
      assert.equal(summary.textContent, summaryText);
      assert.deepEqual(h.get("chosen-gallery").querySelectorAll("button")
        .map((node) => node.getAttribute("data-choose-card-id")), query ? [] : expectedIds);
      assert.equal(h.get("chosen-gallery-count").textContent,
        `Showing ${query ? 0 : expectedIds.length} of ${expectedIds.length} cards.`);
      if (query) assert.match(h.get("chosen-gallery").textContent, /No cards match your search/);
    }
  };
  let search = h.get("chosen-search");
  search.value = "sUn";
  await search.emit("input");
  await h.document.querySelectorAll(".count-btn")[4].emit("click");
  assert.notEqual(h.get("chosen-search"), search);
  assert.equal(h.get("chosen-search").value, "sUn");
  assert.match(h.get("chosen-gallery-help").textContent, /3 of 5 cards selected/);
  assert.equal(h.get("chosen-gallery-count").textContent, "Showing 1 of 3 cards.");
  await checkReboundSearch(["one", "two", "three"]);
  search = h.get("chosen-search");
  search.value = "moon";
  await search.emit("input");
  assert.equal(h.get("chosen-gallery-count").textContent, "Showing 1 of 3 cards.");
  h.rerender();
  assert.equal(h.get("chosen-search").value, "moon");
  await h.mode("random").emit("click");
  assert.equal(h.get("chosen-search"), undefined);
  await h.mode("choose").emit("click");
  assert.equal(h.get("chosen-search").value, "moon");
  assert.deepEqual(draft(h).chosenCardIds, []);
  await checkReboundSearch(["one", "two", "three"]);
  await h.document.querySelectorAll(".deck-tile")[1].emit("click");
  assert.equal(h.get("chosen-search").value, "");
  assert.equal(h.get("chosen-gallery-count").textContent, "Showing 1 of 1 cards.");
  assert.deepEqual(h.get("chosen-gallery").querySelectorAll("button").map((node) => node.getAttribute("data-choose-card-id")), ["foreign"]);
  await checkReboundSearch(["foreign"]);
  search = h.get("chosen-search");
  search.value = "elseWHERE";
  await search.emit("input");
  assert.equal(h.get("chosen-gallery-count").textContent, "Showing 1 of 1 cards.");
  h.run("renderCurrentRoute(false)");
  assert.equal(draft(h).gallerySearch, "");
  assert.equal(draft(h).selectionMode, "random");
  await h.mode("choose").emit("click");
  assert.equal(h.get("chosen-search").value, "");
  h.run('appState.draft.deckId = "missing"');
  h.rerender();
  assert.equal(h.get("chosen-search"), undefined);
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.get("chosen-availability").textContent, /Choose 5 cards in reading order/);
});

function assertDescriptionsResolve(h) {
  for (const node of h.app.descendants()) {
    for (const id of (node.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean)) {
      assert.ok(h.get(id), `Missing description ${id}`);
    }
  }
}

test("validation guidance remains accessible through corrections and preserving rerenders", async () => {
  const h = setup();
  const assertValidationAccessible = () => {
    const validation = h.get("setup-validation");
    assert.ok(validation);
    assert.equal(validation.getAttribute("role"), "status");
    assert.equal(validation.getAttribute("aria-live"), "polite");
    assert.ok((h.get("start-draw").getAttribute("aria-describedby") || "").split(/\s+/).includes("setup-validation"));
    assertDescriptionsResolve(h);
  };
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.get("setup-validation").textContent, /Enter a question.*Select an available deck/);
  assert.equal(h.get("setup-validation").classList.contains("step-hidden"), false);
  assertValidationAccessible();
  await h.ready();
  assert.equal(h.get("setup-validation").textContent, "");
  assertValidationAccessible();
  await h.input("  Preserve <question> & spacing  ");
  await h.document.querySelectorAll(".count-btn")[4].emit("click");
  assert.equal(h.get("start-draw").disabled, true);
  assert.match(h.get("setup-validation").textContent, /Lower the card count or select another deck/);
  assertValidationAccessible();
  h.rerender();
  assert.equal(h.get("question").value, "  Preserve <question> & spacing  ");
  assert.equal(draft(h).cardCount, 5);
  assertValidationAccessible();
  await h.document.querySelectorAll(".count-btn")[2].emit("click");
  await h.mode("choose").emit("click");
  assert.match(h.get("setup-validation").textContent, /Choose exactly/);
  assertValidationAccessible();
  for (const id of ["one", "two", "three"]) await chosenButton(h, id).emit("click");
  assert.equal(h.get("setup-validation").textContent, "");
  assert.equal(h.run("validateReadingSetup(appState.draft, appState.decks).valid"), true);
  h.rerender();
  assert.deepEqual(draft(h).chosenCardIds, ["one", "two", "three"]);
  assertValidationAccessible();
  await h.get("chosen-selection").querySelectorAll("[data-remove-chosen-card-id]")[0].emit("click");
  assert.match(h.get("setup-validation").textContent, /Too few cards/);
  assertValidationAccessible();
  await h.mode("random").emit("click");
  assert.equal(h.get("setup-validation").textContent, "");
  assert.equal(h.get("start-draw").disabled, false);
  assertValidationAccessible();
});

test("invalid current drafts reject synthetic button and Enter before caching", async () => {
  for (const mutation of [
    'question = "   "', 'deckId = "missing"', 'cardCount = 0',
    'cardCount = 8', 'cardCount = 1.5', 'cardCount = 5', 'selectionMode = "invalid"',
  ]) {
    for (const action of ["click", "Enter"]) {
      const h = setup();
      await h.ready();
      h.run(`appState.draft.${mutation}`);
      h.rerender();
      const before = draft(h);
      assert.equal(h.get("start-draw").disabled, true, mutation);
      if (action === "click") await h.get("start-draw").emit("click");
      else await h.get("question").emit("keydown", { key: "Enter" });
      assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
      assert.deepEqual(draft(h), before);
      assertDescriptionsResolve(h);
    }
  }
});

test("Random revalidates the current draft after deferred cache progress rerenders", async () => {
  for (const mutation of [
    'question = "   "', 'deckId = "missing"', 'cardCount = 0',
    'cardCount = 5', 'selectionMode = "choose"',
    'cardCount = 3; appState.decks[0].cards = appState.decks[0].cards.slice(0, 1)',
  ]) {
    let release;
    const h = setup({ cache: () => new Promise((resolve) => { release = resolve; }) });
    await h.ready();
    const pending = h.get("start-draw").emit("click");
    assert.equal(h.calls.cache, 1);
    h.rerender(); // Faithfully trigger the preserving route render used by cache progress.
    assert.equal(h.get("question").value, "My question");
    assert.equal(draft(h).deckId, "deck");
    assert.equal(draft(h).cardCount, 3);
    h.run(`appState.draft.${mutation}`);
    h.rerender();
    const before = draft(h);
    release();
    await pending;
    assert.equal(h.calls.draw, 0, mutation);
    assert.deepEqual(h.calls.routes, []);
    assert.deepEqual(draft(h), before);
    assertDescriptionsResolve(h);
  }
});

test("Random uses the new question after cache rerender and samples distinct identities", async () => {
  let release;
  const h = setup({ cache: () => new Promise((resolve) => { release = resolve; }) });
  await h.ready();
  h.run(`
    appState.decks[0].cards.push({ ...appState.decks[0].cards[0] });
    appState.draft.chosenCardIds = ["one"];
    drawCards = realDrawCards;
  `);
  const pending = h.get("start-draw").emit("click");
  h.rerender();
  await h.input("Updated during cache");
  release();
  await pending;
  const after = draft(h);
  assert.equal(after.question, "Updated during cache");
  assert.equal(after.drawnCards.length, 3);
  assert.equal(new Set(after.drawnCards.map((card) => card.id)).size, 3);
  assert.deepEqual(h.calls.routes, ["/draw"]);
});

async function assertRandomRevealFlow(reducedMotion) {
  const h = setup({ reducedMotion });
  await h.ready();
  h.run(`
    drawCards = realDrawCards;
    appState.draft.revealed = { 0: true, 1: true, 2: true, 6: true };
    appState.viewer = { kind: "draw", index: 2, readingId: "old" };
    appState.draft.interpretationDirty = true;
    appState.draft.interpretationText = "Stale interpretation";
  `);
  await h.get("start-draw").emit("click");
  const after = draft(h);
  assert.deepEqual(h.calls.routes, ["/draw"]);
  assert.equal(after.drawnCards.length, 3);
  assert.deepEqual(new Set(after.drawnCards.map(card => card.id)), new Set(["one", "two", "three"]));
  assert.ok(after.drawnCards.every(card => card.name && card.imagePath));
  assert.deepEqual(after.revealed, {});
  assert.equal(h.run("appState.viewer.kind"), null);
  assert.equal(h.get("card-viewer-backdrop"), undefined);
  assert.equal(after.interpretationDirty, false);
  const faceDownText = core.buildInterpretationDraft(after.drawnCards, {});
  assert.equal(after.interpretationText, faceDownText);
  assert.equal(h.get("interpretation").value, faceDownText);
  assert.equal((faceDownText.match(/\[Face down\]/g) || []).length, 3);
  const cards = h.document.querySelectorAll("[data-reveal]");
  assert.equal(cards.length, 3);
  assert.ok(cards.every(card => !card.classList.contains("revealed")));
  const entranceDelays = cards.map(card => Number(card.style["--entrance-index"]));
  cards.forEach((card, index) => {
    assert.equal(card.classList.contains("entering"), !reducedMotion);
    if (reducedMotion) {
      assert.equal(card.style["--entrance-index"], undefined);
    } else {
      assert.ok(Number.isFinite(entranceDelays[index]) && entranceDelays[index] >= 0);
      if (index > 0) assert.ok(entranceDelays[index] > entranceDelays[index - 1]);
    }
  });
  assert.equal(h.get("reveal-all").textContent, "Reveal All");
  assert.notEqual(h.get("reveal-all").hidden, true);

  await cards[0].emit("click");
  assert.deepEqual(draft(h).revealed, { 0: true });
  assert.equal(cards[0].classList.contains("revealed"), true);
  assert.ok(cards.slice(1).every(card => !card.classList.contains("revealed")));
  assert.equal(h.run("appState.viewer.kind"), null);
  const revealedText = core.buildInterpretationDraft(after.drawnCards, { 0: true });
  assert.equal(draft(h).interpretationText, revealedText);
  assert.equal(h.get("interpretation").value, revealedText);
  assert.ok(revealedText.includes(after.drawnCards[0].name));
  assert.equal((revealedText.match(/\[Face down\]/g) || []).length, 2);
  assert.notEqual(h.get("reveal-all").hidden, true);
  assert.equal(h.document.querySelector(".draw-cards").classList.contains("draw-cards--chosen"), false);

  await cards[0].emit("click");
  assert.equal(h.run("appState.viewer.kind"), "draw");
  assert.equal(h.document.querySelector(".card-zoom-image").getAttribute("alt"), after.drawnCards[0].name);
  assert.equal(h.get("card-viewer-flip"), undefined);
  assert.equal(draft(h).interpretationText, revealedText);
  assert.deepEqual(draft(h).revealed, { 0: true });
  h.run("closeSharedViewer()");
  await h.get("reveal-all").emit("click");
  const allRevealed = { 0: true, 1: true, 2: true };
  assert.deepEqual(draft(h).revealed, allRevealed);
  assert.ok(h.document.querySelectorAll("[data-reveal]").every(card => card.classList.contains("revealed")));
  assert.equal(h.get("reveal-all").hidden, true);
  assert.equal(h.get("interpretation").value, core.buildInterpretationDraft(after.drawnCards, allRevealed));
  assert.equal(draft(h).interpretationText, h.get("interpretation").value);
}

for (const reducedMotion of [false, true]) {
  test(`Random clears stale state and retains individual/Reveal All flow (reduced motion: ${reducedMotion})`, async () => {
    await assertRandomRevealFlow(reducedMotion);
  });
}

// Synthetic touch events cover the real touch listeners/adapter, not trusted
// browser touch delivery. Both paths retain the actual Draw route and renderer.
for (const navigation of ["keyboard", "touch"]) {
  for (const edit of [undefined, "My own interpretation", ""]) {
    test(`Random zoom ${navigation}: unrevealed neighbour and in-place flip (${edit === undefined ? "automatic" : edit === "" ? "empty edit" : "edited"})`, async () => {
      const h = setup();
      await h.bindLifecycle();
      await h.ready();
      h.run('appState.decks[0].cardback = "/back.jpg"');
      await h.get("start-draw").emit("click");
      const spread = draft(h);
      const cards = () => h.document.querySelectorAll("[data-reveal]");
      await cards()[0].emit("click");
      if (edit !== undefined) {
        h.get("interpretation").value = edit;
        await h.get("interpretation").emit("input");
        assert.equal(draft(h).interpretationDirty, true);
      }
      const initialText = draft(h).interpretationText;
      await cards()[0].emit("click");

      const shift = async (delta) => {
        if (navigation === "keyboard") {
          h.listeners.get("keydown")({ key: delta > 0 ? "ArrowRight" : "ArrowLeft", target: h.get("card-viewer-figure"), preventDefault() {} });
        } else {
          const figure = h.get("card-viewer-figure");
          await figure.emit("touchstart", { changedTouches: [{ clientX: 150, clientY: 100 }] });
          await figure.emit("touchend", { changedTouches: [{ clientX: delta > 0 ? 50 : 250, clientY: 100 }] });
        }
      };
      const assertViewer = (index, revealed) => {
        assert.equal(h.run("window.location.pathname"), "/draw");
        assert.equal(h.run("appState.viewer.kind"), "draw");
        assert.equal(h.run("appState.viewer.index"), index);
        assert.equal(h.run("appState.viewer.readingId"), "");
        assert.ok(h.get("card-viewer-backdrop"));
        assert.equal(h.run("getSharedViewerContext().countLabel"), `${index + 1} of 3`);
        assert.equal(h.run("getSharedViewerContext().total"), 3);
        assert.equal(h.run("getSharedViewerContext().card.id"), spread.drawnCards[index].id);
        assert.equal(h.run("getSharedViewerContext().isRevealed"), revealed);
        assert.match(h.get("card-viewer-identity").textContent, new RegExp(`${index + 1} of 3`));
        assert.equal(Boolean(h.get("card-viewer-flip")), !revealed);
        assert.equal(h.document.querySelector(".card-zoom-image").getAttribute("alt"), revealed ? spread.drawnCards[index].name : "Card back");
        assert.deepEqual(draft(h).drawnCards, spread.drawnCards);
        assert.equal(draft(h).deckId, spread.deckId);
        assert.equal(draft(h).question, spread.question);
      };
      assertViewer(0, true);
      await shift(1);
      assertViewer(1, false);
      assert.match(h.get("card-viewer-identity").textContent, /Face down - click to turn over/);
      assert.deepEqual(draft(h).revealed, { 0: true });
      assert.equal(draft(h).interpretationText, initialText);
      await shift(-1);
      assertViewer(0, true);
      await shift(1);
      assertViewer(1, false);
      assert.deepEqual(draft(h).revealed, { 0: true });
      assert.equal(h.get("interpretation").value, initialText);

      await h.get("card-viewer-flip").emit("click", { stopPropagation() {} });
      assertViewer(1, true);
      assert.deepEqual(draft(h).revealed, { 0: true, 1: true });
      assert.ok(cards()[1].classList.contains("revealed"));
      assert.equal(cards()[2].classList.contains("revealed"), false);
      const expected = edit === undefined
        ? core.buildInterpretationDraft(spread.drawnCards, { 0: true, 1: true }) : edit;
      if (edit === undefined) assert.notEqual(expected, initialText);
      assert.equal(draft(h).interpretationText, expected);
      assert.equal(h.get("interpretation").value, expected);
      assert.equal(draft(h).interpretationDirty, edit !== undefined);
      await shift(-1);
      assertViewer(0, true);
      await shift(1);
      assertViewer(1, true);
      h.listeners.get("keydown")({ key: "Escape", preventDefault() {} });
      assert.equal(h.get("card-viewer-backdrop"), undefined);
      await cards()[1].emit("click");
      assertViewer(1, true);
      assert.deepEqual(draft(h).revealed, { 0: true, 1: true });
      assert.equal(draft(h).interpretationText, expected);
      assert.equal(h.get("interpretation").value, expected);
    });
  }
}

test("Draw zoom still closes for invalid indexed cards", async () => {
  const h = setup();
  await h.ready();
  await h.get("start-draw").emit("click");
  for (const index of [null, -1, 3, 1.5]) {
    h.run(`openSharedViewer("draw", ${JSON.stringify(index)}); renderCurrentRoute(true)`);
    assert.equal(h.run("appState.viewer.kind"), null);
    assert.equal(h.get("card-viewer-backdrop"), undefined);
  }
});

test("Random uses the current valid deck and count after deferred caching", async () => {
  let release;
  const h = setup({ cache: () => new Promise((resolve) => { release = resolve; }) });
  await h.ready();
  h.run("drawCards = realDrawCards");
  const pending = h.get("start-draw").emit("click");
  assert.equal(h.calls.cache, 1);
  h.rerender();
  await h.document.querySelectorAll(".deck-tile")[1].emit("click");
  await h.document.querySelectorAll(".count-btn")[0].emit("click");
  assert.equal(draft(h).deckId, "other-deck");
  assert.equal(draft(h).cardCount, 1);
  assert.equal(h.get("start-draw").disabled, false);
  release();
  await pending;
  const after = draft(h);
  assert.equal(after.drawnCards.length, 1);
  assert.deepEqual(after.drawnCards.map((card) => card.id), ["foreign"]);
  assert.deepEqual(h.calls.routes, ["/draw"]);
});

test("Random draws exact distinct selected-deck cards at count boundaries", async () => {
  for (const count of [1, 7]) {
    const h = setup();
    h.run(`
      appState.decks[0].cards = Array.from({ length: 9 }, (_, i) => ({ id: "boundary-" + i }));
      drawCards = realDrawCards;
    `);
    await h.ready();
    await h.document.querySelectorAll(".count-btn")[count - 1].emit("click");
    assert.equal(h.get("start-draw").disabled, false);
    const selectedIds = new Set(JSON.parse(h.run("JSON.stringify(appState.decks[0].cards.map((card) => card.id))")));
    await h.get("start-draw").emit("click");
    const ids = draft(h).drawnCards.map((card) => card.id);
    assert.equal(ids.length, count);
    assert.equal(new Set(ids).size, count);
    for (const id of ids) assert.ok(selectedIds.has(id), `Unexpected card ${id}`);
    assert.equal(h.calls.cache, 1);
    assert.deepEqual(h.calls.routes, ["/draw"]);
  }
});

test("Primary activation preserves exact question text through a pending cache rerender", async () => {
  let release;
  const h = setup({ cache: () => new Promise((resolve) => { release = resolve; }) });
  await h.ready();
  const question = "  <question> & \"quoted\" 'text'  ";
  // Deliberately bypass input: primary activation copies the raw value.
  h.get("question").value = question;
  const pending = h.get("start-draw").emit("click");
  assert.equal(h.calls.cache, 1);
  assert.equal(draft(h).question, question);
  assert.equal(h.get("question").value, question);
  h.rerender();
  assert.equal(draft(h).question, question);
  assert.equal(h.get("question").value, question);
  release();
  await pending;
  assert.equal(draft(h).question, question);
  assert.deepEqual(h.calls.routes, ["/draw"]);
});

test("invalid chosen eligibility never executes or mutates runtime for synthetic click and Enter", async () => {
  for (const ids of [["one"], ["one", "one", "two"], ["one", "two", "foreign"], ["one", "two", "three", "foreign"]]) {
    const h = setup();
    populateDraft(h);
    h.run(`appState.draft.chosenCardIds = ${JSON.stringify(ids)}`);
    h.rerender();
    assert.equal(h.get("start-draw").disabled, true);
    const before = draft(h);
    await h.get("start-draw").emit("click");
    await h.get("question").emit("keydown", { key: "Enter" });
    assert.deepEqual(h.calls, { cache: 0, draw: 0, routes: [] });
    assert.deepEqual(draft(h), before);
    assertDescriptionsResolve(h);
  }
});

test("reduced Random CSS crossfades only revealed draw faces and conceals fronts without a transition", () => {
  // Source contracts only: Node's DOM harness cannot prove rendered interpolation.
  const css = readFileSync(new URL("./design/styles.css", import.meta.url), "utf8");
  assert.match(css, /--reveal-fade-duration: 180ms;/);
  assert.match(css, /\.card-inner\s*\{[^}]*transition: transform var\(--flip-duration\) ease;/);
  assert.match(css, /\.card-slot\.revealed \.card-inner\s*\{\s*transform: rotateY\(180deg\);/);
  const start = css.indexOf("@media (prefers-reduced-motion: reduce)", css.indexOf("/* ── Card 3D flip"));
  const end = css.indexOf("/* Chosen readings", start);
  const reduced = css.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, "");
  const scope = ".draw-cards:not(.draw-cards--chosen)";
  const rules = [...reduced.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(([, selector, declarations]) => [selector.trim(), declarations.trim()]);
  const rule = (selector) => {
    const found = rules.find(([selectors]) => selectors.split(",").map(value => value.trim()).includes(selector));
    assert.ok(found, `Missing reduced-motion rule: ${selector}`);
    // These blocks contain only simple declarations; ignore formatting and order.
    return Object.fromEntries(found[1].split(";").filter(value => value.trim()).map(value => {
      const colon = value.indexOf(":");
      assert.ok(colon > 0, `Invalid declaration: ${value}`);
      return [value.slice(0, colon).trim(), value.slice(colon + 1).trim().replace(/\s+/g, " ")];
    }));
  };
  assert.deepEqual(rule(`${scope} .card-slot .card-inner`), { transform: "none", "transform-style": "flat", transition: "none" });
  assert.deepEqual(rule(`${scope} .card-face`), rule(`${scope} .card-slot .card-inner`));
  for (const [face, concealed, revealed] of [["front", 0, 1], ["back", 1, 0]]) {
    assert.deepEqual(rule(`${scope} .card-face-${face}`), { opacity: String(concealed) });
    assert.deepEqual(rule(`${scope} .card-slot.revealed .card-face-${face}`), { opacity: String(revealed) });
  }
  assert.deepEqual(rule(`${scope} .card-slot.revealed .card-face`), { transition: "opacity var(--reveal-fade-duration) ease" });
  // Every opacity/flattening rule excludes chosen and is scoped away from browse/saved grids.
  for (const [selector, declarations] of rules) {
    if (/opacity:|transform: none/.test(declarations)) {
      assert.ok(selector.split(",").every(value => value.trim().startsWith(scope)));
    }
  }
});

test("chosen presentation CSS hides backs and overrides flip transforms without changing slot entrance", () => {
  const css = readFileSync(new URL("./design/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.draw-cards--chosen \.card-face-back\s*\{\s*display: none;\s*\}/);
  // Three classes match the specificity of .card-slot.revealed .card-inner;
  // the later rule wins, including on the very first revealed render.
  const staticRule = /\.draw-cards--chosen \.card-slot \.card-inner,\s*\.draw-cards--chosen \.card-face-front\s*\{\s*transform: none;\s*transform-style: flat;\s*transition: none;\s*\}/;
  assert.match(css, staticRule);
  assert.ok(css.search(staticRule) > css.indexOf(".card-slot.revealed .card-inner"));
  assert.match(css, /\.card-slot\.entering\s*\{[^}]*animation: cardEnter/);
});

for (const mode of ["choose", "random"]) {
  test(`${mode} real entrance skips reduced motion and never replays on preserving renders or zoom`, async () => {
    const h = setup({ reducedMotion: true });
    await h.ready();
    if (mode === "choose") populateDraft(h);
    else h.run("drawCards = realDrawCards");
    await h.get("start-draw").emit("click");
    const assertNoEntrance = () => {
      const slots = h.document.querySelectorAll(".card-slot");
      assert.equal(slots.length, 3);
      assert.ok(slots.every(card => !card.classList.contains("entering") && card.style["--entrance-index"] === undefined));
    };
    assertNoEntrance();
    assert.equal(h.run("drawEntranceDone"), true);
    // Turn motion back on: a preserving render must still not replay entrance.
    h.run("window.matchMedia = () => ({ matches: false })");
    h.rerender();
    assertNoEntrance();
    if (mode === "random") await h.document.querySelectorAll("[data-reveal]")[0].emit("click");
    await h.document.querySelectorAll("[data-reveal]")[0].emit("click");
    assert.equal(h.run("appState.viewer.kind"), "draw");
    assertNoEntrance();
  });
}

for (const count of [1, 7]) {
  for (const action of ["click", "Enter"]) {
    test(`chosen ${count}-card ${action} start uses current ordered snapshots, face-up DOM, zoom and neutral persistence`, async () => {
      const h = setup();
      h.run(`appState.decks[0].cards = Array.from({ length: 8 }, (_, i) => ({
        id: "chosen-" + i, name: "Named card " + i, filename: i + ".jpg",
        imagePath: "/deck/" + i + ".jpg", ignored: "not persisted",
      }));`);
      await h.ready();
      await h.document.querySelectorAll(".count-btn")[count - 1].emit("click");
      await h.mode("choose").emit("click");
      const ids = Array.from({ length: count }, (_, i) => `chosen-${7 - i}`);
      for (const id of ids) await chosenButton(h, id).emit("click");
      if (count > 1) {
        await moveButton(h, ids[0], 1).emit("click");
        [ids[0], ids[1]] = [ids[1], ids[0]];
        assert.deepEqual(draft(h).chosenCardIds, ids);
      }
      h.run(`appState.viewer = { kind: "browse", index: 0, readingId: "old" };
        appState.draft.interpretationDirty = true; appState.draft.interpretationText = "old";
        appState.decks[0].cards[7].name = "Current loaded name"; drawEntranceDone = true;`);
      const expected = JSON.parse(h.run(`JSON.stringify(appState.draft.chosenCardIds.map((id, index) => {
        const { name, filename, imagePath } = appState.decks[0].cards.find(card => card.id === id);
        return { id, name, filename, imagePath, position: index + 1 };
      }))`));
      assert.equal(h.get("start-draw").disabled, false);
      if (action === "click") await h.get("start-draw").emit("click");
      else await h.get("start-draw").emit("click"); // Native primary keyboard activation.
      assert.deepEqual(h.calls, { cache: 1, draw: 0, routes: ["/draw"] });
      assert.deepEqual(draft(h).drawnCards, expected);
      assert.deepEqual(draft(h).revealed, Object.fromEntries(ids.map((_, i) => [i, true])));
      assert.equal(h.run("appState.viewer.kind"), null);
      assert.equal(draft(h).interpretationDirty, false);
      assert.equal(h.run("drawEntranceDone"), true);
      assert.equal(h.get("interpretation").value, core.buildInterpretationDraft(expected, draft(h).revealed));
      assert.doesNotMatch(h.get("interpretation").value, /Face down/);
      assert.equal(h.get("reveal-all"), undefined);
      const cards = h.document.querySelectorAll("[data-reveal]");
      assert.equal(cards.length, count);
      assert.ok(h.document.querySelector(".draw-cards").classList.contains("draw-cards--chosen"));
      assert.ok(cards.every(card => card.tag === "button" && card.classList.contains("revealed")));
      cards.forEach((card, index) => {
        assert.equal(card.classList.contains("entering"), true);
        assert.equal(card.style["--entrance-index"], String(index));
      });
      assert.ok(h.get("save-reading"));
      const beforeActivation = draft(h);
      await cards[0].emit("click");
      assert.deepEqual(draft(h).revealed, beforeActivation.revealed);
      assert.equal(draft(h).interpretationText, beforeActivation.interpretationText);
      assert.ok(h.document.querySelectorAll(".card-slot").every(card => !card.classList.contains("entering")));
      assert.equal(h.run("appState.viewer.kind"), "draw");
      assert.equal(h.get("card-viewer-backdrop").getAttribute("role"), "dialog");
      assert.equal(h.document.querySelector(".card-zoom-image").getAttribute("alt"), expected[0].name);
      assert.equal(h.get("card-viewer-flip"), undefined);
      h.get("interpretation").value = "My edited interpretation";
      await h.get("interpretation").emit("input");
      h.rerender();
      assert.equal(h.get("interpretation").value, "My edited interpretation");
      assert.ok(h.document.querySelectorAll(".card-slot").every(card => !card.classList.contains("entering")));
      await h.get("save-reading").emit("click");
      assert.equal(h.run("appState.viewer.kind"), null);
      const saved = JSON.parse(h.run("JSON.stringify(appState.readings[0])"));
      assert.deepEqual(saved.cards, expected);
      assert.equal(saved.interpretation, "My edited interpretation");
      assert.deepEqual(Object.keys(saved).sort(), ["id", "createdAt", "question", "deckId", "deckLabel", "cardCount", "cards", "interpretation"].sort());
      const options = { origin: "https://card-reader.test" };
      const single = core.buildReadingPayload(saved, options);
      const archive = core.buildArchivePayload([saved], [saved.id], options);
      assert.deepEqual(JSON.parse(single.jsonContent).reading.cards, expected);
      assert.deepEqual(JSON.parse(archive.jsonContent).readings[0].cards, expected);
      for (const payload of [single, archive]) {
        assert.doesNotMatch(payload.jsonContent + payload.textContent, /selectionMode|chosenCardIds|gallerySearch|Choose cards/);
      }
    });
  }
}

// Controlled saved content lets these checks distinguish application labels from
// arbitrary words a user might legitimately put in a question or interpretation.
const savedModeLabels = /selectionMode|chosenCardIds|gallerySearch|drawnCards|interpretationDirty|Choose cards|selection[ -]mode|\b(?:mode|source|random|chosen|manual)\b/i;

function assertSavedSchema(reading) {
  assert.deepEqual(Object.keys(reading).sort(), [
    "cardCount", "cards", "createdAt", "deckId", "deckLabel", "id", "interpretation", "question",
  ]);
  for (const card of reading.cards) {
    assert.deepEqual(Object.keys(card).sort(), ["filename", "id", "imagePath", "name", "position"]);
  }
}

async function assertReloadedPresentationAndExports(h, expected) {
  const readingsWrites = () => h.storageWrites.filter(({ key }) => key === "card_reader_readings");
  assert.deepEqual(readingsWrites(), []);
  await h.bindLifecycle(); // Actual storage.load -> JSON.parse -> normalizeStoredReadings.
  const reloaded = JSON.parse(h.run("JSON.stringify(appState.readings)"));
  assert.deepEqual(reloaded, [expected]);
  assertSavedSchema(reloaded[0]);

  h.run('navigate("/history")');
  assert.equal(h.run("window.location.pathname"), "/history");
  assert.equal(h.document.querySelector("h2").textContent, "History");
  assert.ok(h.document.querySelector(".back-btn"));
  const thumbs = h.document.querySelectorAll(".journal-thumb");
  assert.deepEqual(
    thumbs.map((el) => [el.getAttribute("src"), el.getAttribute("alt")]),
    expected.cards.slice(0, 4).map((card) => [card.imagePath, card.name]),
  );
  assert.doesNotMatch(h.app.textContent, savedModeLabels);
  const journal = h.document.querySelectorAll("[data-reading-id]");
  assert.equal(journal.length, 1);
  assert.equal(journal[0].getAttribute("data-reading-id"), expected.id);
  await journal[0].emit("click");
  assert.equal(h.run("window.location.pathname"), `/reading/${expected.id}`);
  assert.equal(h.document.querySelector("h2").textContent, expected.question);
  assert.ok(h.document.querySelector(".back-btn"));
  const interpretation = h.document.querySelector(".reading-detail-interpretation").querySelector("p");
  assert.equal(
    interpretation.children.map((child) => typeof child === "string" ? child : "\n").join(""),
    expected.interpretation,
  );
  assert.equal(
    interpretation.querySelectorAll("br").length,
    expected.interpretation.split("\n").length - 1,
  );
  const slots = h.document.querySelectorAll("[data-reading-card]");
  assert.equal(slots.length, expected.cards.length);
  slots.forEach((slot, index) => {
    const card = expected.cards[index];
    assert.equal(slot.getAttribute("data-reading-card"), String(index));
    assert.ok(slot.classList.contains("revealed"));
    const front = slot.querySelector(".card-face-front");
    assert.equal(front.querySelector("img").getAttribute("src"), card.imagePath);
    assert.equal(front.querySelector("img").getAttribute("alt"), card.name);
    assert.equal(front.querySelector(".card-slot-name").textContent, card.name);
  });
  assert.doesNotMatch(h.app.textContent, savedModeLabels);

  const options = { origin: "https://card-reader.test", nowIso: "2026-01-02T03:04:05.000Z" };
  const single = core.buildReadingPayload(reloaded[0], options);
  const archive = core.buildArchivePayload(reloaded, [expected.id], options);
  assert.deepEqual(JSON.parse(single.jsonContent).reading, expected);
  assert.deepEqual(JSON.parse(archive.jsonContent).readings, [expected]);
  assert.deepEqual(JSON.parse(single.jsonContent).cardImages, expected.cards.map((card) => ({
    position: card.position, name: card.name, imageUrl: `https://card-reader.test${card.imagePath}`,
  })));
  assert.ok(single.textContent.includes(core.formatCardList(expected.cards)));
  assert.ok(archive.textContent.includes(`Cards: ${expected.cards.map((card) => card.name).join(", ")}`));
  for (const payload of [single, archive]) {
    assert.doesNotMatch(payload.jsonContent + payload.textContent, savedModeLabels);
  }
  assert.deepEqual(readingsWrites(), [], "loading, viewing and exporting must not migrate readings");
}

test("reordered chosen save survives real storage JSON, normalization and History/Detail reopening", async () => {
  const h = setup({ realPanel: true });
  const cards = Array.from({ length: 5 }, (_, index) => ({
    id: `persist-${index}`, name: `Card ${index}`, filename: `${index}.jpg`,
    imagePath: `/deck/${index}.jpg`,
  }));
  h.run(`appState.decks[0].cards = ${JSON.stringify(cards)}`);
  await h.ready();
  await h.document.querySelectorAll(".count-btn")[4].emit("click");
  await h.mode("choose").emit("click");
  for (const card of cards) await chosenButton(h, card.id).emit("click");
  await moveButton(h, cards[4].id, -1).emit("click");
  const expectedCards = [cards[0], cards[1], cards[2], cards[4], cards[3]]
    .map((card, index) => ({ ...card, position: index + 1 }));
  await h.get("start-draw").emit("click");
  h.get("interpretation").value = core.formatCardList(expectedCards);
  await h.get("interpretation").emit("input");
  h.run(`appState.draft.source = "excluded-source-sentinel";
    appState.draft.unknownDraftProperty = "excluded-unknown-property-sentinel";`);
  await h.get("save-reading").emit("click");
  const writes = h.storageWrites.filter(({ key }) => key === "card_reader_readings");
  assert.equal(writes.length, 1);
  const serialized = writes[0].value;
  const [saved] = JSON.parse(serialized);
  assertSavedSchema(saved);
  assert.deepEqual(saved.cards, expectedCards);
  assert.equal(saved.interpretation, core.formatCardList(expectedCards));
  assert.doesNotMatch(serialized, savedModeLabels);
  // A fresh app consumes the exact captured bytes, not the original saved object.
  await assertReloadedPresentationAndExports(
    setup({ realPanel: true, storedReadings: serialized }), saved,
  );
});

test("valid legacy no-mode JSON opens and exports unchanged without a readings migration write", async () => {
  const legacy = {
    id: "legacy-reading", createdAt: "2020-02-03T04:05:06.000Z",
    question: "An earlier question", deckId: "deck", deckLabel: "Original deck label",
    cardCount: 2,
    cards: [
      { id: "old-moon", name: "The Moon", filename: "moon.jpg", imagePath: "/old/moon.jpg", position: 1 },
      { id: "old-sun", name: "The Sun", filename: "sun.jpg", imagePath: "/old/sun.jpg", position: 2 },
    ],
    interpretation: "An earlier interpretation",
  };
  await assertReloadedPresentationAndExports(setup({
    realPanel: true, storedReadings: JSON.stringify([legacy]),
  }), legacy);
});

for (const mode of ["random", "choose"]) {
  test(`${mode} pending guard survives preserving rerenders and suppresses click and Enter duplicates`, async () => {
    let release;
    const h = setup({ cache: () => new Promise(resolve => { release = resolve; }) });
    await h.ready();
    if (mode === "choose") populateDraft(h);
    const pending = h.get("start-draw").emit("click");
    h.rerender();
    await h.get("start-draw").emit("click");
    await h.get("question").emit("keydown", { key: "Enter" });
    assert.equal(h.calls.cache, 1);
    release();
    await pending;
    assert.deepEqual(h.calls.routes, ["/draw"]);
    assert.equal(h.calls.draw, mode === "random" ? 1 : 0);
  });

  test(`${mode} preparation failure releases the shared guard for retry`, async () => {
    let fail = true;
    const h = setup({ cache: async () => { if (fail) throw new Error("mock preparation failure"); } });
    await h.ready();
    if (mode === "choose") populateDraft(h);
    await assert.rejects(h.get("start-draw").emit("click"), /mock preparation failure/);
    assert.deepEqual(h.calls.routes, []);
    fail = false;
    await h.get("start-draw").emit("click");
    assert.equal(h.calls.cache, 2);
    assert.deepEqual(h.calls.routes, ["/draw"]);
  });
}

test("chosen cache progress retains the ordered request and resolves refreshed current-deck metadata", async () => {
  let release;
  const h = setup({ cache: () => new Promise(resolve => { release = resolve; }) });
  populateDraft(h);
  const pending = h.get("start-draw").emit("click");
  h.rerender();
  h.run(`appState.decks[0].cards = appState.decks[0].cards.map(card => ({
    ...card, name: "Updated " + card.name, filename: card.id + ".jpg", imagePath: "/updated/" + card.id,
  })); appState.draft.gallerySearch = "a different filter";`);
  h.rerender();
  release();
  await pending;
  assert.equal(h.calls.cache, 1);
  assert.equal(h.calls.draw, 0);
  assert.deepEqual(h.calls.routes, ["/draw"]);
  const cards = draft(h).drawnCards;
  assert.deepEqual(cards.map(card => card.id), ["three", "one", "two"]);
  assert.deepEqual(cards.map(card => card.name), ["Updated Star", "Updated The Sun", "Updated The Moon"]);
  assert.ok(cards.every(card => card.imagePath === `/updated/${card.id}`));
  assert.equal(h.get("interpretation").value, core.buildInterpretationDraft(cards, draft(h).revealed));
});

for (const mutation of [
  'appState.draft.selectionMode = "random"',
  'appState.decks.push({ ...appState.decks[0], id: "replacement" }); appState.draft.deckId = "replacement"',
  'appState.draft.cardCount = 2; appState.draft.chosenCardIds.pop()',
  'appState.draft.question += " "',
  'appState.draft.chosenCardIds.reverse()',
  'appState.decks[0].cards.pop()',
  'navigate("/")',
  'navigate("/"); navigate("/new")',
  'window.location.pathname = "/"; renderCurrentRoute(false); window.location.pathname = "/new"; renderCurrentRoute(false)',
]) {
  test(`chosen pending request cancels on ${mutation}`, async () => {
    let release;
    const h = setup({ cache: () => new Promise(resolve => { release = resolve; }) });
    populateDraft(h);
    const pending = h.get("start-draw").emit("click");
    h.rerender();
    h.run(mutation);
    const before = draft(h);
    release();
    await pending;
    assert.deepEqual(draft(h), before);
    assert.equal(h.calls.draw, 0);
    assert.ok(!h.calls.routes.includes("/draw"));
    assert.equal(h.run("pendingStart"), null);
  });
}

for (const returnToSetup of [false, true]) {
  test(`real popstate invalidates chosen start, return to setup: ${returnToSetup}`, async () => {
    let release;
    const h = setup({ cache: () => new Promise(resolve => { release = resolve; }) });
    await h.bindLifecycle();
    populateDraft(h);
    const pending = h.get("start-draw").emit("click");
    h.run('window.location.pathname = "/"');
    h.listeners.get("popstate")();
    if (returnToSetup) {
      h.run('window.location.pathname = "/new"');
      h.listeners.get("popstate")();
      // Even restoring the identical valid setup must not revive the old request.
      populateDraft(h);
    }
    const before = draft(h);
    release();
    await pending;
    assert.deepEqual(draft(h), before);
    assert.deepEqual(h.calls.routes, []);
    assert.equal(h.calls.draw, 0);
    assert.equal(h.run("pendingStart"), null);
  });
}

test("cancelled older completion cannot release a newer pending start", async () => {
  const releases = [];
  const h = setup({ cache: () => new Promise(resolve => releases.push(resolve)) });
  populateDraft(h);
  const older = h.get("start-draw").emit("click");
  h.run('navigate("/"); navigate("/new")');
  populateDraft(h);
  const newer = h.get("start-draw").emit("click");
  releases[0]();
  await older;
  h.rerender();
  await h.get("start-draw").emit("click");
  await h.get("question").emit("keydown", { key: "Enter" });
  assert.equal(h.calls.cache, 2);
  assert.ok(!h.calls.routes.includes("/draw"));
  releases[1]();
  await newer;
  assert.equal(h.calls.routes.filter(route => route === "/draw").length, 1);
});

function assertCurrentFocus(h, destination) {
  assert.ok(destination);
  assert.ok(h.app.descendants().includes(destination), "destination is attached");
  assert.equal(destination.disabled, false);
  assert.equal(h.document.activeElement, destination);
}

for (const [id, offset, expectedOffset] of [
  ["three", 1, 1], ["one", -1, 1], ["one", 1, -1], ["two", -1, -1],
]) {
  test(`focused move ${id}/${offset} follows the same card to an enabled action`, async () => {
    const h = setup();
    populateDraft(h);
    const before = draft(h);
    const status = h.get("chosen-availability");
    const previousStatus = status.textContent;
    const button = moveButton(h, id, offset);
    button.focus();
    await button.emit("click");
    const expected = [...before.chosenCardIds];
    const index = expected.indexOf(id);
    [expected[index], expected[index + offset]] = [expected[index + offset], expected[index]];
    assert.deepEqual(draft(h), { ...before, chosenCardIds: expected });
    assertCurrentFocus(h, moveButton(h, id, expectedOffset));
    assert.notEqual(h.document.activeElement, button);
    const name = { one: "The Sun", two: "The Moon", three: "Star" }[id];
    assert.equal(h.get("chosen-availability"), status);
    assert.notEqual(status.textContent, previousStatus);
    assert.equal(status.textContent, `${name} moved to position ${index + offset + 1} of 3.`);
    assert.equal(h.get("chosen-availability").getAttribute("role"), "status");
  });
}

test("focused chained moves announce each position and boundary dispatch is silent", async () => {
  const h = setup();
  populateDraft(h);
  for (const position of [2, 3]) {
    const before = draft(h);
    const button = moveButton(h, "three", 1);
    button.focus();
    await button.emit("click");
    const ids = position === 2 ? ["one", "three", "two"] : ["one", "two", "three"];
    assert.deepEqual(draft(h), { ...before, chosenCardIds: ids });
    assertCurrentFocus(h, moveButton(h, "three", position === 3 ? -1 : 1));
    assert.equal(h.get("chosen-availability").textContent, `Star moved to position ${position} of 3.`);
  }
  const before = draft(h);
  const status = h.get("chosen-availability").textContent;
  await moveButton(h, "three", 1).emit("click");
  assert.deepEqual(draft(h), before);
  assert.equal(h.get("chosen-availability").textContent, status);
  assertCurrentFocus(h, moveButton(h, "three", -1));
});

for (const [removed, neighbor] of [["three", "one"], ["one", "two"], ["two", "one"]]) {
  test(`focused removal of ${removed} follows next or previous Remove`, async () => {
    const h = setup();
    populateDraft(h);
    const before = draft(h);
    const status = h.get("chosen-availability");
    const previousStatus = status.textContent;
    chosenButton(h, removed, true).focus();
    await chosenButton(h, removed, true).emit("click");
    assertCurrentFocus(h, chosenButton(h, neighbor, true));
    assert.deepEqual(draft(h), { ...before, chosenCardIds: before.chosenCardIds.filter(id => id !== removed) });
    const name = { one: "The Sun", two: "The Moon", three: "Star" }[removed];
    assert.equal(h.get("chosen-availability"), status);
    assert.notEqual(status.textContent, previousStatus);
    assert.equal(status.textContent, `${name} removed. 2 of 3 cards selected.`);
  });
}

for (const visible of [true, false]) {
  test(`empty selection restores ${visible ? "matching gallery button" : "search"} focus`, async () => {
    const h = setup();
    populateDraft(h);
    h.run(`appState.draft.chosenCardIds = ["one"]; appState.draft.gallerySearch = ${JSON.stringify(visible ? "Sun" : "no match")}`);
    h.rerender();
    const before = draft(h);
    chosenButton(h, "one", true).focus();
    await chosenButton(h, "one", true).emit("click");
    assertCurrentFocus(h, visible ? chosenButton(h, "one") : h.get("chosen-search"));
    assert.deepEqual(draft(h), { ...before, chosenCardIds: [] });
    assert.equal(h.get("chosen-availability").textContent, "The Sun removed. 0 of 3 cards selected.");
  });
}

test("focused gallery image activation restores the replacement button without stealing unrelated focus", async () => {
  const h = setup();
  populateDraft(h);
  h.run('appState.draft.chosenCardIds = []; appState.draft.gallerySearch = ""');
  h.rerender();
  const before = draft(h);
  const button = chosenButton(h, "one");
  button.focus();
  await button.emit("click", { target: button.querySelector("img") });
  assertCurrentFocus(h, chosenButton(h, "one"));
  assert.notEqual(h.document.activeElement, button);
  assert.deepEqual(draft(h), { ...before, chosenCardIds: ["one"] });
  const search = h.get("chosen-search");
  search.focus();
  await chosenButton(h, "two").emit("click");
  assertCurrentFocus(h, search);
  await moveButton(h, "one", 1).emit("click");
  assertCurrentFocus(h, search);
  await chosenButton(h, "one", true).emit("click");
  assertCurrentFocus(h, search);
});

for (const ids of [["one", "one", "two"], ["one", "missing", "two"]]) {
  test(`focused reordering preserves same-count invalid selection ${ids.join(",")}`, async () => {
    const h = setup();
    populateDraft(h);
    h.run(`appState.draft.chosenCardIds = ${JSON.stringify(ids)}`);
    h.rerender();
    const before = draft(h);
    assert.equal(h.get("start-draw").disabled, true);
    moveButton(h, "two", -1).focus();
    await moveButton(h, "two", -1).emit("click");
    assert.deepEqual(draft(h), { ...before, chosenCardIds: [ids[0], "two", ids[1]] });
    assert.equal(h.get("start-draw").disabled, true);
    assertCurrentFocus(h, moveButton(h, "two", -1));
  });
}

test("unrelated gallery and selection focus survive synthetic chosen actions", async () => {
  const h = setup();
  populateDraft(h);
  const search = h.get("chosen-search");
  search.value = "";
  await search.emit("input");
  chosenButton(h, "two").focus();
  await moveButton(h, "three", 1).emit("click");
  assertCurrentFocus(h, chosenButton(h, "two"));
  chosenButton(h, "two", true).focus();
  await chosenButton(h, "one", true).emit("click");
  assertCurrentFocus(h, chosenButton(h, "two", true));
  await chosenButton(h, "one").emit("click");
  assertCurrentFocus(h, chosenButton(h, "two", true));
});

test("removal skips unavailable neighbors without repairing the invalid selection", async () => {
  const h = setup();
  populateDraft(h);
  h.run('appState.draft.chosenCardIds = ["three", "one", "missing"]');
  h.rerender();
  const before = draft(h);
  chosenButton(h, "one", true).focus();
  await chosenButton(h, "one", true).emit("click");
  assertCurrentFocus(h, chosenButton(h, "three", true));
  assert.deepEqual(draft(h), { ...before, chosenCardIds: ["three", "missing"] });
  assert.equal(h.get("start-draw").disabled, true);
});

test("announcements use literal card names and focus lookup treats special IDs as data", async () => {
  const h = setup();
  populateDraft(h);
  const id = 'card["<&\' ]';
  const name = '<b>Sun & "Moon"</b>';
  h.run(`appState.decks[0].cards[0].id = ${JSON.stringify(id)}; appState.decks[0].cards[0].name = ${JSON.stringify(name)}; appState.draft.chosenCardIds = [${JSON.stringify(id)}, "two"]; appState.draft.gallerySearch = ""`);
  h.rerender();
  moveButton(h, id, 1).focus();
  await moveButton(h, id, 1).emit("click");
  assertCurrentFocus(h, moveButton(h, id, -1));
  assert.equal(h.get("chosen-availability").textContent, `${name} moved to position 2 of 2.`);
  assert.equal(h.get("chosen-availability").querySelectorAll("b").length, 0);
  assert.equal(moveButton(h, id, -1).getAttribute("aria-label"), `Move ${name} earlier from position 2`);
  chosenButton(h, id, true).focus();
  await chosenButton(h, id, true).emit("click");
  assertCurrentFocus(h, chosenButton(h, "two", true));
  assert.equal(h.get("chosen-availability").textContent, `${name} removed. 1 of 3 cards selected.`);
  assert.equal(h.get("chosen-availability").querySelectorAll("b").length, 0);
});

for (const focus of ["search", "gallery", "selection"]) {
  test(`network listeners and preserving renders retain ${focus} focus, search identity and draft`, async () => {
    const h = setup();
    await h.bindLifecycle();
    populateDraft(h);
    const search = h.get("chosen-search");
    search.value = "mOoN";
    await search.emit("input");
    const control = focus === "search" ? search : focus === "gallery" ? chosenButton(h, "two") : moveButton(h, "one", 1);
    control.focus();
    const before = draft(h);
    for (const event of ["offline", "online", "preserving"]) {
      if (event === "preserving") h.rerender();
      else await h.listeners.get(event)();
      assert.equal(h.get("chosen-search"), search);
      assert.equal(search.value, "mOoN");
      assertCurrentFocus(h, control);
      assert.deepEqual(draft(h), before);
    }
  });
}

test("preserving network updates refresh the existing badge without replacing setup", async () => {
  const h = setup();
  await h.bindLifecycle();
  h.run(`renderPagePanel = ({ body }) => '<header class="section-header"><span class="pill online">Online</span></header>' + body; renderCurrentRoute(false)`);
  populateDraft(h);
  const badge = h.document.querySelector(".pill");
  const search = h.get("chosen-search");
  search.focus();
  const before = draft(h);
  for (const [event, text] of [["offline", "Offline"], ["online", "Online"]]) {
    await h.listeners.get(event)();
    assert.equal(h.document.querySelector(".pill"), badge);
    assert.equal(badge.textContent, text);
    assert.equal(badge.classList.contains(event), true);
    assert.equal(h.get("chosen-search"), search);
    assertCurrentFocus(h, search);
    assert.deepEqual(draft(h), before);
  }
});

for (const focus of ["search", "deck"]) {
  test(`preserving deck discovery refresh retains ${focus} focus and binds new tiles without mutating the draft`, async () => {
    const h = setup();
    populateDraft(h);
    const before = draft(h);
    const search = h.get("chosen-search");
    const originalTile = h.document.querySelectorAll(".deck-tile").find(node => node.getAttribute("data-deck-id") === before.deckId);
    (focus === "search" ? search : originalTile).focus();
    h.run('appState.decks.push({ id: "discovered", cards: [...appState.decks[0].cards] })');
    h.rerender();
    const replacementTile = h.document.querySelectorAll(".deck-tile").find(node => node.getAttribute("data-deck-id") === before.deckId);
    assertCurrentFocus(h, focus === "search" ? search : replacementTile);
    if (focus === "deck") assert.notEqual(replacementTile, originalTile);
    assert.equal(h.get("chosen-search"), search);
    assert.deepEqual(draft(h), before);
    const tile = h.document.querySelectorAll(".deck-tile").find(node => node.getAttribute("data-deck-id") === "discovered");
    assert.ok(tile);
    await tile.emit("click");
    assert.deepEqual(draft(h), { ...before, deckId: "discovered", chosenCardIds: [], gallerySearch: "" });
  });
}

test("preserving metadata refresh updates labels, validation and bindings without replacing search", async () => {
  const h = setup();
  populateDraft(h);
  const search = h.get("chosen-search");
  search.value = "Moon";
  await search.emit("input");
  const before = draft(h);
  moveButton(h, "one", 1).focus();
  h.run('appState.decks[0] = { ...appState.decks[0], cards: appState.decks[0].cards.map(card => ({ ...card, name: card.id === "two" ? "Unique Moon Beacon refreshed" : card.name + " refreshed" })) }');
  h.rerender();
  assert.equal(h.get("chosen-search"), search);
  assert.equal(search.value, "Moon");
  assert.deepEqual(draft(h), before);
  assertCurrentFocus(h, moveButton(h, "one", 1));
  assert.match(moveButton(h, "one", 1).getAttribute("aria-label"), /The Sun refreshed/);
  assert.match(chosenButton(h, "two").getAttribute("aria-label"), /Unique Moon Beacon refreshed/);
  search.value = "Unique Moon Beacon";
  await search.emit("input");
  assert.equal(h.get("chosen-search"), search);
  assert.deepEqual(h.get("chosen-gallery").querySelectorAll("button").map(node => node.getAttribute("data-choose-card-id")), ["two"]);
  assert.match(chosenButton(h, "two").getAttribute("aria-label"), /Unique Moon Beacon refreshed/);
  assert.deepEqual(draft(h), { ...before, gallerySearch: "Unique Moon Beacon" });
  await moveButton(h, "one", 1).emit("click");
  assert.match(h.get("chosen-availability").textContent, /The Sun refreshed moved/);
  h.run('appState.decks[0].cards = appState.decks[0].cards.filter(card => card.id !== "one")');
  h.rerender();
  assert.equal(h.get("chosen-search"), search);
  assert.equal(h.get("start-draw").disabled, true);
  assert.deepEqual(draft(h).chosenCardIds, ["three", "two", "one"]);
});

test("repeated removals announce over-count and zero states without successful rejected feedback", async () => {
  const h = setup();
  populateDraft(h);
  await h.document.querySelectorAll(".count-btn")[0].emit("click");
  for (const [id, count] of [["three", 2], ["one", 1], ["two", 0]]) {
    chosenButton(h, id, true).focus();
    await chosenButton(h, id, true).emit("click");
    assert.match(h.get("chosen-availability").textContent, new RegExp(`removed\\. ${count} of 1 cards selected\\.`));
  }
  const search = h.get("chosen-search");
  search.value = "";
  await search.emit("input");
  await chosenButton(h, "one").emit("click");
  await chosenButton(h, "one").emit("click");
  assert.match(h.get("chosen-availability").textContent, /already selected/);
  await chosenButton(h, "two").emit("click");
  assert.match(h.get("chosen-availability").textContent, /Selection is full/);
  assert.doesNotMatch(h.get("chosen-availability").textContent, /moved to|removed\./);
});

test("conditional chosen step reuses the home transition with a reduced-motion override", async () => {
  const h = setup();
  await h.ready();
  await h.mode("choose").emit("click");
  assert.equal(h.get("home-step-chosen").classList.contains("home-step"), true);
  assert.equal(h.get("home-step-chosen").classList.contains("step-revealed"), true);
  const css = readFileSync(new URL("./design/styles.css", import.meta.url), "utf8");
  assert.match(css, /\.home-step\.step-revealed\s*\{\s*animation: stepReveal/);
  assert.match(css, /@media\s*\(prefers-reduced-motion: reduce\)\s*\{\s*\.home-step\.step-revealed\s*\{\s*animation: none;/);
});

test('bootstrap awaits the configured provider and never rewrites its raw history', async () => {
  const rows = [{ id: 'remote-style', createdAt: '2020-01-01T00:00:00.000Z', question: 'Provider', deckId: 'deck',
    cards: [{ name: 'Sun', opaque: true }], future: true }];
  const h = setup({ realPanel: true });
  h.run(`readingStorage.list = () => new Promise(resolve => { globalThis.finishList = () => resolve(${JSON.stringify(rows)}); });`);
  const booting = h.bindLifecycle();
  await Promise.resolve();
  assert.equal(h.run('appState.readings.length'), 0);
  h.run('finishList()');
  await booting;
  assert.equal(h.run('appState.readings[0].id'), 'remote-style');
  assert.equal(h.stored.has('card_reader_readings'), false);
});

test('a timestamp ID collision cannot overwrite a previous saved reading', async () => {
  const h = setup({ realPanel: true });
  await h.ready();
  await h.get('start-draw').emit('click');
  h.run(`globalThis.makeReading = createReadingFromDraft;
    createReadingFromDraft = (...args) => ({ ...makeReading(...args), id: 'collision' });`);
  const original = '[{"id":"collision","future":"keep"}]';
  h.stored.set('card_reader_readings', original);
  await h.get('save-reading').emit('click');
  assert.equal(h.stored.get('card_reader_readings'), original);
  assert.equal(h.run('window.location.pathname'), '/draw');
  assert.match(h.get('storage-feedback').textContent, /could not be saved/);
});

test('delayed provider save blocks duplicates/navigation and commits only after resolution', async () => {
  const h = setup({ realPanel: true });
  await h.bindLifecycle();
  await h.ready();
  await h.get('start-draw').emit('click');
  h.run(`globalThis.realProviderSave = readingStorage.save;
    globalThis.providerCalls = 0;
    readingStorage.save = reading => { providerCalls++; return new Promise((resolve, reject) => {
      globalThis.finishSave = () => realProviderSave(reading).then(resolve, reject);
    }); };`);
  const button = h.get('save-reading');
  const saving = button.emit('click');
  assert.equal(h.app.inert, true);
  assert.equal(h.run('appState.readings.length'), 0);
  assert.equal(h.stored.has('card_reader_readings'), false);
  await button.emit('click');
  h.run('navigate("/history")');
  assert.equal(h.run('window.location.pathname'), '/draw');
  h.run('window.location.pathname = "/history"');
  h.listeners.get('popstate')();
  assert.equal(h.run('window.location.pathname'), '/draw');
  assert.equal(h.run('providerCalls'), 1);
  h.run('renderCurrentRoute(true)');
  assert.equal(h.get('save-reading'), button);
  h.run('finishSave()');
  await saving;
  assert.equal(h.app.inert, false);
  assert.equal(h.run('appState.readings.length'), 1);
  assert.match(h.run('window.location.pathname'), /^\/reading\//);
});

test('delayed provider edit/delete rejection retains input and history; unknown legacy data survives retry', async () => {
  const original = { id: 'raw', createdAt: '2020-01-01T00:00:00.000Z', question: 'Raw', deckId: 'deck',
    cards: [{ id: 'one', name: 'Sun', unknownCard: { x: 1 } }], interpretation: 'old', future: { x: [1, 2] } };
  const rows = [original, { unrenderable: true }, null];
  const h = setup({ realPanel: true, storedReadings: JSON.stringify(rows) });
  await h.bindLifecycle();
  h.run('navigate("/reading/raw")');
  await h.get('edit-interpretation').emit('click');
  const field = h.get('saved-interpretation');
  field.value = 'new';
  await field.emit('input');
  h.run(`globalThis.realProviderSave = readingStorage.save;
    readingStorage.save = () => new Promise((resolve, reject) => { globalThis.failSave = () => reject(Error('offline provider')); });`);
  const editing = h.get('save-interpretation').emit('click');
  assert.equal(h.run('appState.readings[0].interpretation'), 'old');
  assert.equal(h.app.inert, true);
  h.run('failSave()');
  await editing;
  assert.equal(h.app.inert, false);
  assert.equal(h.get('saved-interpretation'), field);
  assert.equal(field.value, 'new');
  assert.equal(h.stored.get('card_reader_readings'), JSON.stringify(rows));
  h.run('readingStorage.save = realProviderSave');
  await h.get('save-interpretation').emit('click');
  const stored = JSON.parse(h.stored.get('card_reader_readings'));
  assert.deepEqual(stored[0], { ...original, interpretation: 'new', editTimestamps: stored[0].editTimestamps });
  assert.equal(stored[0].editTimestamps.length, 1);
  assert.deepEqual(stored.slice(1), rows.slice(1));
  h.run(`navigate('/history'); globalThis.realProviderRemove = readingStorage.remove;
    readingStorage.remove = () => new Promise((resolve, reject) => { globalThis.failRemove = () => reject(Error('offline provider')); });`);
  const button = h.document.querySelector('[data-delete-reading-id]');
  const deleting = button.emit('click', { stopPropagation() {} });
  assert.equal(h.run('appState.readings.length'), 1);
  assert.equal(h.app.inert, true);
  h.run('failRemove()');
  await deleting;
  assert.equal(h.app.inert, false);
  assert.equal(h.run('appState.readings.length'), 1);
  assert.deepEqual(JSON.parse(h.stored.get('card_reader_readings')), stored);
  assert.match(h.get('storage-feedback').textContent, /could not be deleted/);
  h.run('readingStorage.remove = realProviderRemove');
  await button.emit('click', { stopPropagation() {} });
  assert.deepEqual(JSON.parse(h.stored.get('card_reader_readings')), rows.slice(1));
});

test("hostile saved IDs remain inert in History and archive; History opens encoded real route", async () => {
  const h = setup();
  const id = '雪/?#%" onmouseover="alert(1)';
  h.run(`appState.readings = [{ id: ${JSON.stringify(id)}, deckId: "deck", question: "Question", createdAt: 1, cards: appState.decks[0].cards, interpretation: "" }]; navigate("/history");`);
  const item = h.document.querySelector("[data-reading-id]");
  assert.equal(item.getAttribute("data-reading-id"), id);
  assert.equal(h.document.querySelector("[onmouseover]"), undefined);
  assert.equal(h.document.querySelector("[data-delete-reading-id]").getAttribute("data-delete-reading-id"), id);
  await item.emit("click");
  assert.equal(h.calls.routes.at(-1), '/reading/' + encodeURIComponent(id));
  assert.equal(h.run("parseRoute(window.location.pathname).readingId"), id);
  let archiveMarkup;
  h.document.body.insertAdjacentHTML = (_position, markup) => { archiveMarkup = markup; throw new Error('captured insertion'); };
  assert.throws(() => h.run('openShareSheet({ kind: "archive" })'), /captured insertion/);
  assert.ok(archiveMarkup.includes(`data-archive-reading-id="${h.run(`escapeHtml(${JSON.stringify(id)})`)}"`));
  assert.ok(!archiveMarkup.includes(' onmouseover="alert(1)'));
});
