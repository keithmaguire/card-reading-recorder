## Current completion status

Per parent acceptance context, `card-reader-codex-4gq` and all leaves are closed, including zoom identity `.8` and mode/CTA `.9`. This change is ready for official archive. Separate completed UI focus `y5l.1` and crossfade `y5l.4` are consolidated for promotion, not attributed to the original `n32` request. See [completion provenance](completion-provenance.md) and [verbatim original artifacts](original-artifacts.md). No physical-platform or assistive-technology certification is claimed.

## Historical proposal (status statements below superseded)

The original impact/acceptance status is retained below as historical context, not current unfinished work.

## Why

Users should be able to record a reading using cards they specify, including cards drawn from a physical deck, rather than having to accept an application-generated random draw.

## What Changes

- Add mutually exclusive Random draw and Choose cards modes to New Reading; retain Random draw as the default.
- In Choose cards mode, provide a searchable visual gallery from the selected deck and an ordered selection that can be reordered before starting.
- Retain the required question and 1–7 unique cards from one deck. Require exactly the requested card count before starting; never fill manually chosen readings with random cards.
- Start chosen-card readings face-up with interpretation available, without a reveal step.
- Reuse existing reading detail, history, save and share behavior without recording or exporting the selection mode.

## Capabilities

### New Capabilities

None. This extends the existing reading flow.

### Modified Capabilities

- `reading-ui-pages-and-navigation`: Add mode selection, searchable manual selection, ordering and validation; distinguish chosen-card entry from random reveal; keep persistence and exports mode-neutral.
- `home-screen-ritual-flow`: Extend the sequential setup with mode selection and conditional card selection.
- `card-reveal-cinematic`: Apply reveal animations only to face-down random cards; chosen cards enter face-up.

## Impact

- Core draft state, reading setup, gallery, ordering and chosen Draw entry implementation has landed, but mode/CTA refinement and online/offline/keyboard browser acceptance remain unfinished.
- No backend changes, new route requirement, saved-reading schema migration, export schema changes or history badges.
- Existing random readings remain the default and retain their reveal flow.
- The original specification work was tracked by `card-reader-codex-n32`; current implementation/acceptance is tracked by Beads epic `card-reader-codex-4gq`. This remains an active change, not an assertion that all acceptance passed. No duplicate Markdown implementation checklist is maintained.
