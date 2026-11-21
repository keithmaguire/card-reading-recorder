## ADDED Requirements

### Requirement: Authored design definitions SHALL have one authoritative location

The application SHALL use `web/design/` as the authoritative source directory for browser visual styling, shared design tokens, visual layout and motion policy, browser Email-preview and native image-panel presentation, portable standalone HTML-file style definitions, browser/PWA brand metadata and UI icon artwork. Application renderers SHALL retain semantic structure and behavior while referencing named classes or central design definitions. The system SHALL use plain CSS, JavaScript and HTML without requiring SCSS, Jinja, a CSS framework, a template engine or a bundler for this consolidation.

#### Scenario: Locate a browser design decision
- **WHEN** a maintainer needs to change typography, colors, spacing, decoration, responsive presentation or animation policy
- **THEN** its authoritative definition is in `web/design/`, rather than a literal embedded in application templates or event handlers
- **AND** named reusable tokens or component rules identify its purpose

#### Scenario: Preserve behavior while relocating design
- **WHEN** presentation definitions are moved to the central directory
- **THEN** reading setup, card selection/order, reveal/zoom behavior, saved readings and export formats remain unchanged
- **AND** approved visual refinements are preserved rather than replaced with a new theme

### Requirement: Design documentation SHALL identify ownership and editing workflows

`web/design/README.md` SHALL document directory entry points, token categories, component/selector ownership, plain-text Email versus browser preview/image-panel and portable HTML-file presentation, layout/motion policies, branding/artwork, generated outputs and regeneration commands, permitted runtime exceptions and verification commands. Root project documentation SHALL link to this guide. Documentation SHALL reflect implemented sources, not describe a migration as complete before it is integrated.

#### Scenario: Find the right design source
- **WHEN** a maintainer wants to restyle a mode selector, primary start action, zoom caption or browser Email image-panel presentation
- **THEN** the guide identifies the relevant central source and how it is consumed
- **AND** it explains how to verify responsive, accessibility, offline and email consequences

#### Scenario: Change a central design token
- **WHEN** a maintainer changes a reusable token
- **THEN** the guide identifies affected surfaces and relevant verification commands without requiring a search through unrelated business logic

### Requirement: Runtime measurements SHALL be distinct from authored design policy

Application code MAY calculate measured widths, card indices/counts and resulting geometry and pass those values to documented CSS custom properties. Pure layout algorithms and functional limits MAY remain outside `web/design/`. Authored visual thresholds, typography, spacing and motion constants SHALL be defined centrally. Runtime exceptions SHALL be narrowly documented and tested; they SHALL NOT permit fixed design literals merely because they occur inside a calculation.

#### Scenario: Resize a responsive card strip
- **WHEN** viewport or container dimensions change
- **THEN** application code may measure the container and compute geometry using centrally defined visual policy
- **AND** it passes measured results to declared CSS custom properties without defining a second set of aesthetic sizing defaults

#### Scenario: Introduce a stray presentation literal
- **WHEN** a change adds an authored browser inline color, font, margin, motion timing or other design definition outside the central source
- **THEN** an automated ownership check fails and identifies the offending source
- **AND** legitimate documented runtime data continue to pass

### Requirement: Browser Email-preview and image-panel presentation SHALL be centrally authored

Single-reading and archive browser Email-preview and separate native image-panel styles SHALL be authored in central browser CSS. Email SHALL remain plain text under the approved `plain-text-email-sharing` contract; centralization SHALL NOT restore styled HTML Email/EML output or require a standalone email style module. The distinct approved standalone HTML-file export SHALL retain centrally authored portable style definitions embedded in its document without remote dependencies; this SHALL NOT change the plain-text mailto body. The plain-text versus browser-presentation boundary SHALL be documented. Centralization SHALL preserve escaping, prepared subject/body equality, full selectable text, safe native image access, reading/card order and existing Text/Message formats, saved JSON record schemas and approved standalone HTML-file content and image ordering.

#### Scenario: Inspect prepared text email independently of images
- **WHEN** a user prepares single-reading or selected-archive Email without loading images
- **THEN** its full plain-text content matches the prepared preview
- **AND** browser styling remains separate from the mailto draft body

#### Scenario: Adjust email presentation
- **WHEN** a maintainer changes a browser Email-preview or native image-panel visual definition
- **THEN** that change is made in central browser CSS rather than duplicated in application templates
- **AND** tests continue to verify text/preview equality and ordered native image associations for single and archive sharing

### Requirement: Branding and platform outputs SHALL not duplicate authored sources

Browser/PWA theme metadata, icon artwork and visual brand definitions SHALL have authoritative sources in `web/design/`. Files or metadata regions retained elsewhere for platform requirements or URL compatibility SHALL be derived outputs or direct references, documented with their source and generation process. A dependency-free check SHALL detect stale generated outputs without modifying files during tests. Deck artwork/manifests and user content are not UI design sources and MAY remain in their existing content locations.

#### Scenario: Update installed-app branding
- **WHEN** a maintainer changes the central theme color or PWA artwork
- **THEN** the documented generation or reference workflow updates the appropriate HTML/manifest/icon outputs
- **AND** a verification check fails if a derived output differs from its authoritative source

#### Scenario: Preserve icon identity and attribution
- **WHEN** UI/PWA artwork moves to the design directory
- **THEN** app installation, required icon sizes, tested asset URLs and existing attribution/licensing remain intact

### Requirement: Central design resources SHALL remain available offline

The application SHALL load central design resources through its actual HTML/module/CSS/asset references. All required runtime design resources SHALL be included in shell precaching or an explicitly tested equivalent. Coverage SHALL include transitive JavaScript, CSS imports and referenced UI assets. Runtime migrations SHALL update the shell version while preserving existing deck-cache ownership and migration rules. Browser fixtures SHALL serve the same design resources as the application.

#### Scenario: Reload the redesigned source layout without a server
- **WHEN** a fully prepared app is reloaded with its local server unavailable
- **THEN** browser styles, required design modules and UI artwork load from cache
- **AND** chosen/random setup, zoom, saved detail and share previews retain their intended presentation

#### Scenario: Add a new design dependency
- **WHEN** a new runtime module, stylesheet, CSS import or referenced UI asset is introduced
- **THEN** coverage detects whether it is missing from offline resources
- **AND** browser-fixture asset discovery includes it without relying on the old flat `web/` layout

### Requirement: Consolidation SHALL preserve visual hierarchy and interaction accessibility

The migration SHALL retain approved zoom identity/hint separation and mode-selector/primary-action separation. It SHALL preserve visible keyboard focus, selected and disabled states, responsive layout, readable contrast, existing touch controls and reduced-motion behavior. Basic `npm test` SHALL remain browser-optional; separate repeatable browser checks SHALL validate the integrated design resources.

#### Scenario: Inspect a zoomed card on a narrow screen
- **WHEN** a user opens a zoomed card with or without reduced motion
- **THEN** card identity/count remain distinct from smaller navigation hints and the presentation fits the viewport
- **AND** existing arrow, swipe and close interactions remain available

#### Scenario: Choose a mode and start a reading
- **WHEN** a user interacts with Random draw or Choose cards using keyboard or pointer
- **THEN** those controls select setup mode without starting a reading
- **AND** a physically separated, visually distinct primary Draw cards or Start reading action starts only a valid reading
