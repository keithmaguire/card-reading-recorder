## ADDED Requirements

### Requirement: Draw SHALL explicitly refresh only a verified generated card list
Draw SHALL provide a native button labelled exactly **Copy card names to interpretation**, only in the unfinished Draw panel, for random and chosen readings online or offline. Each activation SHALL copy current position-ordered face-up names and face-down placeholders using the existing formatter, replacing only an exact verified generated prefix, never appending duplicate generated lists or overwriting authored interpretation. Initial prefill, automatic updates while unedited, and the dirty guard SHALL remain unchanged. Explicit copy SHALL work after typing, individual reveal, Reveal All, and shared-viewer reveal, schedule unfinished autosave, and focus the interpretation with a sensible caret without replacing the textarea node.

#### Scenario: Refresh an untouched prefix followed by notes
- **WHEN** the user appends notes to the initial generated prefix, reveals cards, and activates copy repeatedly
- **THEN** only that prefix is refreshed from current reveal state, with all body bytes including CR, Unicode, blank lines and Cards headers preserved

#### Scenario: Preserve an edited or removed generated list
- **WHEN** the generated prefix cannot be verified because it was changed or removed
- **THEN** all unknown text is retained, a fresh generated prefix is prepended with explanatory feedback, and subsequent presses replace that new prefix idempotently

#### Scenario: Recover unfinished provenance safely
- **WHEN** an unfinished reading is explicitly resumed
- **THEN** draft-only exact-prefix provenance may be restored without changing saved-reading schemas or editors
- **AND** legacy drafts without provenance use only exact known formatter prefixes from at most seven cards and 128 reveal masks, with ambiguous or unmatched text preserved through conservative prepend rather than arbitrary text scanning or regex deletion

#### Scenario: Resume under a repository deployment base
- **WHEN** a random or chosen unfinished reading created under the Pages repository base is autosaved and explicitly resumed after a fresh document load
- **THEN** its card identity, order, reveal state, interpretation and replacement provenance remain intact
- **AND** deployment-equivalent local image paths are compared canonically without rewriting stored paths, including space and Unicode filenames; external paths, traversal and mismatched cards remain rejected

#### Scenario: Recover copy at the supported text boundary
- **WHEN** copy prepends a fallback list to 100,000 characters of existing text or refreshes a verified prefix to a longer current list at the previous total-length boundary
- **THEN** autosave and explicit Resume preserve every existing body byte without truncation, including Unicode and CR
- **AND** the total interpretation limit is 1,048,576 UTF-16 code units (JavaScript `.length`), including generated lists and authored text, regardless of verified, missing, lost or malformed prefix provenance; all other validation bounds remain unchanged
- **AND** manually editing the generated header, autosaving, explicitly resuming, using conservative fallback copy and reloading preserve the complete text exactly while within that total limit

#### Scenario: Refuse a copy that would exceed the total limit
- **WHEN** replacement or conservative prepend would produce more than 1,048,576 UTF-16 code units of total interpretation text
- **THEN** copy refuses before publishing any text or changing provenance, preserves all existing text exactly without truncation, and reports that the user must shorten the interpretation and retry
- **AND** malformed or forged provenance cannot bypass the total validation or copy limit; results exactly at the limit remain supported

#### Scenario: Work offline and retain failures
- **WHEN** a cached random or chosen reading is copied offline or unfinished storage fails
- **THEN** the action remains usable, the shell includes its required modules, and storage failure retains cards and text with existing retry guidance
