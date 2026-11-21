import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withBrowserFixture } from './browser-fixture.mjs';
import { buildReadingPayload, buildArchivePayload } from '../web/app-core.js';

// OPTIONAL: parent only, after all model processes exit. Chrome emulation is not
// physical Safari/Firefox certification. No mailto activation or clipboard writes.
// This owned directory is deliberately retained on success/failure for evidence.
const output = await mkdtemp(join(tmpdir(), 'card-reader-html-journey-'));
console.log(JSON.stringify({ artifactDirectory: output }));
const downloads = [];
let checks = 0;
const equal = (actual, expected, label) => { assert.deepEqual(actual, expected, label); checks++; };
try {
  await withBrowserFixture(async (browser, context) => {
    const { origin, decks, fixtureDirectory } = context;
    // Concrete consumer of the owned fixture directory; never touches user decks.
    const corruptBytes = Buffer.from('intentionally undecodable PNG fixture');
    await writeFile(join(fixtureDirectory, 'web', 'corrupt.png'), corruptBytes);
    const corruptResponse = await fetch(`${origin}/corrupt.png`);
    equal(corruptResponse.status, 200, 'corrupt raster is a successful HTTP response');
    equal(corruptResponse.headers.get('content-type'), 'image/png', 'corrupt raster declared PNG');
    equal(Buffer.from(await corruptResponse.arrayBuffer()), corruptBytes, 'corrupt raster exact bytes');
    const mixed = 'CR\rCRLF\r\nLF\n<&"\'🌟';
    const readings = decks.map((deck, index) => ({
      id: `html-${index}`, createdAt: `2026-11-2${index + 1}T12:00:00.000Z`,
      question: `Question ${index} <script>bad()</script> ${mixed}`, deckId: deck.id, deckLabel: `${deck.label} ${mixed}`,
      cards: [deck.cards[4], { id: 'corrupt', name: `Corrupt ${mixed}`, imagePath: '/corrupt.png' }, deck.cards[1]].map((card, i) => ({ ...card, position: i + 1 })),
      cardCount: 3, interpretation: `Complete ${index}\n\nÉtoile 🌟 < & >\n${mixed}\n${'Long reading line\n'.repeat(1000)}END ${index}`,
    }));
    await browser.evaluate(`localStorage.setItem('card_reader_readings', ${JSON.stringify(JSON.stringify(readings))})`);
    equal(await browser.evaluate(`JSON.parse(localStorage.getItem('card_reader_readings'))`), readings, 'seeded storage retains raw mixed newlines');
    for (const width of [320, 390]) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
      for (const archive of [false, true]) {
        const downloadDir = await mkdtemp(join(output, `download-${width}-${archive ? 'archive' : 'single'}-`));
        await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
        await browser.send('Page.navigate', { url: `${origin}${archive ? '/settings' : '/reading/html-0'}` });
        await browser.wait(`Boolean(document.querySelector('${archive ? '#share-archive' : '#share-reading'}'))`, 'private saved fixture route');
        // The long saved reading puts Share below image-dependent layout. Settle
        // real page/image loading before scrolling; retain the strict hit test.
        await browser.wait(`document.readyState === 'complete' && Array.from(document.querySelectorAll('.reading-detail-cards img')).every(i => i.complete)`, 'saved view images settled (load or error)');
        if (!archive) {
          equal(await browser.evaluate(`Array.from(document.querySelectorAll('.reading-detail-cards .card-face-front img')).filter(i => i.naturalWidth === 0).length`), 1, 'exactly one intentionally bad detail image');
          equal(await browser.evaluate(`Array.from(document.querySelectorAll('.reading-detail-cards .card-face-front img')).filter(i => i.naturalWidth > 0).length`), 2, 'both valid detail images decoded');
        }
        await browser.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        await browser.click(archive ? '#share-archive' : '#share-reading');
        if (archive) await browser.click('[data-archive-reading-id="html-0"]');
        const selected = archive ? [readings[1]] : [readings[0]];
        const mailBody = await browser.evaluate('new URL(document.querySelector("[data-email-link]").href).searchParams.get("body")');
        const payload = archive ? buildArchivePayload(readings, ['html-1'], { nowIso: mailBody.match(/^Exported: (.+)$/m)[1] }) : buildReadingPayload(readings[0], { origin });
        equal(await browser.evaluate('document.querySelector("[data-email-link]").textContent'), 'Send as email', 'exact label');
        const [anchorStyle, buttonStyle] = await browser.evaluate(`(() => {
          const a = document.querySelector('[data-email-link]'), b = document.querySelector('[data-share="message"]');
          const keys = ['fontFamily','fontSize','fontWeight','border','padding','borderRadius','color','backgroundImage','boxShadow','minHeight'];
          const pick = el => Object.fromEntries(keys.map(k => [k, getComputedStyle(el)[k]]));
          return [pick(a), pick(b)];
        })()`);
        equal(anchorStyle, buttonStyle, 'shared computed button presentation');
        equal(await browser.evaluate('document.querySelectorAll("[data-share=save-json],[data-preview-mode=save-json]").length'), 0, 'no obsolete JSON option');
        await browser.click('[data-preview-mode="save-html"]');
        await browser.wait('Boolean(document.querySelector(".share-html-preview"))', 'memoized HTML preview');
        const html = await browser.evaluate('document.querySelector(".share-html-preview").srcdoc');
        equal(await browser.evaluate('document.querySelector(".share-html-preview").getAttribute("sandbox")'), '', 'inert preview sandbox');
        equal(await browser.evaluate(`new DOMParser().parseFromString(${JSON.stringify(html)}, 'text/html').querySelector('pre').textContent`), payload.textContent, 'real DOM parse of preview preserves raw mixed-newline payload');
        equal(mailBody, payload.textContent, 'Email remains exact prepared payload');
        equal(await browser.evaluate('document.querySelector(".share-modal").scrollWidth <= document.querySelector(".share-modal").clientWidth + 1'), true, `${width}px fits`);
        await browser.click('[data-share="save-html"]');
        const filename = payload.textFilename.replace(/\.txt$/, '.html');
        let actual;
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline) {
          if ((await readdir(downloadDir)).includes(filename)) { actual = await readFile(join(downloadDir, filename), 'utf8'); break; }
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        equal(actual, html, 'actual downloaded bytes equal exact iframe srcdoc');
        equal(await browser.evaluate('Boolean(document.querySelector("#share-backdrop"))'), false, 'download closes sheet');
        downloads.push({ path: join(downloadDir, filename), text: payload.textContent,
          labels: selected.flatMap(r => r.cards.map(c => `${c.position}. ${c.name}`)),
          validLabels: selected.flatMap(r => r.cards.filter(c => c.id !== 'corrupt').map(c => `${c.position}. ${c.name}`)),
          badLabels: selected.flatMap(r => r.cards.filter(c => c.id === 'corrupt').map(c => `${c.position}. ${c.name}`)),
          headings: selected.map((r, i) => `Reading ${i + 1}: ${r.question}`),
          metadata: selected.map(r => `${r.createdAt} · ${r.deckLabel}`), title: payload.shareTitle });
      }
    }
    // Stop only after every actual app download has completed. Fixture owns cleanup.
    await context.stopServer();
    for (const file of downloads) {
      await browser.send('Page.navigate', { url: pathToFileURL(file.path).href });
      await browser.wait('Boolean(document.querySelector("pre"))', 'standalone file without server');
      equal(await browser.evaluate('document.querySelector("pre").textContent'), file.text, 'full standalone Unicode multiline text');
      equal(await browser.evaluate('Array.from(document.querySelectorAll("figcaption"), e => e.textContent)'), file.labels, 'standalone ordered associations');
      equal(await browser.evaluate('document.querySelector("title").textContent'), file.title, 'standalone title preserves dynamic text');
      equal(await browser.evaluate('document.querySelector("h1").textContent'), file.title, 'standalone heading preserves dynamic text');
      equal(await browser.evaluate('Array.from(document.querySelectorAll("section h2"), e => e.textContent)'), file.headings, 'standalone reading headings preserve mixed newlines');
      equal(await browser.evaluate('Array.from(document.querySelectorAll("section > p"), e => e.textContent)'), file.metadata, 'standalone metadata preserves mixed newlines');
      equal(await browser.evaluate('Array.from(document.querySelectorAll("figure:has(.missing) figcaption"), e => e.textContent)'), file.badLabels, 'only corrupt cards have associated unavailable notice');
      equal(await browser.evaluate('Array.from(document.querySelectorAll(".missing"), e => e.textContent)'), file.badLabels.map(() => 'Image unavailable — not included in this file.'), 'exact bad-image notice count and text');
      equal(await browser.evaluate('Array.from(document.images, i => i.alt)'), file.validLabels, 'only valid cards embedded, in order');
      await browser.wait(`Array.from(document.images).length === ${file.validLabels.length} && Array.from(document.images).every(i => i.complete && i.naturalWidth > 0)`, 'standalone valid embedded images decode');
      checks++;
      equal(await browser.evaluate('Array.from(document.images).every(i => /^data:image\\/(png|jpeg|gif|webp|avif|bmp|x-icon);base64,/i.test(i.getAttribute("src")))'), true, 'only embedded raster sources');
      equal(await browser.evaluate('document.querySelectorAll("script,link,iframe,object,embed,[srcset]").length'), 0, 'no active or remote dependency elements');
      equal(await browser.evaluate('performance.getEntriesByType("resource").filter(e => /^https?:/.test(e.name)).length'), 0, 'no remote resource requests');
    }
  });
  await writeFile(join(output, 'result.json'), JSON.stringify({ status: 'PASS', checks, downloads: downloads.map(d => d.path), limits: 'Chrome emulation only; no actual email send or OS launch; no physical Safari/Firefox certification.' }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks, output }));
} catch (error) {
  await writeFile(join(output, 'failure.txt'), error.stack || String(error));
  throw error;
}
