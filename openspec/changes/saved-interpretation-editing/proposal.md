## Why

A reading need not be completed in one session. Users need to save incomplete interpretations, continue them later, and see when successful edits were saved without redoing cards or keeping rollback versions.

## What Changes

- Retain explicit Save Reading with empty/incomplete interpretation allowed.
- Add Edit interpretation, Save changes and Cancel on saved detail; fixed question, deck and ordered cards remain read-only.
- Update the same record only after successful persistence and retain its creation date.
- Append one date/time per changed successful save; no-op, cancel and failed saves append nothing.
- Show creation and edit dates distinctly and preserve optional edit timestamps across persistence and sharing (restore obligations superseded by remove-legacy-json).
- Preserve backward compatibility, offline editing, native multiline input and independent unfinished-reading recovery.

## Capabilities

### New Capabilities

- `saved-interpretation`: Explicit saved-interpretation editing with fixed reading identity, optional audit timestamps and transactional persistence.

### Modified Capabilities

None. The new capability extends the saved record with optional edit timestamps; earlier selection-mode-neutral requirements continue to prohibit selection-mode metadata and are not a prohibition on this explicitly approved audit field.

## Impact

Saved-detail UI, interpretation editing helper, storage normalization, Text/HTML metadata and offline shell resources are affected. No revisions, rollback, question/deck/card editing, external service, or destructive migration is introduced. Beads `card-reader-codex-ycs` tracks implementation and acceptance; no Markdown task checklist is maintained.
