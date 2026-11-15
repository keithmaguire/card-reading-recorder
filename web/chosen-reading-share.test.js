import test from "node:test";
import assert from "node:assert/strict";
import { buildArchivePayload, buildReadingPayload, createReadingFromDraft } from "./app-core.js";
import { buildSharePreviewMarkup, createShareContent } from "./app-share.js";

const createdAt = "2026-03-18T10:15:00.000Z";
const exportedAt = "2026-03-19T12:30:00.000Z";
const expectedCards = [
  { id: "star", name: "The Star", filename: "star.png", imagePath: "/cards/star.png", position: 1 },
  { id: "fool", name: "The Fool", filename: "fool.png", imagePath: "/cards/fool.png", position: 2 },
  { id: "moon", name: "The Moon", filename: "moon.png", imagePath: "/cards/moon.png", position: 3 },
];
const readingKeys = ["id", "createdAt", "question", "deckId", "deckLabel", "cardCount", "cards", "interpretation"];
const cardKeys = ["id", "name", "filename", "imagePath", "position"];
const singleText = [
  "Question:", "What have I chosen from random beginnings?", "", "Deck:", "Sky Deck", "",
  "Cards (3):", "- 1. The Star", "- 2. The Fool", "- 3. The Moon",
  "Interpretation:", "A chosen direction can begin with a random thought.", "", "Created:", createdAt,
].join("\n");
const legacy = {
  id: "legacy-1", createdAt: "2025-01-02T09:00:00.000Z", question: "An earlier question",
  deckId: "old", cards: [{ position: 1, name: "Sun", imagePath: "/old/sun.png" }],
  interpretation: "An earlier answer.",
};

// Use fixture dates in the process timezone, including zones that change the calendar day.
function localFixtureParts(iso) {
  const date = new Date(iso);
  const [year, month, day, hour, minute] = [date.getFullYear(), date.getMonth() + 1,
    date.getDate(), date.getHours(), date.getMinutes()].map((part) => String(part).padStart(2, "0"));
  return { date: `${year}-${month}-${day}`, stamp: `${year}${month}${day}-${hour}${minute}` };
}

const readingDate = localFixtureParts(createdAt).date;
const archiveDate = localFixtureParts(exportedAt);
const singleBase = `reading-${readingDate}-sky-deck-what-have-i-chosen-from-random-begin`;
const singleMetadata = {
  shareTitle: `Reading - ${readingDate} - Sky Deck`,
  emailSubject: `Reading - ${readingDate} - Sky Deck`,
  textFilename: `${singleBase}.txt`, jsonFilename: `${singleBase}.json`, emailFilename: `${singleBase}.eml`,
};
const archiveMetadata = {
  shareTitle: `Reading Archive - ${archiveDate.date}`,
  emailSubject: `Reading Archive - ${archiveDate.date}`,
  textFilename: `reading-archive-${archiveDate.stamp}.txt`,
  jsonFilename: `reading-archive-${archiveDate.stamp}.json`,
  emailFilename: `reading-archive-${archiveDate.stamp}.eml`,
};

function assertMetadata(payload, expected) {
  for (const [key, value] of Object.entries(expected)) assert.equal(payload[key], value, key);
}

function chosenSnapshot() {
  // Original selection was Fool, Moon, Star; final draft positions reflect the user's reorder.
  return createReadingFromDraft({
    question: "  What have I chosen from random beginnings?  ", deckId: "sky", cardCount: 3,
    interpretationText: "A chosen direction can begin with a random thought.",
    selectionMode: "choose", chosenCardIds: ["star", "fool", "moon"], gallerySearch: "draft-only-search",
    source: "draft-only-source",
    drawnCards: expectedCards.map((card) => ({ ...card, selectionMode: "choose", source: "gallery" })),
  }, () => "Sky Deck", createdAt);
}

function expectedReading(id) {
  return {
    id, createdAt, question: "What have I chosen from random beginnings?", deckId: "sky", deckLabel: "Sky Deck",
    cardCount: 3, cards: expectedCards, interpretation: "A chosen direction can begin with a random thought.",
  };
}

function keys(value, expected) {
  assert.deepEqual(Object.keys(value).sort(), [...expected].sort());
}

function assertSnapshot(reading) {
  keys(reading, readingKeys);
  reading.cards.forEach((card) => keys(card, cardKeys));
  assert.deepEqual(reading, expectedReading(reading.id));
}

function decodeHtml(text) {
  return text.replaceAll("&quot;", '"').replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

function previewText(markup) {
  const match = markup.match(/<pre[^>]*>([\s\S]*?)<\/pre>/);
  assert.ok(match);
  return decodeHtml(match[1]);
}

function previewEmail(markup) {
  const match = markup.match(/srcdoc="([^"]*)"/);
  assert.ok(match);
  return decodeHtml(match[1]);
}

function previewHeader(markup) {
  const match = markup.match(/<header class="share-preview-header">([^<]*)<\/header>/);
  assert.ok(match);
  return decodeHtml(match[1]);
}

function mimeSubject(eml) {
  const match = eml.match(/^Subject: =\?UTF-8\?B\?([^?]+)\?=$/m);
  assert.ok(match);
  return Buffer.from(match[1], "base64").toString("utf8");
}

function mimeBody(eml, type) {
  const part = eml.split("--card-reader-boundary\r\n").find((value) => value.startsWith(`Content-Type: ${type};`));
  assert.ok(part);
  return Buffer.from(part.split("\r\n\r\n")[1], "base64").toString("utf8");
}

// Control completion order without timers: every request must start before any resolves.
function reverseLoader(expectedKeys, values) {
  const pending = [];
  let allStarted;
  const started = new Promise((resolve) => { allStarted = resolve; });
  return {
    load(key) {
      return new Promise((resolve) => {
        pending.push({ key, resolve });
        if (pending.length === expectedKeys.length) allStarted();
      });
    },
    async finish() {
      await started;
      assert.deepEqual(pending.map(({ key }) => key), expectedKeys);
      for (const { key, resolve } of [...pending].reverse()) resolve(values.get(key));
    },
  };
}

test("reordered chosen draft snapshots and single exports retain the exact mode-neutral schema", () => {
  const reading = chosenSnapshot();
  assert.match(reading.id, /^r-\d+$/);
  assertSnapshot(reading);
  const payload = buildReadingPayload(reading, { origin: "https://example.test" });
  keys(payload, ["shareTitle", "emailSubject", "textFilename", "jsonFilename", "emailFilename",
    "textContent", "messageTextContent", "jsonContent", "reading"]);
  assertMetadata(payload, singleMetadata);
  const expectedJson = {
    version: "1.0", reading: expectedReading(reading.id), cardImages: [
      { position: 1, name: "The Star", imageUrl: "https://example.test/cards/star.png" },
      { position: 2, name: "The Fool", imageUrl: "https://example.test/cards/fool.png" },
      { position: 3, name: "The Moon", imageUrl: "https://example.test/cards/moon.png" },
    ],
  };
  const json = JSON.parse(payload.jsonContent);
  keys(json, ["version", "reading", "cardImages"]);
  assertSnapshot(json.reading);
  json.cardImages.forEach((card) => keys(card, ["position", "name", "imageUrl"]));
  assert.deepEqual(json, expectedJson);
  assert.equal(payload.jsonContent, JSON.stringify(expectedJson, null, 2));
  assert.equal(payload.textContent, singleText);
  assert.equal(payload.messageTextContent, singleText);
});

test("prepared single shares preserve reordered heading/image and file associations despite reverse loads", { timeout: 5000 }, async () => {
  const reading = chosenSnapshot();
  const payload = buildReadingPayload(reading, { origin: "https://example.test" });
  const images = ["data:image/png;base64,c3Rhcg==", "data:image/png;base64,Zm9vbA==", "data:image/png;base64,bW9vbg=="];
  const files = [{ name: "star.png" }, { name: "fool.png" }, { name: "moon.png" }];
  const imageLoader = reverseLoader(["/cards/star.png", "/cards/fool.png", "/cards/moon.png"],
    new Map([["/cards/star.png", images[0]], ["/cards/fool.png", images[1]], ["/cards/moon.png", images[2]]]));
  const cardLoader = reverseLoader(["star", "fool", "moon"],
    new Map([["star", files[0]], ["fool", files[1]], ["moon", files[2]]]));
  const fileLoader = reverseLoader(files, new Map(files.map((file, index) => [file, images[index]])));
  const content = createShareContent(payload, {
    loadImageDataUrl: imageLoader.load,
    loadCardImageFile: (card) => cardLoader.load(card.id),
    canShareFiles: (loaded) => { assert.deepEqual(loaded, files); return true; },
    loadFileDataUrl: fileLoader.load,
  });
  const emailPromise = content.getEmail();
  const messagePromise = content.getMessage();
  await Promise.all([imageLoader.finish(), cardLoader.finish()]);
  await fileLoader.finish();
  const email = await emailPromise;
  const message = await messagePromise;
  const headingsAndImages = (html) => [...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>\s*<img src="([^"]+)" alt="([^"]+)"/g)]
    .map((match) => match.slice(1));
  const expectedAssociations = [
    ["1. The Star", images[0], "The Star"],
    ["2. The Fool", images[1], "The Fool"],
    ["3. The Moon", images[2], "The Moon"],
  ];
  assert.deepEqual(headingsAndImages(email.html), expectedAssociations);
  assert.deepEqual(headingsAndImages(mimeBody(email.eml, "text/html")), expectedAssociations);
  assert.equal(email.text, singleText);
  assert.equal(mimeBody(email.eml, "text/plain"), singleText);
  assert.ok(email.html.includes("What have I chosen from random beginnings?"));
  assert.ok(email.html.includes("A chosen direction can begin with a random thought."));
  assert.doesNotMatch(email.html, /selectionMode|chosenCardIds|gallerySearch|draft-only|Selection mode:|Source:/i);
  assert.equal(email.subject, singleMetadata.emailSubject);
  assert.equal(email.filename, singleMetadata.emailFilename);
  assert.equal(mimeSubject(email.eml), singleMetadata.emailSubject);
  assert.equal(message.title, singleMetadata.shareTitle);
  assert.equal(message.text, singleText);
  assert.deepEqual(message.files, files);
  message.files.forEach((file, index) => assert.equal(file, files[index]));
  assert.deepEqual(message.attachments, [
    { name: "star.png", dataUrl: images[0] }, { name: "fool.png", dataUrl: images[1] }, { name: "moon.png", dataUrl: images[2] },
  ]);
  const emailMarkup = await buildSharePreviewMarkup("email", content);
  assert.equal(previewHeader(emailMarkup), singleMetadata.emailSubject);
  const emailPreview = previewEmail(emailMarkup);
  assert.deepEqual(headingsAndImages(emailPreview), expectedAssociations);
  assert.equal(emailPreview, mimeBody(email.eml, "text/html"));
  const messagePreview = await buildSharePreviewMarkup("message", content);
  assert.equal(previewHeader(messagePreview), singleMetadata.shareTitle);
  assert.equal(previewText(messagePreview), singleText);
  assert.deepEqual([...messagePreview.matchAll(/<img src="([^"]+)" alt="([^"]+)"/g)].map((match) => match.slice(1)), [
    [images[0], "star.png"], [images[1], "fool.png"], [images[2], "moon.png"],
  ]);
  assert.equal(previewText(await buildSharePreviewMarkup("save-text", content)), singleText);
  const expectedJson = {
    version: "1.0", reading: expectedReading(reading.id), cardImages: [
      { position: 1, name: "The Star", imageUrl: "https://example.test/cards/star.png" },
      { position: 2, name: "The Fool", imageUrl: "https://example.test/cards/fool.png" },
      { position: 3, name: "The Moon", imageUrl: "https://example.test/cards/moon.png" },
    ],
  };
  assert.equal(previewText(await buildSharePreviewMarkup("save-json", content)), JSON.stringify(expectedJson, null, 2));
});

for (const includeLegacy of [false, true]) {
  test(`${includeLegacy ? "multi" : "single"}-reading archive preserves schemas and order through prepared shares`, async () => {
    const reading = chosenSnapshot();
    const excluded = { ...legacy, id: "excluded", question: "Do not export" };
    // Selection ID order differs from input order; the archive must retain input order.
    const payload = buildArchivePayload([reading, excluded, legacy],
      includeLegacy ? [legacy.id, reading.id] : [reading.id], {
        nowIso: exportedAt, deckLabelResolver: (id) => id === "old" ? "Old Deck" : id,
      });
    keys(payload, ["shareTitle", "emailSubject", "textFilename", "jsonFilename", "emailFilename", "textContent", "jsonContent"]);
    assertMetadata(payload, archiveMetadata);
    const expectedText = [
      "Reading Archive", `Total Readings: ${includeLegacy ? 2 : 1}`, `Exported: ${exportedAt}`, "",
      "---", "Reading 1", `Date: ${createdAt}`, "Deck: Sky Deck",
      "Question: What have I chosen from random beginnings?", "Cards: The Star, The Fool, The Moon",
      "Interpretation:", "A chosen direction can begin with a random thought.", "",
      ...(includeLegacy ? [
        "---", "Reading 2", "Date: 2025-01-02T09:00:00.000Z", "Deck: Old Deck",
        "Question: An earlier question", "Cards: Sun", "Interpretation:", "An earlier answer.", "",
      ] : []),
    ].join("\n");
    const expectedJson = {
      version: "1.0", exportedAt, totalReadings: includeLegacy ? 2 : 1,
      readings: includeLegacy ? [expectedReading(reading.id), legacy] : [expectedReading(reading.id)],
    };
    assert.equal(payload.textContent, expectedText);
    assert.equal(payload.jsonContent, JSON.stringify(expectedJson, null, 2));
    const json = JSON.parse(payload.jsonContent);
    keys(json, ["version", "exportedAt", "totalReadings", "readings"]);
    assertSnapshot(json.readings[0]);
    if (includeLegacy) {
      keys(json.readings[1], ["id", "createdAt", "question", "deckId", "cards", "interpretation"]);
      keys(json.readings[1].cards[0], ["position", "name", "imagePath"]);
      assert.deepEqual(json.readings[1], legacy);
    }
    let imageLoads = 0;
    let cardLoads = 0;
    const content = createShareContent(payload, {
      loadImageDataUrl: async () => { imageLoads++; return ""; },
      loadCardImageFile: async () => { cardLoads++; return null; },
    });
    const email = await content.getEmail();
    assert.equal(email.subject, archiveMetadata.emailSubject);
    assert.equal(email.filename, archiveMetadata.emailFilename);
    assert.equal(mimeSubject(email.eml), archiveMetadata.emailSubject);
    assert.equal(email.text, expectedText);
    assert.equal(mimeBody(email.eml, "text/plain"), expectedText);
    assert.equal(previewText(mimeBody(email.eml, "text/html")), expectedText);
    const emailMarkup = await buildSharePreviewMarkup("email", content);
    assert.equal(previewHeader(emailMarkup), archiveMetadata.emailSubject);
    assert.equal(previewText(previewEmail(emailMarkup)), expectedText);
    const message = await content.getMessage();
    assert.equal(message.title, archiveMetadata.shareTitle);
    assert.equal(message.text, expectedText);
    assert.deepEqual(message.files, []);
    assert.deepEqual(message.attachments, []);
    assert.deepEqual([imageLoads, cardLoads], [0, 0]);
    for (const mode of ["message", "save-text"]) {
      const markup = await buildSharePreviewMarkup(mode, content);
      if (mode === "message") assert.equal(previewHeader(markup), archiveMetadata.shareTitle);
      assert.equal(previewText(markup), expectedText);
    }
    assert.equal(previewText(await buildSharePreviewMarkup("save-json", content)), JSON.stringify(expectedJson, null, 2));
  });
}
