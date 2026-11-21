## MODIFIED Requirements

### Requirement: Settings SHALL expose defaults, guidance and cache controls
Settings SHALL expose default deck/count, per-deck cache status, clear-cache and archive-sharing controls. Installation/offline guidance for iOS, Android and desktop SHALL appear at the top of Settings before the main settings controls and deck library, as originally requested. Instructions for adding valid deck folders SHALL remain available within Settings, without requiring a separate help route.

#### Scenario: Find guidance before settings controls
- **WHEN** the user opens Settings
- **THEN** installation/offline help is presented at the top before the main controls and deck library

#### Scenario: Update defaults
- **WHEN** the user changes default deck or card count
- **THEN** the defaults are saved for future New Reading sessions

### Requirement: Share actions SHALL apply deterministic capability fallbacks
Share preparation SHALL use actual platform capabilities rather than an online-only gate. Native message/file sharing SHALL be used where supported. If message sharing is unavailable, guidance and file export SHALL remain available. Email SHALL use an ordinary mailto link containing the complete prepared subject and plain-text body for an editable, unsent draft, independent of navigator.share/canShare or image preparation. Email SHALL NOT generate/download EML, send mail automatically or require backend/OAuth integration. Mail-handler availability SHALL NOT be claimed detectable; no unsupported-device or successful-send claim SHALL be made. Full text SHALL remain manually selectable with guidance for missing handlers and client URI limits. Subject CR/LF SHALL be made header-safe and query values SHALL be escaped without truncating the body. Email activation SHALL preserve the sheet and archive selection. Optional separate native image access SHALL preserve full-source reading/card associations and order for exactly selected readings, reject unsafe URL protocols, escape labels and explain variable native copy/paste support with save-and-attach fallback; it SHALL NOT use programmatic clipboard permissions or imply images are included in Email. Cancelling native share SHALL preserve state without an error condition. HTML file image preparation SHALL be separately memoized, independent of Web Share file capability and SHALL NOT delay Email or alter Message capability decisions. The Email anchor SHALL say Send as email and reuse base primary-button styling. Save as HTML and HTML preview SHALL replace JSON UI options in both sheets without changing saved JSON records. HTML files SHALL contain complete prepared text and ordered embedded full-source inert raster images for exactly selected readings, independent of Web Share capabilities; unavailable images SHALL show associated notices. HTML preview SHALL use the exact memoized download document in a sandboxed iframe without scripts or same-origin privileges. Dynamic HTML content SHALL be escaped and no remote dependencies, SVG or arbitrary image URLs SHALL be embedded. Pending HTML publication/download SHALL be invalidated by sheet close or archive selection changes, and empty selection SHALL not export. Plain-text Email SHALL remain distinct from HTML file output. Under the USER-approved polished-html-layout change, HTML SHALL structure each selected entry as its actual question heading, quiet date/deck/card-count metadata, one ordered horizontal card row with complete captions below bounded uncropped faces, then complete verbatim interpretation, with a clean message for empty text and clear archive separators. HTML SHALL NOT duplicate the flat Text dump or strip/rewrite interpretation containing numbered card names. Complete Unicode and CR/CRLF/LF SHALL survive both HTML parse levels in all dynamic fields; archive export timestamp SHALL be retained when present. Warm-paper/ink styling, serif question headings, comfortable line height, restrained accents, responsive padding and bounded text width SHALL support long wrapping questions/names. One through seven cards SHALL form a balanced single desktop row; when cards exceed a narrow viewport, only the card row SHALL scroll horizontally, without stacking, cropping, illegible squashing or document overflow, with first/last cards reachable. Missing images SHALL retain their slot and associated notice/caption. Text/Email payloads SHALL remain unchanged. These behaviors SHALL be verified on iOS Safari, Android Chrome and a desktop browser before this historical PWA change is archived.

#### Scenario: Native message sharing unavailable
- **WHEN** the platform lacks a suitable native share capability
- **THEN** the application explains the limitation and leaves Text/HTML export available

#### Scenario: Native email-file sharing unavailable
- **WHEN** the platform cannot share files natively
- **THEN** text Email remains available through a real mailto link without EML download
- **AND** selectable full text remains available if the configured handler cannot use the link

#### Scenario: User cancels sharing
- **WHEN** the user cancels the native share sheet
- **THEN** reading state is preserved and cancellation is not treated as a failed reading or save

#### Scenario: Verify actual supported platforms
- **WHEN** acceptance is evaluated on iOS Safari, Android Chrome and a desktop browser
- **THEN** actual device/browser versions and observations confirm supported native paths, capability fallbacks, cancellation, file downloads and offline preparation without claiming unrun checks passed
