## Current completion status

Per parent acceptance context, chosen-reading `4gq` and its leaves are closed, including zoom identity `.8` and mode/CTA `.9`. Focus `y5l.1` and crossfade `y5l.4` were separately completed and transferred from UI; the chosen origin remains `n32`. See [completion provenance](completion-provenance.md) and [original artifacts](original-artifacts.md). The active/unfinished and future-test wording below records the earlier design stage, not current status. This docs operation does not rerun acceptance or certify physical platforms/assistive technology.

## Historical design (current status above takes precedence)

## Baseline reconciliation — 2026-11-15

This remains an active change: core implementation has landed, but browser/offline/keyboard acceptance and the separate mode/primary-action refinement are unfinished. Canonical specs now describe the verified committed baseline. The user confirmed that New Reading is `/new` (Home remains a dashboard) and interpretation is immediately available for random as well as chosen readings. References below to Home/New Reading mean the setup, not the dashboard. The matching deltas use canonical requirement names. Remaining initial-focus implementation is tracked in `card-reader-codex-y5l.1`; do not infer its completion from the scenario text.

## Context

The existing app creates readings by randomly drawing cards from a selected deck. The clarified requirement adds an all-chosen alternative, not a mixture of chosen and random cards. Users confirmed a searchable gallery, selection-order positions with reordering, 1–7 unique cards from one deck, immediate face-up display, and no mode metadata in saved readings or exports.

These deltas extend the existing `pwa-ui-pages-and-navigation` and `ui-overhaul-2026` changes. Unrelated legacy specification differences are outside this change.

## Goals / Non-Goals

**Goals:**
- Support random and chosen readings through one setup and interpretation flow.
- Make card identity, selection order, removal and reordering clear on phone and desktop.
- Prevent accidental random replacement, duplicate cards and cross-deck selections.
- Preserve existing saved data and export formats.

**Non-Goals:**
- Mixing random and chosen cards in a reading.
- Multiple decks, repeated cards, reversals, named spreads or additional positions.
- Identifying the mode in history, reading details or exported/shared content.
- Implementing the feature as part of this documentation update.

## Decisions

### Setup sequence and default

Use question → deck → card count and selection mode → optional chosen-card gallery → start. Keep question-first progressive disclosure and Random draw as the initial mode. Mode and card-count controls can share a setup step; a new page or route is not required.

Both modes require a non-whitespace question, one valid deck and a count from 1 through 7 that the deck can supply without duplicates. Random draw retains the existing start/reveal behavior. Choose cards has a Start reading action that requires exactly the requested number of valid selections.

### Searchable gallery and ordered selection

Search filters card display names case-insensitively within the selected deck. Each result shows its face image and display name. Clearly distinguish selected cards and their position numbers. Keep a separate ordered selection visible independently of the search filter, including when the filter has no matches.

Use deck-card identity, not the display name, for uniqueness. Selecting an unselected card appends it; removing a card compacts subsequent positions. Provide explicit move-earlier/move-later controls usable by keyboard and touch. Drag-and-drop may supplement those controls but is not required. Search must never change the selected cards or their order.

### Draft changes and validation

Changing decks clears chosen cards and the gallery search so cards from the previous deck cannot leak into a reading. Changing modes clears chosen cards but retains the question, deck and count. The application must not silently create a random draw when switching to Choose cards.

Changing the requested count retains chosen cards, making the mismatch visible. If the new count is smaller than the selection, require explicit removal; do not silently discard cards. Prevent adding more than the requested count and explain why. Starting remains unavailable for any count mismatch or invalid selection. If the deck cannot supply the requested number of unique cards, show guidance to lower the count or select another deck.

### Start chosen readings face-up

Transfer the ordered chosen cards into the existing reading draft with positions 1 through N. All are face-up on arrival, with no Reveal All control, face-down placeholders or flip-from-back animation. Interpretation is available immediately, and face-up card inspection uses the existing zoom viewer. Entrance animation remains allowed with the existing reduced-motion behavior.

No random draw is performed in Choose cards mode. The existing random reveal flow is unchanged.

### Keep mode ephemeral

Selection mode belongs only to the in-progress setup. Saved readings use the same existing card snapshots and positions for both modes. Do not add a mode field, mode badge, source label or mode text to saved data, history, detail, single-reading or archive exports, or share previews/payloads. Card order is preserved through interpretation, saving and sharing.

### Offline and accessibility

Use the selected deck's already loaded metadata and normal image-cache behavior; manual selection requires no new network API. A complete cached deck supports gallery search, selection and reordering offline.

Gallery selection and ordering must be keyboard accessible, expose selected state and position to assistive technology, and have touch-friendly controls. Responsive layouts must not make reordering depend on drag-and-drop or page-wide horizontal scrolling.

## Validation Approach

Future implementation tests should exercise both modes, search without selection loss, duplicate prevention, count limits and changes, removal/reordering, deck/mode changes, small decks, face-up entry, offline chosen-card setup, and ordered persistence/sharing without mode metadata. Existing random-reading behavior must remain covered.

## Open Questions

None blocking. Labels and layout details may be refined without changing these behavioral requirements.
