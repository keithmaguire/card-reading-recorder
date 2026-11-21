## MODIFIED Requirements

### Requirement: Share actions SHALL expose explicit format and channel choices
Single-reading and archive share sheets SHALL offer separate Save as Text, Save as JSON, Send as Message and text-only Email actions with helper text and prepared previews. Archive sharing SHALL allow selecting which readings to include. Email activation SHALL leave the sheet, archive selection, full text and separate image access available.

#### Scenario: Select archive readings
- **WHEN** the user selects a subset of readings and prepares an archive share
- **THEN** only those readings are included, retaining each reading's card order

#### Scenario: Inspect prepared content
- **WHEN** the user previews an action
- **THEN** the preview represents the same prepared text, JSON, message attachments or email plain text used by that action

### Requirement: Share actions SHALL apply deterministic capability fallbacks
Share preparation SHALL use actual platform capabilities rather than an online-only gate. Native message/file sharing SHALL be used where supported. If message sharing is unavailable, guidance and file export SHALL remain available. Email SHALL use an ordinary mailto link containing the full prepared plain-text body and subject to open an editable, unsent draft, independent of navigator.share/canShare and without image preparation before handoff. Email SHALL NOT generate/download EML, send mail automatically or require backend/OAuth integration. Mail-handler availability SHALL NOT be claimed detectable; no unsupported-device or successful-send claim SHALL be made. Full text SHALL remain manually selectable with guidance for missing handlers and mailto/client length limits. Cancelling native share SHALL preserve state without an error condition.

#### Scenario: Native message sharing unavailable
- **WHEN** the platform lacks a suitable native share capability
- **THEN** the application explains the limitation and leaves Text/JSON export available

#### Scenario: Native email-file sharing unavailable
- **WHEN** the platform cannot share files natively
- **THEN** text Email remains available as a real mailto link without an EML download
- **AND** selectable full text remains available if the configured handler cannot use the link

#### Scenario: User cancels sharing
- **WHEN** the user cancels the native share sheet
- **THEN** reading state is preserved and cancellation is not treated as a failed reading or save

### Requirement: Share payloads SHALL preserve established formats and ordering
Text/JSON exports SHALL use deterministic names derived from reading/deck/date or archive timestamp. Single-reading JSON SHALL retain the existing versioned reading and card-image URL structure; archive JSON SHALL retain version, export timestamp, selected-reading count and readings. Message bodies SHALL use prepared text and supported ordered image attachments. Email subject/body and preview SHALL derive from the same prepared payload; archive email SHALL not require card images. Mailto query values SHALL preserve complete Unicode and multiline body content without silent truncation or arbitrary input limits, escape query delimiters and prevent CR/LF subject-header or recipient/query injection.

#### Scenario: Export a reading or archive
- **WHEN** a reading or selected archive is exported through Text or JSON
- **THEN** its established schema, sanitized deterministic filename, content and card order are preserved

#### Scenario: Prepare a long or adversarial email
- **WHEN** prepared content contains long multiline Unicode, query delimiters or subject CR/LF
- **THEN** decoded mailto body equals the full preview text, the subject remains a single header and no extra query fields or recipients are introduced

## ADDED Requirements

### Requirement: Card images SHALL be available separately through native browser controls
Email preview SHALL distinguish text-only Email from an optional panel labelled Card images—copy or save separately or View card images. The panel SHALL render real lazy img elements from full sources, preserving reading association and card position/name/order for exactly selected readings. Relative and HTTP(S) URLs SHALL be supported; unsafe protocols SHALL NOT become image/open/save links. Labels SHALL be escaped and missing images handled gracefully. Individual safe open/save options SHALL remain available. No programmatic clipboard, conversion or permission dependency SHALL be introduced. Guidance SHALL explain native browser right-click/long-press copy/save, variable copy/paste availability and save-and-attach fallback, without promising automatic email image inclusion.

#### Scenario: Access images without clipboard permissions
- **WHEN** the user opens the optional image panel
- **THEN** real ordered images and safe individual open/save links are available with native-menu and save-and-attach guidance
- **AND** no programmatic clipboard prompt is needed

#### Scenario: Change selection or close during preparation
- **WHEN** the user changes archive selection or closes the sheet while a preview is pending
- **THEN** stale asynchronous content cannot publish into the current or closed sheet
- **AND** empty selection leaves no actionable mailto link or stale image panel
