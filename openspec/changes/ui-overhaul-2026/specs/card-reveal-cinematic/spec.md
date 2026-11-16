## MODIFIED Requirements

### Requirement: Card reveal SHALL use a 3D flip animation
Random cards SHALL use front/back faces and CSS 3D transforms for ordinary user-initiated reveal. Under reduced motion they SHALL use a non-3D crossfade rather than a reveal rotation. This remaining enhancement SHALL preserve immediate face-up entry for chosen cards when that feature is applied, and SHALL not replay entrance or zoom animations.

#### Scenario: Reveal with ordinary motion
- **WHEN** the user reveals a random card or activates Reveal All
- **THEN** the affected cards animate from cardback to front using the normal flip treatment

#### Scenario: Reveal with reduced motion
- **WHEN** a random card is revealed with reduced motion preferred
- **THEN** it changes from cardback to front using a crossfade without a 3D rotation

#### Scenario: Preserve already face-up cards
- **WHEN** a chosen-card reading enters already face-up
- **THEN** no reveal flip or crossfade is introduced on entry
