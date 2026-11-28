import { imageUrl } from "./deployment.js";
import { escapeHtml } from "./app-core.js";
import { portableStyles } from "./design/portable.js";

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
        return `<article class="reading"><header><h1>${escapeHtmlFile(reading.question || "(untitled)")}</h1><p class="metadata"><span class="reading-date">Created: ${escapeHtmlFile(reading.createdAt || "")}</span> · <span class="reading-deck">${escapeHtmlFile(reading.deckLabel || reading.deckId || "")}</span> · <span class="card-count">${escapeHtmlFile(reading.cardCount ?? cards.length)} cards</span></p></header><div class="cards" role="group" aria-label="Cards in reading order" tabindex="0">${cards.join("") || '<p>No cards in this reading.</p>'}</div>${(reading.editTimestamps || []).map(date => `<p class="metadata">Edited: ${escapeHtmlFile(date)}</p>`).join("")}<section class="interpretation"><h2>Reading</h2>${reading.interpretation
          ? `<div class="reading-body">${escapeHtmlFile(reading.interpretation)}</div>`
          : '<p class="empty-reading">No reading text available.</p>'}</section></article>`;
      }));
      return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escapeHtmlFile(payload.shareTitle || "Reading")}</title><style>
${portableStyles.slice(1, -1)}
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
    return `<p class="muted share-preview-note">HTML preview is visual only. Choose Text preview for readable, selectable content. The downloaded HTML remains interactive and scrollable.</p><iframe class="share-html-preview" title="HTML file preview" inert tabindex="-1" aria-hidden="true" sandbox="" srcdoc="${escapeHtmlFile(html)}"></iframe>`;
  }
  return `<pre class="share-preview share-preview-code">${escapeHtml(content.payload.textContent)}</pre>`;
}

// Resolve once against the app origin; do not permit active schemes in image/open links.
function safeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(imageUrl(value), globalThis.location?.origin || "https://card-reader.invalid/");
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
