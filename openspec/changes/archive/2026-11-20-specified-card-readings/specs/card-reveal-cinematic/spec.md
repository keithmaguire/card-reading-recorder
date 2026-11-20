## MODIFIED Requirements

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
