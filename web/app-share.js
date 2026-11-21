import { escapeHtml } from "./app-core.js";

// Restrict inline Message previews to inert raster images, not SVG or arbitrary URLs.
function safeImageDataUrl(value) {
  return typeof value === "string" && /^data:image\/(?:png|jpeg|gif|webp|avif|bmp|x-icon);base64,[a-z0-9+/]*={0,2}$/i.test(value)
    ? value : "";
}

// HTML parsing normalizes literal CR before entity expansion. Encode it in both
// document content and the outer srcdoc attribute, without changing other formats.
function escapeHtmlFile(value) {
  return escapeHtml(value).replace(/\r/g, "&#13;");
}

/** Decode only already MIME-gated inline rasters; release the detached image. */
export async function decodeHtmlImage(dataUrl) {
  let image;
  try {
    image = new Image();
    image.src = dataUrl;
    await image.decode();
    return image.naturalWidth > 0 && image.naturalHeight > 0;
  } catch (_) {
    return false;
  } finally {
    image?.removeAttribute("src");
  }
}

async function attempt(load, fallback) {
  try {
    return await load();
  } catch (_) {
    return fallback;
  }
}

/** Prepare formats independently; Email never waits for images or platform capabilities. */
export function createShareContent(payload, options = {}) {
  const {
    loadCardImageFile = async () => null,
    loadFileDataUrl = async () => "",
    canShareFiles = () => false,
    decodeImage = decodeHtmlImage,
  } = options;
  let email;
  let messagePromise;
  let htmlPromise;

  function getHtml() {
    return htmlPromise ??= (async () => {
      const readings = payload.reading ? [payload.reading] : payload.readings || [];
      // Archive JSON already carries the export timestamp; consume it without
      // changing saved schemas or the established Text/Email payloads.
      const exportedAt = await attempt(async () => JSON.parse(payload.jsonContent || "{}").exportedAt || "", "");
      const groups = await Promise.all(readings.map(async (reading) => {
        const cards = await Promise.all((reading.cards || []).map(async (card) => {
          const label = `${card.position}. ${card.name}`;
          const file = await attempt(() => loadCardImageFile(card), null);
          const candidate = safeImageDataUrl(file ? await attempt(() => loadFileDataUrl(file), "") : "");
          const image = candidate && await attempt(() => decodeImage(candidate), false) === true ? candidate : "";
          return `<figure><div class="card-face">${image
            ? `<img src="${escapeHtmlFile(image)}" alt="${escapeHtmlFile(label)}">`
            : '<p class="missing">Image unavailable — not included in this file.</p>'}</div><figcaption>${escapeHtmlFile(label)}</figcaption></figure>`;
        }));
        return `<article class="reading"><header><h1>${escapeHtmlFile(reading.question || "(untitled)")}</h1><p class="metadata"><span class="reading-date">${escapeHtmlFile(reading.createdAt || "")}</span> · <span class="reading-deck">${escapeHtmlFile(reading.deckLabel || reading.deckId || "")}</span> · <span class="card-count">${escapeHtmlFile(reading.cardCount ?? cards.length)} cards</span></p></header><div class="cards" role="group" aria-label="Cards in reading order" tabindex="0">${cards.join("") || '<p>No cards in this reading.</p>'}</div><section class="interpretation"><h2>Reading</h2>${reading.interpretation
          ? `<div class="reading-body">${escapeHtmlFile(reading.interpretation)}</div>`
          : '<p class="empty-reading">No reading text available.</p>'}</section></article>`;
      }));
      return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escapeHtmlFile(payload.shareTitle || "Reading")}</title><style>
*{box-sizing:border-box}
html{color:#302b26;background:#f7f3eb}
body{font:1rem/1.75 system-ui,sans-serif;margin:0 auto;padding:clamp(1rem,4vw,3rem);max-width:76rem;overflow-wrap:anywhere}
.reading{min-width:0;padding:1rem 0 3rem}
.reading+ .reading{border-top:1px solid #cfc3b2;padding-top:3rem}
header,.interpretation{max-width:46rem;margin-inline:auto}
h1{font:600 clamp(1.8rem,4vw,2.8rem)/1.2 Georgia,serif;margin:0 0 1rem;color:#342b24}
.metadata,.export-metadata{font-size:.85rem;color:#706457}
.cards{display:flex;flex-wrap:nowrap;gap:clamp(.65rem,1.5vw,1.2rem);overflow-x:auto;max-width:100%;padding:1.25rem 0;margin:1rem 0 2rem;align-items:flex-start}
figure{flex:1 0 6.75rem;min-width:6.75rem;max-width:10rem;margin:0;text-align:center}
.card-face{height:clamp(10rem,20vw,15rem);display:flex;align-items:center;justify-content:center;background:#eee7db;border:1px solid #d8cdbd;border-radius:.4rem;padding:.3rem}
img{display:block;width:100%;height:100%;object-fit:contain}
figcaption{font-size:.85rem;line-height:1.45;margin-top:.75rem}
.missing{font-size:.8rem;line-height:1.5;color:#706457;margin:.3rem}
.cards:focus-visible{outline:2px solid #8b6845;outline-offset:3px}
@media(min-width:60rem){.cards{justify-content:center}}
h2{font:600 1.15rem/1.4 Georgia,serif;color:#805d3d;border-bottom:1px solid #d8cdbd;padding-bottom:.6rem;margin:0 0 1.25rem}
.reading-body{white-space:pre-wrap}
.export-metadata{border-top:1px solid #cfc3b2;padding-top:1rem}
@media print{html{background:white;color:#111}body{max-width:none;padding:0;font-size:10pt}.cards{gap:.4rem;overflow:visible}figure{flex:1 1 0;min-width:0;break-inside:avoid}.card-face{height:9rem}header{break-after:avoid}.export-metadata{color:#444}}
</style></head><body>${groups.join("")}${exportedAt ? `<footer class="export-metadata">${readings.length} readings · Exported: <span class="export-date">${escapeHtmlFile(exportedAt)}</span></footer>` : ""}</body></html>`;
    })();
  }

  function getEmail() {
    if (!email) {
      // A subject is one header, never a recipient or additional mail header.
      const subject = String(payload.emailSubject || "").replace(/[\r\n]+/g, " ");
      const text = payload.textContent || "";
      email = { subject, text, href: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` };
    }
    return email;
  }

  function getMessage() {
    return messagePromise ??= (async () => {
      const title = payload.shareTitle || "Reading";
      const text = payload.messageTextContent || payload.textContent || "";
      const loadedFiles = (await Promise.all((payload.reading?.cards || []).map((card) =>
        attempt(() => loadCardImageFile(card), null)))).filter(Boolean);
      const files = loadedFiles.length > 0 && await attempt(() => canShareFiles(loadedFiles), false)
        ? loadedFiles : [];
      const attachments = await Promise.all(files.map(async (file) => ({
        name: file.name,
        dataUrl: await attempt(() => loadFileDataUrl(file), "") || "",
      })));
      return { title, text, files, attachments };
    })();
  }

  return { payload, getEmail, getMessage, getHtml };
}

export async function buildSharePreviewMarkup(mode, content) {
  if (mode === "email") {
    const email = content.getEmail();
    return `<header class="share-preview-header">${escapeHtml(email.subject)}</header><p class="muted">Email text only: opens an editable, unsent draft. Images are not included. If no email app opens or the draft is incomplete (long links may exceed your app’s limits), select and copy the full text below into your email app.</p><pre class="share-preview share-preview-code" tabindex="0" aria-label="Full email text">${escapeHtml(email.text)}</pre>${buildCardImagesMarkup(content.payload)}`;
  }
  if (mode === "message") {
    const message = await content.getMessage();
    const attachments = message.attachments.length
      ? message.attachments.map((attachment) => {
        const image = safeImageDataUrl(attachment.dataUrl);
        return `<figure class="share-preview-attachment">${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(attachment.name)}" />` : ""}<figcaption>${escapeHtml(attachment.name)}</figcaption></figure>`;
      }).join("")
      : '<p class="muted share-preview-note">No image attachments; sharing text only.</p>';
    return `<header class="share-preview-header">${escapeHtml(message.title)}</header><pre class="share-preview share-preview-code">${escapeHtml(message.text)}</pre>${attachments}`;
  }
  if (mode === "save-html") {
    const html = await content.getHtml();
    return `<iframe class="share-html-preview" title="HTML file preview" sandbox="" srcdoc="${escapeHtmlFile(html)}"></iframe>`;
  }
  return `<pre class="share-preview share-preview-code">${escapeHtml(content.payload.textContent)}</pre>`;
}

// Resolve once against the app origin; do not permit active schemes in image/open links.
function safeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value, globalThis.location?.origin || "https://card-reader.invalid/");
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch (_) {
    return "";
  }
}

function buildCardImagesMarkup(payload) {
  const readings = payload.reading ? [payload.reading] : payload.readings || [];
  const groups = readings.map((reading, index) => {
    const cards = (reading.cards || []).map((card) => {
      const label = `${card.position}. ${card.name}`;
      const url = safeImageUrl(card.imagePath);
      return `<figure class="share-card-image"><figcaption>${escapeHtml(label)}</figcaption>${url
        ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(label)}" loading="lazy" /><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Open full image</a> <a href="${escapeHtml(url)}" download>Save image</a>`
        : '<p class="muted">Image unavailable.</p>'}</figure>`;
    }).join("");
    return `<section><h4>${escapeHtml(`Reading ${index + 1}: ${reading.question || "(untitled)"}`)}</h4><p class="muted">${escapeHtml(reading.createdAt || "")} · ${escapeHtml(reading.deckLabel || reading.deckId || "")}</p>${cards || '<p class="muted">No card images available.</p>'}</section>`;
  }).join("");
  return `<details class="share-card-images"><summary>Card images—copy or save separately</summary><p class="muted">Use your browser’s right-click or long-press image menu to copy or save. Copy and paste availability varies by browser and email app; if paste is unavailable, save the image and attach it manually. Save links may open the image instead on some browsers. Images are not automatically included in Email.</p>${groups || '<p class="muted">No card images available.</p>'}</details>`;
}
