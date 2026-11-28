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
Creation and edit dates SHALL be separately labelled in saved detail and Text/HTML exports. Persistence and prepared sharing payloads SHALL preserve the optional timestamp array exactly; legacy saved records lacking it SHALL require no migration. Storage normalization SHALL reject invalid timestamp arrays. Legacy JSON restore obligations are superseded by remove-legacy-json and SHALL NOT be promoted during archive. Complete interpretation Unicode and existing carriage returns SHALL survive no-op editing, persistence and exports. Supported native input provenance SHALL preserve line-ending spellings outside the edited range; newly entered line breaks MAY be LF. HTML SHALL remain escaped, portable and ordered.

#### Scenario: Persist and share editing metadata
- **WHEN** an edited record is reloaded and shared
- **THEN** its complete interpretation, original creation date, ordered cards and edit timestamps survive exactly without a restore API

#### Scenario: Load invalid or legacy metadata
- **WHEN** storage contains legacy records without edit timestamps or malformed timestamp arrays
- **THEN** legacy records retain their supported original shape while storage normalization rejects malformed audit arrays
