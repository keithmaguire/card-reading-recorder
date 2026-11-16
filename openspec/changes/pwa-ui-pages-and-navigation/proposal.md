## Why

The implemented portions of this historical PWA change have been reconciled into the canonical specs through `reconcile-implemented-baseline`. Actual mobile-platform share acceptance from the original validation plan remains unverified; automated capability tests are not a substitute for real iOS Safari and Android Chrome observations. The original top-of-Settings help requirement is not yet implemented, and the original horizontally scrollable Draw-row intent conflicts with current fitted/overlapping cards.

## What Changes

- Retain outstanding cross-platform share/fallback acceptance, top-of-Settings help placement and the unresolved Draw-row layout intent in this active delta.
- Track the fitted-versus-scrollable Draw-row decision in Beads `card-reader-codex-4c7`; do not silently restyle it.
- Track help placement in Beads `card-reader-codex-zsp`; current availability later in Settings does not satisfy top placement.
- Track actual device validation in Beads `card-reader-codex-e4v` rather than marking historical checklist entries complete without evidence.
- Keep this change active until acceptance is completed; do not archive it merely because its implemented requirements are now canonical.

## Capabilities

### New Capabilities
- None. Implemented UI and offline capabilities are now canonical.

### Modified Capabilities
- `reading-ui-pages-and-navigation`: Resolve Draw-row layout, put install/offline guidance at the top of Settings and verify native-share/file-download fallbacks on the originally required physical/browser platforms.

## Impact

No runtime changes are made by baseline reconciliation. The user confirmed current dashboard navigation, immediate interpretation, offline preparation, installation-time download attempts for all decks, separate Text/JSON actions and question-first detail. Those canonical decisions supersede conflicting historical design/checklist text. Original full deltas remain in Git history; retained `design.md` and `tasks.md` are historical context, not a current implementation plan.
