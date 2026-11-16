## Why

Most presentation work from this historical proposal is implemented and is now represented by canonical setup, cinematic reveal and journal capabilities. Reconciliation found remaining requirements that must not be silently dropped or described as complete.

## What Changes

- Add deliberate fresh-setup question autofocus without stealing focus on preserving refreshes.
- Add arrow-key navigation between setup deck tiles while retaining native activation.
- Add history face-image load failure/cardback fallback handling.
- Add the explicitly requested reduced-motion reveal crossfade, preserving already-face-up chosen entry.
- Verify and satisfy the approximately 120-character journal excerpt intent rather than assuming CSS line clamping proves it.

## Capabilities

### New Capabilities
- None. The implemented portions have been promoted into canonical capabilities.

### Modified Capabilities
- `home-screen-ritual-flow`: Initial focus and deck arrow-key navigation.
- `card-reveal-cinematic`: Reduced-motion crossfade enhancement.
- `history-journal-view`: Unavailable-image fallback and excerpt-budget verification.

## Impact

Remaining work is tracked in Beads epic `card-reader-codex-y5l`, with five implementation/verification leaves still open. The user confirmed retaining first-card-face previews with cardback fallback and responsive count-button wrapping, resolving the artwork/count-layout tasks without runtime changes. Those decisions supersede the older cardback-only and single-row-at-all-widths intents. This change remains active; it is not archived as fully implemented. Original full deltas remain in Git history and the retained design document is historical context. New Reading means `/new`, not the separate Home dashboard. Newer chosen-reading work remains a separate active change and does not remove these obligations.
