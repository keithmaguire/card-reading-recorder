## MODIFIED Requirements

### Requirement: Share actions SHALL expose explicit format and channel choices
Single-reading and archive share sheets SHALL offer separate Save as Text, Save as HTML, Send as Message and Send as email actions with helper text and prepared previews. Save as JSON and JSON preview SHALL no longer be visible options. Send as email SHALL be a native mailto anchor using the same base primary-button typography, border, padding, radius, colors, shadow, focus, hover and disabled styling as other primary actions, while retaining native keyboard activation. Archive sharing SHALL allow selecting which readings to include. Email activation SHALL leave the sheet, archive selection, full text and separate image access available.

#### Scenario: Select archive readings
- **WHEN** the user selects a subset of readings and prepares an archive share
- **THEN** only those readings are included, retaining each reading's card order

#### Scenario: Inspect prepared content
- **WHEN** the user previews an action
- **THEN** the preview represents the same prepared text, HTML file, message attachments or email plain text used by that action
- **AND** HTML preview uses the exact memoized download document in a sandboxed iframe without scripts or same-origin privileges

### Requirement: Share actions SHALL apply deterministic capability fallbacks
Share preparation SHALL use actual platform capabilities rather than an online-only gate. Native message/file sharing SHALL be used where supported. If message sharing is unavailable, guidance and file export SHALL remain available. Email SHALL use an ordinary mailto link containing the full prepared plain-text body and subject to open an editable, unsent draft, independent of navigator.share/canShare and without image preparation before handoff. Email SHALL NOT generate/download EML, send mail automatically or require backend/OAuth integration. Mail-handler availability SHALL NOT be claimed detectable; no unsupported-device or successful-send claim SHALL be made. Full text SHALL remain manually selectable with guidance for missing handlers and mailto/client length limits. Cancelling native share SHALL preserve state without an error condition. HTML file image preparation SHALL be separately memoized, independent of Web Share file capability and SHALL NOT delay Email or alter Message capability decisions.

#### Scenario: Native message sharing unavailable
- **WHEN** the platform lacks a suitable native share capability
- **THEN** the application explains the limitation and leaves Text/HTML export available

#### Scenario: Native email-file sharing unavailable
- **WHEN** the platform cannot share files natively
- **THEN** text Email remains available as a real mailto link without an EML download
- **AND** selectable full text remains available if the configured handler cannot use the link

#### Scenario: User cancels sharing
- **WHEN** the user cancels the native share sheet
- **THEN** reading state is preserved and cancellation is not treated as a failed reading or save

### Requirement: Share payloads SHALL preserve established formats and ordering
Text/HTML exports SHALL use deterministic sanitized names derived from reading/deck/date or archive timestamp with .txt/.html extensions respectively. HTML SHALL be a standalone complete document containing the complete prepared Unicode/multiline text and ordered full-source embedded card images for the single reading or exactly selected archive readings. It SHALL require no app host, remote styles, fonts, scripts or images. All dynamic text and attributes SHALL be escaped; only verified inert raster image data URLs SHALL be embedded, never SVG or arbitrary source URLs. Missing or failed images SHALL retain visible card association and an explicit unavailable notice without losing text or claiming complete images. Async HTML preview/download SHALL not publish after sheet close or archive selection changes; empty selection SHALL not export. Changing only preview mode SHALL not cancel a valid download snapshot. Existing persisted JSON reading records, versions, mode-neutral fields and card ordering SHALL be preserved; removal of JSON export UI SHALL NOT migrate or delete saved records. Message bodies SHALL use prepared text and supported ordered image attachments. Email subject/body and preview SHALL derive from the same prepared payload; archive email SHALL not require card images. Mailto query values SHALL preserve complete Unicode and multiline body content without silent truncation or arbitrary input limits, escape query delimiters and prevent CR/LF subject-header or recipient/query injection. HTML files are distinct from plain-text Email and SHALL NOT restore HTML Email or EML.

#### Scenario: Export a reading or archive
- **WHEN** a reading or selected archive is exported through Text or HTML
- **THEN** its established content and card order and sanitized deterministic filename are preserved, with a complete standalone document for HTML

#### Scenario: Prepare a long or adversarial email
- **WHEN** prepared content contains long multiline Unicode, query delimiters or subject CR/LF
- **THEN** decoded mailto body equals the full preview text, the subject remains a single header and no extra query fields or recipients are introduced

#### Scenario: Open an HTML file without the application server
- **WHEN** a downloaded HTML file is opened with the server unavailable
- **THEN** full prepared text and embedded available images remain readable in order with no remote dependencies
- **AND** unavailable images show notices at the associated card positions

#### Scenario: Cancel pending HTML preparation
- **WHEN** the sheet closes or archive selection changes while HTML preparation is pending
- **THEN** stale HTML is neither published nor downloaded, even if the selection later returns to its original value
