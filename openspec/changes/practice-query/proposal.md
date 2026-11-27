## Why

Practising a reading currently requires inventing a querent and question before using the app. A generated fictional consultation lets users practise immediately, including when offline, without learning a different reading interface.

## What Changes

- Add a **Practice Query** action on Home alongside New Reading and Browse Cards.
- Open a fresh practice setup with a generated character description and divination question, using the supplied generator's full default content and generation model (all categories, mixed settings).
- Reuse the existing reading setup and downstream reading interface. Proposed text presentation: description, blank line, then full question in the existing editable question textarea, rather than introducing another field.
- Generate only on deliberate fresh practice entry, not during rerenders or returns to an active reading. Do not add regeneration, category or setting controls.
- Keep both random and chosen-card flows, interpretation, local saving, History and sharing unchanged; generated text is ordinary editable reading input.
- Generate entirely on-device with bundled assets, including with the Go server unavailable after offline installation.
- The user approved implementation after reviewing the browser/Go architecture. Implementation and recorded automated/Chrome acceptance are complete; canonical promotion/archival is not performed by this change's implementation session.

## Capabilities

### New Capabilities

- `practice-query`: Local reference-model consultation generation, fresh practice entry, editable prefill, state preservation and offline acceptance.

### Modified Capabilities

- `reading-ui-pages-and-navigation`: Add the Practice Query route and Home entry while preserving existing routes and navigation.

## Impact

Implementation affects Home/routing and setup integration in `web/app.js`, a native browser generator module and bundled content, module loading, service-worker app-shell caching, and tests. Go remains the static/API server; no generation endpoint, Go/WASM build, external service, runtime dependency or saved-record migration is needed. Browser JavaScript is the appropriate runtime for the confirmed offline requirement; the initial Go suggestion reflected an assumption about the app's implementation language.

The supplied `/tmp/divination-text-generator.js` is preserved under `reference/` solely as source material, not installed or loaded by the application. Beads `card-reader-codex-v23` tracks proposal preparation; `card-reader-codex-xu2` tracks the user-approved implementation. See `acceptance.md` for validation evidence. Beads remains the work tracker rather than a Markdown task checklist.
