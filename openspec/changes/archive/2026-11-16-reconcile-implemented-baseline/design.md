## Context

The canonical spec directory was never populated. Implemented behavior, older proposals and later deltas diverged. This documentation migration establishes a supported baseline without changing the app or treating every old requirement as complete.

## Decisions

### User-confirmed behavior

On 2026-11-15 the user explicitly selected the current dashboard/navigation, immediate interpretation, offline share preparation, install-time caching of all decks, separate Text/JSON export choices and question-first saved detail. These decisions supersede conflicting historical text. Offline preparation is not a promise of delivery; eager caching attempts are not a promise that incomplete downloads are available offline.

### Baseline versus pending work

Use committed primary implementation at `f26a1aa` and existing tests as evidence. Do not incorporate uncommitted CTA styling or browser-fixture work. The canonical setup baseline describes existing random-reading behavior; the specified-card change continues to describe the complete chosen-card feature even though much of its implementation has landed.

Keep missing autofocus, deck arrow-key navigation, unavailable history-image fallback, reduced-motion crossfade, excerpt-budget verification and unresolved deck-preview/count-layout choices in the active UI change and Beads epic `card-reader-codex-y5l`. Keep real iOS/Android/desktop share acceptance in the active PWA change and `card-reader-codex-e4v`, and its unfinished top-of-Settings help placement in `card-reader-codex-zsp`. Do not mark those changes complete or their historical checklists passed.

### Rebase deltas without losing intent

Canonical capabilities contain implemented requirements using names that active MODIFIED deltas can target. Older changes retain only their remaining deltas; their proposal/design/checklist documents are explicitly historical where superseded. Git history preserves the original full deltas. Rebase newer setup titles to New Reading, not dashboard Home, and remove obsolete random interpretation gating.

### Lifecycle and validation

Archive this completed documentation/bootstrap change to populate canonical specs. Keep incomplete feature changes active. Beads, not new Markdown checklists, records implementation and acceptance work. Validate all specs/changes strictly, audit every MODIFIED target against the baseline, run relationship health checks and obtain independent review before committing. Existing runtime tests are evidence, not proof of unrun physical-platform acceptance.
