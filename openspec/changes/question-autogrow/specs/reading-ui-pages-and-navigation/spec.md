## ADDED Requirements

### Requirement: Full question visibility
New Reading and Practice setup question textareas SHALL grow and shrink to show their full content without internal scrolling or an arbitrary length cap, including prefilled Practice, Edit setup, and resumed unfinished questions. Viewport rewrapping SHALL recalculate sizing. Native CSS content sizing MAY be used, but a measured fallback SHALL work without field-sizing support.

Sizing SHALL preserve native Enter, paste, deletion, focus, selection, question persistence, and primary action access through page scrolling. Interpretation editor fields SHALL remain unchanged. Sizing SHALL not install per-render global listeners or retain stale setup DOM.

#### Scenario: Input and viewport changes
- **WHEN** a user inserts long or multiline text, pastes, deletes, or resizes between narrow and wide viewports
- **THEN** the whole question remains visible, the field shrinks after deletion or wider wrapping, and the primary action remains reachable through page scrolling

#### Scenario: Existing content
- **WHEN** Practice, Edit setup, or Resume opens a prefilled question
- **THEN** its full content is visible without changing saved text or focus behavior
