import test from 'node:test';
import assert from 'node:assert/strict';
import { draftSnapshot, validateDraft, createDraftWriter } from './unfinished-draft.js';
import { createReadingStorage } from './reading-storage.js';
import { MAX_INTERPRETATION_LENGTH, copyCardNames } from './draft-card-names.js';
import { cp, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const card = { id: 'a', name: 'A', filename: 'a.jpg', imagePath: '/decks/d/a.jpg', position: 1 };
const decks = [{ id: 'd', cards: [card] }];
const draft = () => ({ question: 'Q', deckId: 'd', cardCount: 1, selectionMode: 'choose', chosenCardIds: ['a'], gallerySearch: '', drawnCards: [card], revealed: { 0: true }, interpretationText: 'Edited', interpretationDirty: true });
test('allowlist excludes authority and validates chosen draw order and content', () => {
  const snap = draftSnapshot({ ...draft(), pendingStart: {}, viewer: {}, startedReadingIdentity: 'evil' }, 'practice', 'draw');
  assert.equal('viewer' in snap, false);
  assert.equal(validateDraft(snap, decks).snapshot.interpretationText, 'Edited');
  for (const change of [{ version: 2 }, { cardCount: 8 }, { revealed: { 1: true } }, { chosenCardIds: [] }, { drawnCards: [] }, { origin: 'other' }, { interpretationDirty: 'true' }, { drawnCards: [{ ...card, imagePath: 'javascript:alert(1)' }] }]) {
    assert.equal(validateDraft({ ...snap, ...change }, decks), null);
  }
  assert.equal(validateDraft(null, decks), null);
  const unavailable = validateDraft(snap, []);
  assert.equal(unavailable.unavailable, true);
  assert.equal(unavailable.snapshot.question, 'Q');
  assert.equal(unavailable.snapshot.stage, 'setup');
  assert.deepEqual(unavailable.snapshot.drawnCards, []);
});
test('total interpretation cap is independent of optional provenance and keeps other field bounds', () => {
  const body = '\r\n雪𝄞\r'.padEnd(100000, 'x');
  const value = draft();
  value.interpretationText = body;
  value.cardNamesPrefix = null;
  const copied = copyCardNames(value);
  const snap = draftSnapshot({ ...value, interpretationText: copied.text, cardNamesPrefix: copied.prefix }, 'ordinary', 'draw');
  assert.equal(validateDraft(snap, decks).snapshot.interpretationText, copied.prefix + body);
  const legacy = { ...snap }; delete legacy.cardNamesPrefix;
  assert.equal(validateDraft(legacy, decks).snapshot.interpretationText, copied.text);
  const atCap = (copied.prefix + '😀\r\n').padEnd(MAX_INTERPRETATION_LENGTH, 'x');
  for (const cardNamesPrefix of [undefined, copied.prefix, null, {}, 'x'.repeat(MAX_INTERPRETATION_LENGTH + 1), copied.prefix + 'x', copied.prefix.slice(1)]) {
    const candidate = { ...snap, interpretationText: atCap, cardNamesPrefix };
    if (cardNamesPrefix === undefined) delete candidate.cardNamesPrefix;
    assert.equal(validateDraft(candidate, decks).snapshot.interpretationText, atCap);
    assert.equal(validateDraft({ ...candidate, interpretationText: atCap + 'x' }, decks), null);
  }
  assert.equal(validateDraft({ ...snap, interpretationText: body + 'x', cardNamesPrefix: body }, decks).snapshot.cardNamesPrefix, null);
  for (const key of ['question', 'gallerySearch', 'deckId']) {
    assert.equal(validateDraft({ ...snap, [key]: 'x'.repeat(100001) }, decks), null);
  }
  assert.equal(validateDraft({ ...snap, drawnCards: [{ ...card, name: 'x'.repeat(100001) }] }, decks), null);
  // Invalid optional provenance still does not discard an ordinary supported body.
  assert.equal(validateDraft({ ...snap, interpretationText: body, cardNamesPrefix: {} }, decks).snapshot.interpretationText, body);
});

// Import the unchanged production module graph with each deployment's generated
// config. No URL-policy stubs or source stripping: ROOT_DECK_IDS gates root aliases.
for (const base of ['/', '/card-reading-recorder/']) {
  test(`actual deployment modules validate local draft paths at ${base}`, async (t) => {
    const directory = await mkdtemp(join(tmpdir(), 'draft-deployment-'));
    t.after(() => rm(directory, { recursive: true, force: true }));
    await writeFile(join(directory, 'package.json'), '{"type":"module"}');
    for (const file of ['unfinished-draft.js', 'draft-card-names.js', 'app-core.js', 'saved-interpretation.js', 'deployment.js']) {
      await cp(new URL(file, import.meta.url), join(directory, file));
    }
    await writeFile(join(directory, 'deployment-config.js'), `export const BASE = ${JSON.stringify(base)}; export const ROOT_DECK_IDS = ['d'];`);
    const { validateDraft: validate } = await import(pathToFileURL(join(directory, 'unfinished-draft.js')));
    const { resourceUrl } = await import(pathToFileURL(join(directory, 'deployment.js')));
    const current = { ...card, imagePath: resourceUrl('decks/d/a.jpg') };
    const catalog = [{ id: 'd', cards: [current] }];
    for (const selectionMode of ['choose', 'random']) {
      for (const imagePath of [current.imagePath, card.imagePath]) {
        const snap = draftSnapshot({ ...draft(), selectionMode, drawnCards: [{ ...card, imagePath }] }, 'ordinary', 'draw');
        const copy = copyCardNames(snap);
        snap.interpretationText = copy.text;
        snap.cardNamesPrefix = copy.prefix;
        const original = JSON.stringify(snap);
        const result = validate(snap, catalog);
        assert.ok(result, imagePath);
        assert.deepEqual(result.snapshot, snap);
        assert.equal(JSON.stringify(snap), original, 'validation does not rewrite stored paths/text');
        assert.equal(result.unavailable, false);
        const unavailable = validate(snap, []);
        assert.equal(unavailable.unavailable, true);
        assert.equal(unavailable.snapshot.interpretationText, snap.interpretationText);
        assert.equal(unavailable.snapshot.stage, 'setup');
      }
    }
    // Compare every raw/encoded root/deployed spelling in both directions.
    for (const spellings of [
      ['Snow 雪.jpg', 'Snow%20%E9%9B%AA.jpg', 'Snow%20%e9%9b%aa.jpg'],
      ['Az~.jpg', '%41z%7e.jpg', 'A%7A%7E.jpg'],
      ['literal%2520%25E9.jpg', 'literal%2520%25%45%39.jpg'],
    ]) {
      const paths = [...new Set(spellings.flatMap((name) => [
        `/decks/d/${name}`, resourceUrl(`decks/d/${name}`),
      ]))];
      for (const knownPath of paths) {
        const known = { ...current, imagePath: knownPath };
        const knownDecks = [{ id: 'd', cards: [known] }];
        for (const imagePath of paths) {
          const candidate = draftSnapshot({ ...draft(), drawnCards: [{ ...card, imagePath }] }, 'ordinary', 'draw');
          const original = JSON.stringify(candidate);
          const result = validate(candidate, knownDecks);
          assert.ok(result, `${knownPath} matches ${imagePath}`);
          assert.equal(result.snapshot.drawnCards[0].imagePath, imagePath);
          assert.equal(JSON.stringify(candidate), original);
          assert.equal(known.imagePath, knownPath);
        }
      }
    }
    // A literal percent escape is not the character it would decode to twice.
    for (const [once, twice] of [['Snow%20%E9%9B%AA.jpg', 'Snow%2520%25E9%259B%25AA.jpg'], ['Az~.jpg', '%2541z%257e.jpg']]) {
      for (const [knownName, storedName] of [[once, twice], [twice, once]]) {
        const known = { ...current, imagePath: resourceUrl(`decks/d/${knownName}`) };
        const candidate = draftSnapshot({ ...draft(), drawnCards: [{ ...card, imagePath: `/decks/d/${storedName}` }] }, 'ordinary', 'draw');
        assert.equal(validate(candidate, [{ id: 'd', cards: [known] }]), null, 'do not overdecode');
      }
    }
    const snap = draftSnapshot({ ...draft(), drawnCards: [current] }, 'ordinary', 'draw');
    for (const change of [{ id: 'other' }, { filename: 'other.jpg' }, { imagePath: resourceUrl('decks/d/other.jpg') }]) {
      assert.equal(validate({ ...snap, drawnCards: [{ ...current, ...change }] }, catalog), null);
    }
    const badPaths = [
      'https://evil.invalid/decks/d/a.jpg', 'javascript:alert(1)', '//evil.invalid/decks/d/a.jpg',
      'decks/d/a.jpg', '/another-repo/decks/d/a.jpg', '/decks/d/../a.jpg',
      resourceUrl('decks/d/%2e%2e/a.jpg'), resourceUrl('decks/d/%2fa.jpg'),
      resourceUrl('decks/d/%5ca.jpg'), resourceUrl('decks/d/./a.jpg'),
      resourceUrl('decks/d/a.jpg?x'), resourceUrl('decks/d/a.jpg#x'),
      resourceUrl('decks/d/%00a.jpg'), resourceUrl('decks/d/%zz.jpg'),
      resourceUrl('decks/d/\\\\a.jpg'),
    ];
    if (base !== '/') badPaths.push('/decks/not-published/a.jpg');
    for (const imagePath of badPaths) {
      const bad = { ...current, imagePath };
      const candidate = { ...snap, drawnCards: [bad] };
      assert.equal(validate(candidate, catalog), null, imagePath);
      assert.equal(validate(candidate, []), null, `unavailable: ${imagePath}`);
      assert.equal(validate(candidate, [{ id: 'd', cards: [bad] }]), null, `matching catalog cannot authorize: ${imagePath}`);
    }
  });
}

test('debounce coalesces snapshots, flush writes latest, cancellation prevents resurrection', () => {
  const callbacks = new Map(); let id = 0; const writes = [];
  const timers = { setTimeout(fn) { callbacks.set(++id, fn); return id; }, clearTimeout(key) { callbacks.delete(key); } };
  const writer = createDraftWriter((value) => { writes.push(value); return { ok: true }; }, timers);
  writer.schedule({ text: 'one' }); writer.schedule({ text: 'two' });
  assert.equal(callbacks.size, 1); writer.flush();
  assert.deepEqual(writes, [{ text: 'two' }]); assert.equal(callbacks.size, 0);
  writer.schedule({ text: 'abandoned' }); writer.cancel(); writer.flush();
  assert.equal(writes.length, 1);
});
test('guarded draft operations remain independent of unreadable-history gate', () => {
  const data = new Map([['card_reader_readings', '{']]);
  const storage = createReadingStorage(() => ({ getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) }));
  assert.deepEqual(storage.load().errors, []); // Malformed history is not a draft concern.
  assert.equal(storage.saveDraft({ version: 1 }).ok, true);
  assert.equal(storage.loadDraft().value.version, 1);
  assert.equal(storage.clearDraft().ok, true);
  assert.equal(storage.loadDraft().value, null);
  const blocked = createReadingStorage(() => { throw Error('blocked'); });
  assert.equal(blocked.loadDraft().ok, false);
  assert.equal(blocked.saveDraft({}).ok, false);
  assert.equal(blocked.clearDraft().ok, false);
});
