## MODIFIED Requirements

### Requirement: Share payloads SHALL preserve established formats and ordering
Text/HTML exports SHALL use deterministic sanitized names derived from reading/deck/date or archive timestamp with .txt/.html extensions respectively. HTML SHALL be a standalone complete document containing the complete prepared Unicode/multiline text and ordered full-source embedded card images for the single reading or exactly selected archive readings. HTML SHALL present that content as structured fields rather than a duplicate flat Text dump: each reading SHALL have its actual question as a strong top heading, quiet date/deck/card-count metadata, then its ordered cards in one horizontal row, then its complete verbatim interpretation beneath. Interpretation content SHALL NOT be stripped or rewritten, including numbered card names, whitespace, CR/CRLF/LF and Unicode; empty interpretation SHALL have a clean explicit message. Archive entries SHALL repeat the same hierarchy with clear article separators, exclude unselected readings and retain export timestamp when present. Question, deck, date, card count, card position/name and export timestamp values SHALL remain complete, with CR preserved through both HTML parsing levels. HTML SHALL use a tasteful warm-paper/ink presentation, clear serif question typography, comfortable body line height, restrained accents/dividers, generous responsive padding and bounded text width. One through seven cards SHALL remain in a single row, balanced on desktop-sized viewports. When the row exceeds a narrow viewport, it SHALL scroll horizontally rather than stack or illegibly squash/crop cards; its first and last cards SHALL be reachable and the document SHALL NOT overflow horizontally. Full-source card faces SHALL be centered, bounded and uncropped using contain sizing, with legible complete wrapping captions below. Missing images SHALL retain the same card slot and associated caption/notice. Long questions and names SHALL wrap without clipping or truncation. It SHALL require no app host, remote styles, fonts, scripts or images. All dynamic text and attributes SHALL be escaped; only verified inert raster image data URLs SHALL be embedded, never SVG or arbitrary source URLs. Missing or failed images SHALL retain visible card association and an explicit unavailable notice without losing text or claiming complete images. Async HTML preview/download SHALL not publish after sheet close or archive selection changes; empty selection SHALL not export. Changing only preview mode SHALL not cancel a valid download snapshot. Existing persisted JSON reading records, versions, mode-neutral fields and card ordering SHALL be preserved; removal of JSON export UI SHALL NOT migrate or delete saved records. Message bodies SHALL use prepared text and supported ordered image attachments. Email subject/body and preview SHALL derive from the same prepared payload; archive email SHALL not require card images. Mailto query values SHALL preserve complete Unicode and multiline body content without silent truncation or arbitrary input limits, escape query delimiters and prevent CR/LF subject-header or recipient/query injection. HTML files are distinct from plain-text Email and SHALL NOT restore HTML Email or EML. Text and Email payload formats SHALL remain unchanged by HTML layout; HTML preview SHALL use the exact memoized download bytes in its empty-sandbox iframe without scripts or same-origin privileges.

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

#### Scenario: Read the structured standalone export
- **WHEN** a single reading or multiple selected archive entries are exported
- **THEN** every entry shows question above all cards, captions below uncropped faces and full interpretation below all figures, without a duplicate flat Text dump
- **AND** complete metadata and archive export timestamp remain discreetly visible while unselected readings are excluded

#### Scenario: Scroll a seven-card reading at narrow widths
- **WHEN** the downloaded file is viewed at 320, 390 or 1024 pixels
- **THEN** all seven figures share one top axis and question/card/interpretation hierarchy is retained
- **AND** at narrow widths only the card row overflows horizontally and the first and last cards can be reached; at desktop width the balanced row fits

#### Scenario: Preserve interpretation and hostile fields through preview and file parsing
- **WHEN** content contains mixed CR/CRLF/LF, Unicode, HTML delimiters, numbered card names or a thousand-line interpretation
- **THEN** parsed structured reading-body text equals the source interpretation verbatim, all dynamic metadata and captions retain their full values and preview equals download bytes
- **AND** active user HTML never executes and corrupt HTTP-200 raster resources get associated unavailable notices rather than embedded images

#### Scenario: Export an empty interpretation
- **WHEN** a reading has no interpretation text
- **THEN** a clean explicit message appears beneath its card row without fabricated or duplicated reading content
