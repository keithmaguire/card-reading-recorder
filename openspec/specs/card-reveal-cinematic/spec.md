# card-reveal-cinematic Specification

## Purpose
Define implemented card entrance, random reveal, reduced-motion behavior and shared zoom identity/hint presentation, including long-caption containment. Chosen face-up entry and the completed reduced-motion opacity crossfade are promoted through the official specified-card-readings archive, with separate UI refinement provenance retained there.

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
When a card in a random reading transitions from face-down to face-up, the card slot SHALL play a 3D flip animation revealing the card front, subject to the existing reduced-motion fallback. Manually chosen cards SHALL start face-up and SHALL NOT play a face-down-to-face-up reveal animation on entry. Existing entrance animation and face-up zoom inspection SHALL remain available for both modes. Ordinary random reveal SHALL retain front/back faces and CSS 3D transforms. Reduced-motion random reveal SHALL use a short non-3D opacity crossfade. This reveal behavior SHALL not replay entrance or zoom animations. Preserving rerenders and opening zoom SHALL NOT replay entrance animation.

#### Scenario: Reveal with ordinary motion
- **WHEN** the user reveals a random card by tapping/clicking or via Reveal All
- **THEN** the card slot plays a flip animation transitioning from cardback to card front face

#### Scenario: Card flip uses CSS 3D transforms
- **WHEN** a random card is revealed
- **THEN** the animation is implemented using CSS transform-style: preserve-3d with front and back faces

#### Scenario: Reveal with reduced motion
- **WHEN** a random card is revealed and the user has prefers-reduced-motion: reduce set
- **THEN** the card transitions from back to front face without a 3D rotation, using a short opacity crossfade instead

#### Scenario: Chosen cards enter face-up
- **WHEN** a chosen-card reading opens
- **THEN** each card's front face is visible from its first rendered state, without a cardback flash or reveal flip

#### Scenario: Preserve already face-up cards
- **WHEN** a chosen-card reading enters already face-up
- **THEN** no reveal flip or crossfade is introduced on entry

#### Scenario: Chosen-card entrance respects reduced motion
- **WHEN** a chosen-card reading opens with prefers-reduced-motion: reduce set
- **THEN** its face-up cards appear in their final positions without an entrance animation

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
