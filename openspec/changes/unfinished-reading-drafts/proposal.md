# Unfinished reading drafts

## Why
Reload currently loses unfinished questions, draws and interpretation edits (cym).

## Contract delta
Keep one versioned local unfinished-reading slot, separate from saved history. Home offers explicit Resume unfinished reading and confirmed Discard; startup never automatically restores it. New Reading and Practice Query remain fresh, including cold /practice. Autosave actual setup/draw mutations with debounce and flush on pagehide. Persist only allowlisted setup, origin, stage, card snapshots/order, reveal map and interpretation fields; never persist viewer, pending work or runtime Start authority.

Validate before rebuilding draw authority. Invalid records cannot reach Draw. An unavailable deck preserves the question and returns to setup with guidance, never substitutes cards. Successful saved-history write precedes draft removal; blocked history writes retain the draft. Failed draft removal has distinct feedback. Cancel pending writes on save, discard and fresh setup to prevent resurrection. Guard browser storage failures with actionable feedback; preserve the historyReadable gate.

## Evidence
Bounded Node module negative/race tests plus real app VM paths; parent runs browser journey and independent persistence/contract review before integration. No design-policy changes.
