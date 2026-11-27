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
      cards: [deck.cards[4], { id: 'corrupt', name: `Corrupt ${mixed}`, imagePath: '/corrupt.png' }, deck.cards[1], deck.cards[0], deck.cards[2], deck.cards[3], deck.cards[5]].map((card, i) => ({ ...card, name: `${card.name} — long caption ${mixed}`, position: i + 1 })),
      cardCount: 7, interpretation: `Complete ${index}\n\nÉtoile 🌟 < & >\n${mixed}\n${'Long reading line\n'.repeat(1000)}END ${index}`,
    }));
    // Saved History normalizes these fixture dates newest first; archive order
    // follows that reading list, not the order of the seed array or checkboxes.
    const archiveReadings = [readings[1], readings[0]];
    await browser.evaluate(`localStorage.setItem('card_reader_readings', ${JSON.stringify(JSON.stringify(readings))})`);
    equal(await browser.evaluate(`JSON.parse(localStorage.getItem('card_reader_readings'))`), readings, 'seeded storage retains raw mixed newlines');
    for (const width of [320, 390, 1024]) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 1024 });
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
          equal(await browser.evaluate(`Array.from(document.querySelectorAll('.reading-detail-cards .card-face-front img')).filter(i => i.naturalWidth > 0).length`), 6, 'all six valid detail images decoded');
        }
        await browser.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        await browser.click(archive ? '#share-archive' : '#share-reading');
        if (archive && width !== 1024) await browser.click('[data-archive-reading-id="html-0"]');
        const selected = archive ? (width === 1024 ? archiveReadings : [readings[1]]) : [readings[0]];
        const mailBody = await browser.evaluate('new URL(document.querySelector("[data-email-link]").href).searchParams.get("body")');
        const payload = archive ? buildArchivePayload(archiveReadings, selected.map(r => r.id), { nowIso: mailBody.match(/^Exported: (.+)$/m)[1] }) : buildReadingPayload(readings[0], { origin });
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
        equal(await browser.evaluate(`Array.from(new DOMParser().parseFromString(${JSON.stringify(html)}, 'text/html').querySelectorAll('.reading-body'), e => e.textContent)`), selected.map(r => r.interpretation), 'real DOM parse of preview preserves verbatim raw mixed-newline interpretations');
        equal(await browser.evaluate(`Array.from(new DOMParser().parseFromString(${JSON.stringify(html)}, 'text/html').querySelectorAll('h1'), e => e.textContent)`), selected.map(r => r.question), 'preview questions preserve raw mixed newlines');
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
        downloads.push({ path: join(downloadDir, filename), width, interpretations: selected.map(r => r.interpretation),
          exportedAt: archive ? JSON.parse(payload.jsonContent).exportedAt : '',
          counts: selected.map(r => `${r.cardCount} cards`),
          labels: selected.flatMap(r => r.cards.map(c => `${c.position}. ${c.name}`)),
          validLabels: selected.flatMap(r => r.cards.filter(c => c.id !== 'corrupt').map(c => `${c.position}. ${c.name}`)),
          badLabels: selected.flatMap(r => r.cards.filter(c => c.id === 'corrupt').map(c => `${c.position}. ${c.name}`)),
          headings: selected.map(r => r.question),
          metadata: selected.map(r => `Created: ${r.createdAt} · ${r.deckLabel}`), title: payload.shareTitle });
      }
    }
    // Stop only after every actual app download has completed. Fixture owns cleanup.
    await context.stopServer();
    for (const file of downloads) {
      await browser.send('Page.navigate', { url: pathToFileURL(file.path).href });
      await browser.send('Emulation.setDeviceMetricsOverride', { width: file.width, height: 844, deviceScaleFactor: 1, mobile: file.width < 1024 });
      await browser.wait('document.readyState === "complete" && Boolean(document.querySelector(".reading-body")) && Array.from(document.images).every(i => i.complete)', 'standalone file without server, images settled');
      await browser.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      equal(await browser.evaluate('Array.from(document.querySelectorAll(".reading-body"), e => e.textContent)'), file.interpretations, 'full standalone verbatim Unicode multiline interpretations');
      equal(await browser.evaluate('document.querySelectorAll("pre").length'), 0, 'no duplicate flat TXT dump');
      equal(await browser.evaluate('Array.from(document.querySelectorAll("figcaption"), e => e.textContent)'), file.labels, 'standalone ordered associations');
      equal(await browser.evaluate('document.querySelector("title").textContent'), file.title, 'standalone title preserves dynamic text');
      equal(await browser.evaluate('Array.from(document.querySelectorAll("h1"), e => e.textContent)'), file.headings, 'standalone questions preserve mixed newlines');
      equal(await browser.evaluate('Array.from(document.querySelectorAll(".metadata"), e => `${e.querySelector(".reading-date").textContent} · ${e.querySelector(".reading-deck").textContent}`)'), file.metadata, 'standalone metadata preserves mixed newlines');
      equal(await browser.evaluate('Array.from(document.querySelectorAll(".card-count"), e => e.textContent)'), file.counts, 'card counts retained');
      equal(await browser.evaluate('document.querySelector(".export-date")?.textContent || ""'), file.exportedAt, 'archive export timestamp retained');
      equal(await browser.evaluate('Array.from(document.querySelectorAll("figure:has(.missing) figcaption"), e => e.textContent)'), file.badLabels, 'only corrupt cards have associated unavailable notice');
      equal(await browser.evaluate('Array.from(document.querySelectorAll(".missing"), e => e.textContent)'), file.badLabels.map(() => 'Image unavailable — not included in this file.'), 'exact bad-image notice count and text');
      equal(await browser.evaluate('Array.from(document.images, i => i.alt)'), file.validLabels, 'only valid cards embedded, in order');
      await browser.wait(`Array.from(document.images).length === ${file.validLabels.length} && Array.from(document.images).every(i => i.complete && i.naturalWidth > 0)`, 'standalone valid embedded images decode');
      checks++;
      equal(await browser.evaluate('Array.from(document.images).every(i => /^data:image\\/(png|jpeg|gif|webp|avif|bmp|x-icon);base64,/i.test(i.getAttribute("src")))'), true, 'only embedded raster sources');
      equal(await browser.evaluate('document.querySelectorAll("script,link,iframe,object,embed,[srcset]").length'), 0, 'no active or remote dependency elements');
      equal(await browser.evaluate('performance.getEntriesByType("resource").filter(e => /^https?:/.test(e.name)).length'), 0, 'no remote resource requests');
      const geometry = await browser.evaluate(`Array.from(document.querySelectorAll('.reading'), article => {
        const row = article.querySelector('.cards'), figures = Array.from(row.querySelectorAll('figure'));
        const q = article.querySelector('h1').getBoundingClientRect();
        const body = article.querySelector('.interpretation').getBoundingClientRect();
        const boxes = figures.map(f => f.getBoundingClientRect());
        row.scrollLeft = 0;
        const firstAccessible = figures[0].getBoundingClientRect().left >= row.getBoundingClientRect().left - 1;
        row.scrollLeft = row.scrollWidth;
        const lastAccessible = figures.at(-1).getBoundingClientRect().right <= row.getBoundingClientRect().right + 1;
        row.scrollLeft = 0;
        return { count: figures.length, hierarchy: boxes.every(b => b.top >= q.bottom && b.bottom <= body.top),
          oneAxis: boxes.every(b => Math.abs(b.top - boxes[0].top) < 1),
          overflow: row.scrollWidth > row.clientWidth + 1, firstAccessible, lastAccessible,
          contain: Array.from(row.querySelectorAll('img')).every(i => getComputedStyle(i).objectFit === 'contain'),
          captionsBelow: figures.every(f => f.querySelector('figcaption').getBoundingClientRect().top >= f.querySelector('.card-face').getBoundingClientRect().bottom),
          boundedFaces: figures.every(f => { const b = f.querySelector('.card-face').getBoundingClientRect(); return b.width <= 160 && b.height <= 240; }) };
      })`);
      for (const row of geometry) {
        equal(row, { count: 7, hierarchy: true, oneAxis: true, overflow: file.width < 1024, firstAccessible: true, lastAccessible: true, contain: true, captionsBelow: true, boundedFaces: true }, `${file.width}px seven-card layout geometry`);
      }
      equal(await browser.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true, 'document has no horizontal overflow');
      const screenshot = join(output, `layout-${file.width}-${file.headings.length > 1 ? 'multi-archive' : file.exportedAt ? 'archive' : 'single'}.png`);
      const capture = await browser.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(screenshot, Buffer.from(capture.data, 'base64'));
      console.log(JSON.stringify({ screenshot }));
    }
  });
  await writeFile(join(output, 'result.json'), JSON.stringify({ status: 'PASS', checks, downloads: downloads.map(d => d.path), limits: 'Chrome emulation only; no actual email send or OS launch; no physical Safari/Firefox certification.' }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks, output }));
} catch (error) {
  await writeFile(join(output, 'failure.txt'), error.stack || String(error));
  throw error;
}
