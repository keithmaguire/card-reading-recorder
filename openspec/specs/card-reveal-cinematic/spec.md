# card-reveal-cinematic Specification

## Purpose
Define implemented card entrance, random reveal, reduced-motion behavior and shared zoom identity/hint presentation, including long-caption containment. Chosen face-up entry and the unimplemented reduced-motion crossfade are tracked in active changes.

## Requirements

### Requirement: Cards SHALL animate into position on Draw page load
Card slots SHALL use a staggered entrance of approximately 80ms per index, settling without resting rotation. Reduced-motion preference SHALL skip entrance animation. Preserving rerenders and opening zoom SHALL not replay the entrance.

#### Scenario: Enter a draw
- **WHEN** Draw Cards first renders with ordinary motion preference
- **THEN** cards enter sequentially and settle in their final unrotated positions

#### Scenario: Reduced-motion entrance
- **WHEN** Draw Cards first renders with reduced motion preferred
- **THEN** card slots appear in their final position without entrance animation

### Requirement: Card reveal SHALL use a 3D flip animation
Random cards SHALL use front/back faces and CSS 3D transforms for ordinary user-initiated reveal. Under reduced motion the transition SHALL not animate a 3D rotation; the committed baseline changes revealed state without a reveal transition.

#### Scenario: Reveal with ordinary motion
- **WHEN** the user reveals a random card or activates Reveal All
- **THEN** the affected cards animate from cardback to front using the normal flip treatment

#### Scenario: Reveal with reduced motion
- **WHEN** a random card is revealed with reduced motion preferred
- **THEN** its front becomes visible without an animated 3D rotation

### Requirement: Zoom view SHALL display card identity separately from navigation hints
A revealed card's name SHALL be prominently displayed below the image; an unrevealed card SHALL not disclose its name. Context/count SHALL remain primary identity information. Navigation/close hints SHALL be smaller and in a separate block. Long identity text SHALL remain available in a bounded, labelled, keyboard-focusable scroller without covering the image or hints.

#### Scenario: Inspect a revealed card
- **WHEN** a revealed card opens in shared zoom
- **THEN** its name and count/context are distinct from smaller, separated navigation instructions

#### Scenario: Inspect an unrevealed card
- **WHEN** an unrevealed card is reached in zoom
- **THEN** its name is hidden until it is turned over

#### Scenario: Scroll long identity text
- **WHEN** the name/context requires more space than its bounded region provides
- **THEN** keyboard/native touch scrolling can reveal the full identity while hints and the undistorted image remain visible

### Requirement: Zoom backdrop SHALL use a soft vignette gradient
The shared zoom backdrop SHALL use a dark radial-gradient vignette rather than a flat backdrop.

#### Scenario: Open shared zoom
- **WHEN** zoom is open from draw, browsing or saved detail
- **THEN** its backdrop darkens toward the edges with the vignette treatment
