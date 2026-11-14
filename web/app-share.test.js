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
function previewSource(markup) {
  const match = markup.match(/srcdoc="([^"]*)"/);
  assert.ok(match);
  return unescapeHtml(match[1]);
}
function previewText(markup) {
  const match = markup.match(/<pre[^>]*>([\s\S]*?)<\/pre>/);
  assert.ok(match);
  return unescapeHtml(match[1]);
}
function mimeBody(eml, type) {
  const part = eml.split("--card-reader-boundary\r\n").find((part) => part.startsWith(`Content-Type: ${type};`));
  assert.ok(part);
  const body = part.split("\r\n\r\n")[1].split("--card-reader-boundary--")[0];
  return Buffer.from(body, "base64").toString("utf8");
}
async function assertEmailMatches(content) {
  const markup = await buildSharePreviewMarkup("email", content);
  const email = await content.getEmail();
  assert.equal(previewSource(markup), email.html);
  assert.equal(mimeBody(email.eml, "text/html"), previewSource(markup));
  assert.equal(mimeBody(email.eml, "text/plain"), content.payload.textContent);
  assert.equal(email.text, content.payload.textContent);
  const encodedSubject = email.eml.match(/Subject: =\?UTF-8\?B\?([^?]+)\?=/)[1];
  assert.equal(Buffer.from(encodedSubject, "base64").toString("utf8"), email.subject);
  assert.ok(markup.includes(`>${escapeHtml(email.subject)}</header>`));
  assert.match(markup, /sandbox=""/);
  return email;
}

test("reading preview and MIME contain identical HTML and exact Unicode text", async () => {
  const content = createShareContent(payload(), {
    loadImageDataUrl: async () => image,
    deckLabelResolver: () => dangerous,
  });
  const email = await assertEmailMatches(content);
  assert.ok(email.html.includes(`src="${image}"`));
  assert.ok(email.html.includes(escapeHtml(dangerous)));
  assert.ok(email.html.includes(`<strong>Deck:</strong> ${escapeHtml(dangerous)}`));
  assert.ok(email.html.includes(escapeHtml(content.payload.reading.interpretation)));
  assert.ok(!email.html.includes("<script>"));
  assert.match(email.html, /background:#fffaf4/);
  assert.match(email.html, /max-width:320px/);
});

test("archive preserves exact escaped content and uses identical MIME and preview", async () => {
  const archive = buildArchivePayload([reading()], ["reading-1"], { nowIso: "2026-02-03T12:00:00Z" });
  archive.emailSubject = `${dangerous}\r\nBcc: nobody@example.com`;
  archive.emailFilename = '../Draft <bad> É.eml';
  const content = createShareContent(archive);
  const email = await assertEmailMatches(content);
  assert.equal(previewText(email.html), archive.textContent);
  assert.equal(email.filename, "..-draft-bad-.eml");
  assert.ok(!email.eml.includes("\r\nBcc:"));
  assert.equal((await content.getMessage()).files.length, 0);
});

test("missing, failed, and unsafe email images gracefully use original fallback", async () => {
  for (const loadImageDataUrl of [
    undefined,
    async () => { throw new Error("offline"); },
    async () => 'javascript:alert(1)',
    async () => 'data:image/svg+xml,<svg onload="alert(1)"/>',
    async () => `${image}" onerror="alert(1)`,
    async () => "https://example.com/image.png",
  ]) {
    const email = await assertEmailMatches(createShareContent(payload(), { loadImageDataUrl }));
    assert.equal((email.html.match(/Image unavailable\./g) || []).length, 2);
    assert.ok(!email.html.includes("<img"));
  }
});

test("email fallback interpretation, explicit deck label, and default filename", async () => {
  const p = payload();
  p.reading.interpretation = "";
  p.reading.deckLabel = "Chosen & Deck";
  p.emailFilename = "";
  p.emailSubject = "A Reading";
  const email = await createShareContent(p, {
    deckLabelResolver: () => { throw new Error("must use explicit label"); },
  }).getEmail();
  assert.match(email.html, /\(none\)/);
  assert.match(email.html, /Chosen &amp; Deck/);
  assert.equal(email.filename, "a-reading.eml");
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
  assert.equal(previewSource(emailMarkup), (await emailPromise).html);
  assert.equal(previewText(messageMarkup), (await messagePromise).text);
  await buildSharePreviewMarkup("email", content);
  await buildSharePreviewMarkup("message", content);
  assert.deepEqual([emailLoads, cardLoads, fileLoads, capabilityChecks], [2, 2, 2, 1]);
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
