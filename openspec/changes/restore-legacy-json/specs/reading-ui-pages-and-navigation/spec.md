## ADDED Requirements

### Requirement: Restore legacy JSON with explicit confirmation
Settings SHALL accept only existing version `1.0` `{reading}` and `{readings}` JSON envelopes. Raw records SHALL be strictly validated before any normalization, without coercion or dropped records. Invalid archives SHALL fail as a whole with indexed errors. Full question/interpretation Unicode and carriage returns and card order SHALL be preserved. Unavailable deck IDs SHALL remain valid snapshots; unsafe image protocols SHALL be rejected.

#### Scenario: Preview and cancel
- WHEN a valid file is selected
- THEN escaped questions and added/identical/conflicting counts are previewed
- AND explicit Confirm and Cancel controls are offered without changing history or drafts.

#### Scenario: Confirm a merge
- WHEN Confirm is selected
- THEN merge planning is repeated against current history
- AND identical same-ID records are deduplicated including within the file
- AND conflicting same-ID records are never overwritten or assigned new IDs
- AND a single guarded storage write succeeds before application state changes.

#### Scenario: Failure or stale read
- WHEN history is unreadable or writing fails
- THEN history and draft remain unchanged and actionable feedback is shown.
- WHEN the route departs or a newer file is selected
- THEN stale file-read completions cannot create a preview or import records.
