## ADDED Requirements

### Requirement: Explicit unfinished-reading recovery
The application SHALL maintain at most one versioned local unfinished-reading slot, separate from saved history, recording ordinary/practice origin and setup/draw stage. It SHALL NOT automatically recover a draft on startup. Home SHALL offer Resume unfinished reading and a confirmed Discard action. Fresh New Reading and cold Practice Query SHALL retain their fresh behavior. Untouched fresh setup SHALL NOT overwrite an existing recoverable slot.

#### Scenario: Recover a draw
- GIVEN a valid persisted draw with ordered card snapshots, reveal state and interpretation edits
- WHEN the user selects Resume unfinished reading on Home
- THEN the application restores those values without drawing replacement cards and validates before reconstructing in-memory Start authority.

#### Scenario: Deck is unavailable
- GIVEN an otherwise valid draft whose deck is unavailable
- WHEN the user resumes it
- THEN setup preserves the question and provides correction guidance, without substituting cards.

### Requirement: Bounded and guarded persistence
The application SHALL persist only allowlisted setup/card/reveal/interpretation data, never runtime authority, pending operations or viewer state. It SHALL validate versions, shape, card order and reveal indices before recovery. Unsupported or malformed drafts SHALL be rejected with actionable feedback and a Discard option. Actual mutations including zoom reveals SHALL be debounced, with pagehide flushing pending changes. Storage failures SHALL be caught and reported without destroying active edits or bypassing saved-history readability protection.

#### Scenario: Successful saved reading
- WHEN the saved-history write succeeds
- THEN the pending draft write is cancelled before draft removal, and removal failure is reported separately from saved-reading success.

#### Scenario: Failed save or abandonment
- WHEN the saved-history write fails
- THEN the unfinished draft is retained.
- WHEN the user confirms Discard or starts fresh
- THEN stale debounced writes cannot resurrect the abandoned state.
