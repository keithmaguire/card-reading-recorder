import test from "node:test";
import assert from "node:assert/strict";
import { buildArchivePayload, buildReadingPayload, escapeHtml } from "./app-core.js";
import { buildSharePreviewMarkup, createShareContent } from "./app-share.js";

const image = "data:image/png;base64,aGVsbG8=";
const dangerous = `Étoile 🌟 <script>alert("x")</script> & 'quoted'`;
function reading() {
  return {
    id: "reading-1", createdAt: "2026-02-03T12:00:00Z", deckId: "tarot",
    question: dangerous, interpretation: `  ${dangerous}\n\nEnd.  `,
    cards: [
      { position: 1, name: dangerous, imagePath: "/one.png" },
      { position: 2, name: "Moon", imagePath: "/two.png" },
    ],
  };
}
function payload() {
  return buildReadingPayload(reading());
}
function unescapeHtml(value) {
  return value.replaceAll("&quot;", '"').replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}
function previewText(markup) {
  const match = markup.match(/<pre[^>]*>([\s\S]*?)<\/pre>/);
  assert.ok(match);
  return unescapeHtml(match[1]);
}
async function assertEmailMatches(content) {
  const markup = await buildSharePreviewMarkup("email", content);
  const email = await content.getEmail();
  assert.equal(previewText(markup), email.text);
  assert.equal(email.text, content.payload.textContent);
  const url = new URL(email.href);
  assert.equal(url.protocol, "mailto:");
  assert.equal(url.pathname, "");
  assert.deepEqual([...url.searchParams.keys()], ["subject", "body"]);
  assert.equal(url.searchParams.get("subject"), email.subject);
  assert.equal(url.searchParams.get("body"), email.text);
  assert.ok(markup.includes(`>${escapeHtml(email.subject)}</header>`));
  assert.doesNotMatch(markup, /<script>|<iframe/);
  return email;
}

test("reading Email preview and mailto preserve full Unicode text without image preparation", async () => {
  const content = createShareContent(payload(), {
    loadCardImageFile: () => { throw new Error("Email must not load files"); },
    canShareFiles: () => { throw new Error("Email must not check file capability"); },
  });
  await assertEmailMatches(content);
  const markup = await buildSharePreviewMarkup("email", content);
  assert.ok(markup.includes(escapeHtml(dangerous)));
  assert.match(markup, /<details/);
  assert.match(markup, /loading="lazy"/);
  assert.match(markup, /copy or save separately/);
  assert.match(markup, /save the image and attach it manually/);
});

test("archive long multiline Unicode and header/query injection preserve full body, safe subject", async () => {
  const archive = buildArchivePayload([reading()], ["reading-1"], { nowIso: "2026-02-03T12:00:00Z" });
  archive.emailSubject = `${dangerous}\r\nBcc: nobody@example.com&to=evil@example.com?subject=x#hash`;
  archive.textContent += `\r\n${dangerous} &body=oops?to=x#fragment + %`.repeat(10000);
  const content = createShareContent(archive);
  const email = await assertEmailMatches(content);
  assert.doesNotMatch(email.subject, /[\r\n]/);
  assert.ok(email.href.length > 100000);
  assert.equal((await content.getMessage()).files.length, 0);
});

test("missing and unsafe gallery URLs cannot become images or open/save links", async () => {
  for (const imagePath of [undefined, "", "javascript:alert(1)", "data:image/svg+xml,<svg/>", "file:///tmp/card.png", "blob:https://example.com/id", "java\nscript:alert(1)"]) {
    const p = payload();
    p.reading.cards.forEach((card) => { card.imagePath = imagePath; });
    const markup = await buildSharePreviewMarkup("email", createShareContent(p));
    assert.equal((markup.match(/Image unavailable\./g) || []).length, 2);
    assert.doesNotMatch(markup, /<img|target="_blank"| download/);
  }
});

test("gallery uses full sources in reading/card order, escapes labels, and handles no cards", async () => {
  const r = reading();
  r.cards[0].imagePath = '/full/one.png?x=1&y=2';
  r.cards[0].thumbnailPath = '/thumb/one.png';
  r.cards[1].imagePath = 'http://example.com/two.png';
  const other = { ...r, id: 'other', question: 'Second reading' };
  const excluded = { ...r, id: 'excluded', question: 'Excluded reading' };
  const p = buildArchivePayload([r, excluded, other], ['other', r.id]);
  const markup = await buildSharePreviewMarkup('email', createShareContent(p));
  assert.deepEqual([...markup.matchAll(/<img src="([^"]+)"/g)].map((m) => unescapeHtml(m[1])), [
    'https://card-reader.invalid/full/one.png?x=1&y=2', 'http://example.com/two.png',
    'https://card-reader.invalid/full/one.png?x=1&y=2', 'http://example.com/two.png',
  ]);
  assert.ok(markup.indexOf('Reading 1:') < markup.indexOf('Reading 2: Second reading'));
  assert.ok(markup.includes(escapeHtml(`1. ${dangerous}`)));
  assert.doesNotMatch(markup, /Excluded reading|\/thumb\//);
  assert.equal(buildArchivePayload([r], []), null);
  assert.match(await buildSharePreviewMarkup('email', createShareContent({ textContent: '' })), /No card images available/);
});

test("relative image sources resolve from app origin even on a saved-reading route", async () => {
  const previous = globalThis.location;
  try {
    globalThis.location = { origin: 'https://reader.test', href: 'https://reader.test/reading/saved' };
    const p = payload();
    p.reading.cards[0].imagePath = 'decks/full.png';
    const markup = await buildSharePreviewMarkup('email', createShareContent(p));
    assert.match(markup, /src="https:\/\/reader\.test\/decks\/full\.png"/);
    assert.doesNotMatch(markup, /\/reading\/decks\//);
  } finally {
    if (previous === undefined) delete globalThis.location;
    else globalThis.location = previous;
  }
});

test("supported messages preview exact text, actual files, image data and escaped names", async () => {
  const p = payload();
  p.shareTitle = dangerous;
  p.messageTextContent = `  ${dangerous}\n\nMessage only.  `;
  const files = p.reading.cards.map((card) => ({ name: `${card.name}.png` }));
  const content = createShareContent(p, {
    loadCardImageFile: async (card) => files[card.position - 1],
    canShareFiles: (loaded) => { assert.deepEqual(loaded, files); return true; },
    loadFileDataUrl: async () => image,
  });
  const markup = await buildSharePreviewMarkup("message", content);
  const message = await content.getMessage();
  assert.equal(previewText(markup), message.text);
  assert.equal(message.text, p.messageTextContent);
  assert.equal(message.title, p.shareTitle);
  assert.deepEqual(message.files, files);
  assert.deepEqual(message.attachments, files.map((file) => ({ name: file.name, dataUrl: image })));
  assert.ok(markup.includes(`>${escapeHtml(dangerous)}</header>`));
  assert.equal((markup.match(/<img /g) || []).length, 2);
  assert.ok(markup.includes(`alt="${escapeHtml(files[0].name)}"`));
  assert.ok(!markup.includes("<script>"));
  assert.ok(!markup.includes("text only"));
});

test("unsupported file sharing excludes files and attachments, with exact text fallback", async () => {
  let fileReads = 0;
  const p = payload();
  p.messageTextContent = "";
  const content = createShareContent(p, {
    loadCardImageFile: async () => ({ name: "card.png" }),
    loadFileDataUrl: async () => { fileReads++; return image; },
  });
  const message = await content.getMessage();
  assert.deepEqual(message.files, []);
  assert.deepEqual(message.attachments, []);
  assert.equal(fileReads, 0);
  const markup = await buildSharePreviewMarkup("message", content);
  assert.equal(previewText(markup), p.textContent);
  assert.match(markup, /No image attachments; sharing text only\./);
  assert.ok(!markup.includes("<img"));
});

test("partial file failures skip only failed files and preserve attachment order", async () => {
  const p = payload();
  p.reading.cards.push({ position: 3 }, { position: 4 });
  const first = { name: "first.png" };
  const last = { name: dangerous };
  const content = createShareContent(p, {
    loadCardImageFile: async (card) => {
      if (card.position === 2) throw new Error("fetch failed");
      return ({ 1: first, 4: last })[card.position] || null;
    },
    canShareFiles: () => true,
    loadFileDataUrl: async (file) => {
      if (file === last) throw new Error("file read failed");
      return image;
    },
  });
  const message = await content.getMessage();
  assert.deepEqual(message.files, [first, last]);
  assert.deepEqual(message.attachments, [{ name: first.name, dataUrl: image }, { name: last.name, dataUrl: "" }]);
  const markup = await buildSharePreviewMarkup("message", content);
  assert.equal((markup.match(/<img /g) || []).length, 1);
  assert.ok(markup.includes(`<figcaption>${escapeHtml(last.name)}</figcaption>`));
});

test("unsafe message image data never becomes a preview image", async () => {
  const content = createShareContent(payload(), {
    loadCardImageFile: async () => ({ name: 'x" onerror="alert(1)' }),
    canShareFiles: () => true,
    loadFileDataUrl: async () => 'data:image/svg+xml,<svg onload="alert(1)"/>',
  });
  const markup = await buildSharePreviewMarkup("message", content);
  assert.ok(!markup.includes("<img"));
  assert.ok(!markup.includes("<svg"));
  assert.match(markup, /x&quot; onerror=&quot;alert\(1\)/);
});

test("memoized promises prevent duplicate loads or content drift across preview and export", async () => {
  let emailLoads = 0;
  let cardLoads = 0;
  let fileLoads = 0;
  let capabilityChecks = 0;
  const p = payload();
  const content = createShareContent(p, {
    loadImageDataUrl: async () => { emailLoads++; return image; },
    loadCardImageFile: async (card) => { cardLoads++; return { name: `${card.position}.png` }; },
    loadFileDataUrl: async () => { fileLoads++; return image; },
    canShareFiles: () => { capabilityChecks++; return true; },
  });
  assert.equal(content.payload, p);
  assert.equal(emailLoads + cardLoads, 0, "preparation is lazy");
  const emailPromise = content.getEmail();
  const messagePromise = content.getMessage();
  assert.equal(emailPromise, content.getEmail());
  assert.equal(messagePromise, content.getMessage());
  const [emailMarkup, messageMarkup] = await Promise.all([
    buildSharePreviewMarkup("email", content), buildSharePreviewMarkup("message", content),
  ]);
  assert.equal(emailPromise, content.getEmail());
  assert.equal(messagePromise, content.getMessage());
  assert.equal(previewText(emailMarkup), (await emailPromise).text);
  assert.equal(previewText(messageMarkup), (await messagePromise).text);
  await buildSharePreviewMarkup("email", content);
  await buildSharePreviewMarkup("message", content);
  assert.deepEqual([emailLoads, cardLoads, fileLoads, capabilityChecks], [0, 2, 2, 1]);
});

test("text and JSON previews preserve exact payload strings without preparation", async () => {
  const p = { textContent: `  ${dangerous}\r\n\n  `, jsonContent: JSON.stringify({ question: dangerous }, null, 2) };
  const content = createShareContent(p, {
    loadCardImageFile: () => { throw new Error("must not load"); },
  });
  for (const mode of ["save-text", "copy", "other"]) {
    assert.equal(previewText(await buildSharePreviewMarkup(mode, content)), p.textContent);
  }
  assert.equal(previewText(await buildSharePreviewMarkup("save-json", content)), p.jsonContent);
  const message = await content.getMessage();
  assert.equal(message.title, "Reading");
  assert.equal(message.text, p.textContent);
  assert.equal((await createShareContent({}).getMessage()).text, "");
});

test("empty or failed capabilities never advertise file attachments", async () => {
  for (const options of [
    { canShareFiles: () => { throw new Error("should not be called"); } },
    { loadCardImageFile: async () => ({ name: "card.png" }), canShareFiles: () => { throw new Error("not supported"); } },
  ]) {
    const content = createShareContent(payload(), options);
    assert.deepEqual((await content.getMessage()).attachments, []);
    assert.match(await buildSharePreviewMarkup("message", content), /No image attachments; sharing text only\./);
  }
});
