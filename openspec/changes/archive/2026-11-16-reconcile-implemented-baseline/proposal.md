## Why

`openspec/specs/` is empty although the app implements substantial portions of two older changes. Later deltas therefore have no canonical baseline, and historical design documents contradict accepted current behavior. The user requested reconciliation, with questions rather than silent choices where intent conflicts.

## What Changes

- Establish five canonical capabilities from committed, source-backed behavior: reading UI/navigation, PWA/offline, progressive setup, card reveal/zoom and History journal presentation.
- Apply the user's explicit decisions: keep Home dashboard plus separate New Reading/Browse; immediate interpretation for random as well as chosen readings; offline share preparation; install-time download attempts for all decks; separate Text/JSON actions and question-first saved detail.
- Rebase older changes to their remaining obligations, preserving historical proposal/design/checklist context and links to Beads.
- Rebase the unfinished specified-card change onto actual canonical requirement names, including immediate random interpretation.
- Keep planned design centralization and unfinished chosen-reading validation active, rather than promoting their requirements prematurely.
- Archive this completed baseline-establishment change through the normal OpenSpec archive operation. Do not claim that either older feature change is fully accepted merely because its implemented requirements are now canonical.

## Capabilities

### New Capabilities
- `reading-ui-pages-and-navigation`: Implemented routes, setup, random reveal, immediate interpretation, saved detail, History, Settings and sharing.
- `pwa-install-and-offline-view`: Install guidance, eager deck caching, offline viewing/local preparation and honest connectivity messaging.
- `home-screen-ritual-flow`: Implemented progressive setup, visual deck tiles and count controls, without claiming the missing initial autofocus or arrow-key navigation.
- `card-reveal-cinematic`: Implemented entrance/flip/reduced-motion and shared zoom presentation, without claiming an unimplemented reduced-motion crossfade.
- `history-journal-view`: Implemented journal presentation and current fallbacks/excerpt treatment, without claiming unavailable-image fallback or a verified character budget.

### Modified Capabilities
- None before this bootstrap. Active feature changes are rebased onto these new baseline capabilities.

## Impact

Documentation and Beads only; no runtime behavior, stylesheet, saved data or export schema changes. Implementation evidence is the committed primary checkout at `f26a1aa` and its tests, not uncommitted mode/CTA or browser-fixture worktrees. Beads reconciliation task: `card-reader-codex-5uv`. Residual UI requirements: `card-reader-codex-y5l`; real mobile-platform share acceptance: `card-reader-codex-e4v`. Existing historical requirements remain discoverable in Git history and the retained proposal/design context.
