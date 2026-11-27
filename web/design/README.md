# Design source guide

This working-tree implementation centralizes presentation, not application behavior. Integration, independent review and real-browser acceptance remain parent-owned. Contract: `openspec/changes/centralized-design-system/`.

## Sources and editing

| Source | Ownership / consumers |
| --- | --- |
| `styles.css` | Browser tokens, foundations, components, responsive rules, focus and reduced motion. Loaded through `/styles.css`, a compatibility import only. |
| `layout.js` | Draw/journal size caps, overlap and gap policy; consumed by `app.js` and the default in `app-ui.js`. Pure geometry remains in `app-ui.js`. |
| `portable.js` | Embedded standalone HTML-file CSS. Never a remote dependency or Email body. |
| `brand.json` | Manifest identity, colors and installation metadata; title, heading and theme metadata derive from it. |
| `icons/` | Authoritative UI/PWA SVG artwork. Existing SVG Repo comments retained; no new license/provenance claim. |

Browser tokens: background/surfaces (`--bg`, `--surface*`), text/actions (`--text`, `--muted`, `--action*`, `--danger`), borders/shadows/radii, flip/entrance/fade durations and journal thumbnail defaults. Change the central cascade, not application-side overrides. Typography and component-local spacing remain ordinary CSS, not necessarily reusable tokens.

## Component map

All browser selectors below live in `styles.css`:

- Header/navigation: `.site-header`, `.header-menu`, `.nav-item`, `.icon-button`; semantic markup remains in `index.html`.
- Home/practice/setup: `.landing-*`, `.home-step`, `.deck-tile*`, `.count-btn`, `.setup-mode-group`, `.mode-btn`, `#home-step-draw`. Mode selection does not start a reading; the distinct primary CTA does.
- Chosen gallery/order: `.chosen-gallery`, `.chosen-card`, `.chosen-selection*`; renderers remain in `chosen-cards-ui.js`.
- Draw/reveal/detail: `.cards`, `.draw-cards`, `.card-slot`, `.card-inner`, `.revealed`, `.entering`, `.reading-detail-*`; chosen fronts stay static. Random reveal retains reduced-motion crossfade.
- Zoom: `.card-zoom-*`, `.zoom-card-name`; identity/count remain distinct from smaller hints; preserve focus, arrows, swipe and close.
- History: `.reading-journal-*`, `.journal-thumbs`, `.journal-delete`; preserve keyboard delete access.
- Browse/settings: `.browse-*`, `.settings-*`, `.deck-library-*`, `.deck-tiles--catalog`; deck content/license metadata is not UI artwork.
- Sharing: `.share-*`, `.preview-mode-btn`, `.archive-option*`, `.share-device-note`, `.share-zero-margin`.

## Runtime exceptions

Only these data sites are permitted outside design sources:

- `app-ui.js` `renderCardGrid`: `--draw-card-count`, actual count with empty minimum one.
- `app.js` `applyResponsiveStripLayout`: `--responsive-card-width/overlap/gap` and `--journal-thumb-size/overlap/gap`, geometry computed from measured container width, actual item count and central policy.
- `app.js` `animateCardsEntrance`: `--entrance-index`, integer card index only. CSS owns the 80ms multiplier; reduced motion still bypasses entrance animation.

Do not add fixed colors, spacing or timing as supposedly measured custom properties. Renderers, geometry algorithms, accessibility markup, storage/drafts, routes, catalog discovery, functional limits, deck assets and user content remain outside design ownership.

## Sharing boundaries

Email remains plain text: prepared subject/body, selectable escaped preview and mailto equality are unchanged. Native image access remains a separate browser panel, styled here, not attached HTML Email. There is no EML/MIME generator. `portable.js` is exclusively standalone HTML-file export CSS: embedded bytes, light palette, print rules and no remote resources. Export escaping, Unicode/CR handling, script-free raster gating, image ordering, CSP and preview sandbox remain application contracts.

## Generated outputs and offline resources

`npm run design:generate` copies central SVGs to compatible `web/icons/*` URLs, derives `web/manifest.webmanifest`, and updates only title/heading/theme metadata in `web/index.html`. Do not independently author those outputs. Other semantic HTML is not templated. `npm run design:check` is read-only and rejects drift, stray inline presentation and uncached transitive JS/CSS/asset references. SVG comments remain unchanged; deck artwork stays in `web/decks/`.

Brand generation requires each title, theme-color meta, heading, eyebrow and subtitle region exactly once; missing, duplicate or unfamiliar/reordered attribute forms fail closed rather than silently passing. Ownership checks recurse through application JS/HTML/CSS, excluding central design, deck content, generated icons and test/fixture directories/files. Runtime graph coverage includes literal dynamic imports as well as static imports (computed imports are not supported by this guard).

The service-worker shell v27 includes central CSS and modules and compatible icons; deck cache ownership/version is unchanged. Browser fixtures recursively copy `design/` and compatible `icons/`. `/styles.css` is only a forwarding stylesheet and is also precached.

## Verification

From repository root:

```sh
npm run design:generate # only after changing central brand/artwork
npm run design:check
NODE_OPTIONS=--max-old-space-size=256 node --test --test-concurrency=1
```

Guard regressions use private temporary copies: nested stray inline styles, arbitrary property writes, literal dynamic dependencies missing from precache, transitive CSS imports/assets and missing/duplicate/reordered/stale metadata or icon drift must fail. Documented runtime data and complete real resource graphs pass; read-only brand checks preserve input bytes. A byte comparison protects original portable CSS. Unit/static evidence is not visual/offline acceptance.

Parent integration checks after model subprocesses exit: `go test ./...`, `go vet ./...`, private-output server build; `npm run journey:chosen`, `npm run journey:motion`, `npm run journey:chosen:input`, `npm run journey:chosen:offline`, plus `node scripts/plain-text-email-journey.mjs` and `node scripts/html-file-journey.mjs`. Inspect wide/narrow layout, keyboard/focus, contrast/touch targets, mode/CTA hierarchy, zoom hints, reduced motion and actual server-unavailable reload. No browser/Go checks run in the memory-constrained worker profile.
