## Purpose

Support completing saved readings across sessions by explicitly editing only their interpretations and retaining dates of successful edits without storing rollback revisions.

## ADDED Requirements

### Requirement: Saved interpretations SHALL have explicit edit and save actions
Saved detail SHALL offer Edit interpretation, a native multiline textarea, Save changes and Cancel. Only interpretation SHALL be editable; question, deck and ordered card snapshots SHALL remain fixed. Empty or incomplete interpretation SHALL remain valid both here and on the existing explicit Save Reading action. Existing new-reading draft autosave SHALL remain independent. Editing and local saving SHALL work offline.

#### Scenario: Continue an unfinished saved reading
- **WHEN** a user saves a reading with an empty or incomplete interpretation and reopens it later
- **THEN** Edit interpretation permits continuing the text and explicitly saving changes without redoing the reading

### Requirement: Successful changed saves SHALL preserve identity and record edit times
A changed successful save SHALL replace the same saved record, preserving id, createdAt, question, deck, ordered card snapshots and final order. It SHALL append exactly one canonical ISO timestamp with milliseconds to optional editTimestamps. No-op saves SHALL exit without writing or appending. Old records without this property SHALL remain absent until a changed save. History SHALL remain ordered by creation rather than edit time. Full prior revisions and rollback SHALL NOT be introduced.

#### Scenario: Save and reopen an edited reading
- **WHEN** a changed interpretation is successfully saved and reopened
- **THEN** the same record retains its original fixed fields and creation date, the new interpretation, and one additional edit timestamp after any previous timestamps

#### Scenario: Save unchanged text
- **WHEN** the editor contains no substantive change, including native textarea-only line-ending normalization
- **THEN** the original exact interpretation remains and no write or edit timestamp is added

#### Scenario: Edit an older reading
- **WHEN** a reading created before another reading is edited later
- **THEN** their History ordering continues to follow creation dates

### Requirement: Cancellation and failures SHALL NOT overwrite saved readings
Cancel and route navigation SHALL NOT commit edits. Changed input SHALL receive a discard warning before leaving. Failed persistence SHALL retain the original record and pending editor text for retry. Only a successful changed save SHALL publish new in-memory state and an edit timestamp.

#### Scenario: Cancel or navigate away
- **WHEN** a user cancels or confirms discarding changed editor input while navigating
- **THEN** the saved interpretation and timestamps remain unchanged

#### Scenario: Retry after storage failure
- **WHEN** persistence fails and the user subsequently retries successfully
- **THEN** the original remains unchanged until that successful retry, which commits the pending interpretation and exactly one timestamp

### Requirement: Edit records SHALL survive compatible persistence and sharing
Creation and edit dates SHALL be separately labelled in saved detail and Text/HTML exports. Internal JSON output and strict legacy import SHALL roundtrip the optional timestamp array exactly; legacy records lacking it SHALL require no migration. Invalid timestamp arrays SHALL reject import and timestamp-only differences SHALL be conflicts rather than silently overwritten or discarded. Complete interpretation Unicode and existing carriage returns SHALL survive no-op editing, persistence and exports. Supported native input provenance SHALL preserve line-ending spellings outside the edited range; newly entered line breaks MAY be LF. HTML SHALL remain escaped, portable and ordered.

#### Scenario: Export and import editing metadata
- **WHEN** an edited record is exported and imported
- **THEN** its complete interpretation, original creation date, ordered cards and edit timestamps survive exactly, with a timestamp-only same-ID difference reported as a conflict

#### Scenario: Import invalid or legacy metadata
- **WHEN** legacy records without edit timestamps or records with malformed timestamp arrays are imported
- **THEN** the legacy records retain their supported original shape while malformed audit arrays are rejected before persistence
