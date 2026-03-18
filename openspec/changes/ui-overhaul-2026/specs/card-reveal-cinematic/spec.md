## ADDED Requirements

### Requirement: Cards SHALL animate into position on Draw page load
When the Draw Cards page loads, each card slot SHALL animate from an offset starting position into its final position, with a staggered delay per card index.

#### Scenario: Cards enter with stagger on draw page load
- **WHEN** the Draw Cards page finishes loading the card slots
- **THEN** each card animates in sequentially with a delay of approximately 80ms per card index

#### Scenario: Cards enter without animation with reduced-motion preference
- **WHEN** the Draw Cards page loads and the user has prefers-reduced-motion: reduce set
- **THEN** all card slots appear in their final position without entrance animation

#### Scenario: Cards settle without rotation in resting state
- **WHEN** all card entrance animations have completed
- **THEN** each card slot is aligned to zero rotation in its final resting position

### Requirement: Card reveal SHALL use a 3D flip animation
When a card transitions from face-down to face-up, the card slot SHALL play a 3D flip animation revealing the card front.

#### Scenario: Card flips on reveal
- **WHEN** the user reveals a card (by tapping/clicking or via Reveal All)
- **THEN** the card slot plays a flip animation transitioning from cardback to card front face

#### Scenario: Card flip uses CSS 3D transforms
- **WHEN** a card is revealed
- **THEN** the animation is implemented using CSS transform-style: preserve-3d with front and back faces

#### Scenario: Card flip respects reduced-motion preference
- **WHEN** a card is revealed and the user has prefers-reduced-motion: reduce set
- **THEN** the card transitions from back to front face without a 3D rotation, using a crossfade instead

### Requirement: Zoom view SHALL display the card name below the card image
The card zoom view SHALL render the revealed card's name as a prominent text label positioned below the card image.

#### Scenario: Card name shown in zoom view
- **WHEN** the user opens the zoom view for a revealed card
- **THEN** the card's name is displayed as a text label below the card image within the zoom stage

#### Scenario: Card name not shown for unrevealed card in zoom
- **WHEN** the user opens the zoom view for an unrevealed card
- **THEN** no card name label is shown (the name is not yet revealed)

### Requirement: Zoom backdrop SHALL use a soft vignette gradient
The zoom backdrop SHALL use a radial-gradient vignette rather than a flat colour, providing a soft focus effect around the card.

#### Scenario: Zoom backdrop vignette
- **WHEN** the zoom view is open
- **THEN** the backdrop renders as a radial gradient darkening toward the edges rather than a uniform colour
