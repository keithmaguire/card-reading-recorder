import { escapeHtml, sanitizeFilename, slugify } from "./app-core.js";

// Restrict inline previews to inert raster images, not SVG or arbitrary URLs.
function safeImageDataUrl(value) {
  return typeof value === "string" && /^data:image\/(?:png|jpeg|gif|webp|avif|bmp|x-icon);base64,[a-z0-9+/]*={0,2}$/i.test(value)
    ? value : "";
}

async function attempt(load, fallback) {
  try {
    return await load();
  } catch (_) {
    return fallback;
  }
}

/** Prepare each format once so preview and export use the same content and files. */
export function createShareContent(payload, options = {}) {
  const {
    loadImageDataUrl = async () => "",
    loadCardImageFile = async () => null,
    loadFileDataUrl = async () => "",
    canShareFiles = () => false,
    deckLabelResolver = (id) => id,
  } = options;
  let emailPromise;
  let messagePromise;

  function getEmail() {
    return emailPromise ??= (async () => {
      const subject = payload.emailSubject;
      const text = payload.textContent;
      const html = payload.reading
        ? await buildReadingEmailHtml(payload.reading, loadImageDataUrl, deckLabelResolver)
        : buildArchiveEmailHtml(text, subject);
      return {
        subject,
        html,
        text,
        eml: buildEmlDocument(subject, html, text),
        filename: sanitizeFilename(payload.emailFilename || `${slugify(subject || "reading")}.eml`),
      };
    })();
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

  return { payload, getEmail, getMessage };
}

export async function buildSharePreviewMarkup(mode, content) {
  if (mode === "email") {
    const email = await content.getEmail();
    return `<header class="share-preview-header">${escapeHtml(email.subject)}</header><iframe class="share-preview share-preview-email-frame" title="Email preview" sandbox="" srcdoc="${escapeHtml(email.html)}"></iframe>`;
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
  const text = mode === "save-json" ? content.payload.jsonContent : content.payload.textContent;
  return `<pre class="share-preview share-preview-code">${escapeHtml(text)}</pre>`;
}

async function buildReadingEmailHtml(reading, loadImageDataUrl, deckLabelResolver) {
  const imageCards = await Promise.all(reading.cards.map(async (card) => ({
    position: card.position,
    name: card.name,
    imageDataUrl: safeImageDataUrl(await attempt(() => loadImageDataUrl(card.imagePath), "")),
  })));

  const cardMarkup = imageCards.map((card) => `
    <section style="margin:0 0 24px;">
      <h3 style="margin:0 0 10px;font:600 18px/1.4 Georgia,serif;color:#2f241d;">${escapeHtml(card.position)}. ${escapeHtml(card.name)}</h3>
      ${card.imageDataUrl
    ? `<img src="${escapeHtml(card.imageDataUrl)}" alt="${escapeHtml(card.name)}" style="display:block;width:100%;max-width:320px;height:auto;border:1px solid #d8c8b3;border-radius:12px;background:#f5efe6;" />`
    : "<p style='margin:0;color:#6a5648;'>Image unavailable.</p>"}
    </section>
  `).join("");

  return `
    <html>
      <body style="margin:0;padding:24px;background:#f6f0e7;color:#231812;font:16px/1.6 Georgia,serif;">
        <article style="max-width:680px;margin:0 auto;background:#fffaf4;border:1px solid #e0d2be;border-radius:18px;padding:24px;">
          <p style="margin:0 0 16px;font-size:13px;color:#7a6658;">${escapeHtml(reading.createdAt)}</p>
          <h1 style="margin:0 0 18px;font-size:28px;line-height:1.2;color:#2a1f19;">${escapeHtml(reading.question)}</h1>
          <p style="margin:0 0 20px;"><strong>Deck:</strong> ${escapeHtml(reading.deckLabel || deckLabelResolver(reading.deckId))}</p>
          <section style="margin:0 0 22px;">
            <h2 style="margin:0 0 12px;font-size:20px;color:#2f241d;">Cards</h2>
            ${cardMarkup}
          </section>
          <section>
            <h2 style="margin:0 0 10px;font-size:20px;color:#2f241d;">Interpretation</h2>
            <p style="margin:0;white-space:pre-wrap;">${escapeHtml(reading.interpretation || "(none)")}</p>
          </section>
        </article>
      </body>
    </html>
  `.trim();
}

function buildArchiveEmailHtml(textContent, subject) {
  return `
    <html>
      <body style="margin:0;padding:24px;background:#f6f0e7;color:#231812;font:16px/1.6 Georgia,serif;">
        <article style="max-width:680px;margin:0 auto;background:#fffaf4;border:1px solid #e0d2be;border-radius:18px;padding:24px;">
          <h1 style="margin:0 0 18px;font-size:28px;line-height:1.2;color:#2a1f19;">${escapeHtml(subject)}</h1>
          <pre style="margin:0;white-space:pre-wrap;font:15px/1.6 Georgia,serif;">${escapeHtml(textContent)}</pre>
        </article>
      </body>
    </html>
  `.trim();
}

function buildEmlDocument(subject, htmlBody, textBody) {
  const htmlBase64 = encodeBase64Utf8(htmlBody);
  const textBase64 = encodeBase64Utf8(textBody);
  return [
    "MIME-Version: 1.0",
    `Subject: ${encodeMimeHeader(subject)}`,
    'Content-Type: multipart/alternative; boundary="card-reader-boundary"',
    "",
    "--card-reader-boundary",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    textBase64,
    "--card-reader-boundary",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    htmlBase64,
    "--card-reader-boundary--",
    "",
  ].join("\r\n");
}

function encodeBase64Utf8(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/(.{76})/g, "$1\r\n");
}

function encodeMimeHeader(value) {
  return `=?UTF-8?B?${encodeBase64Utf8(value).replace(/\r?\n/g, "")}?=`;
}
