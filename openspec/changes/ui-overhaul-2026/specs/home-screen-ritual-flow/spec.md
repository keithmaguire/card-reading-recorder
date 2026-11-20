## MODIFIED Requirements

### Requirement: Deck selector SHALL use visual tiles instead of a dropdown
The setup deck selector SHALL display each deck's name and a preview using its first card face when available, with the cardback as fallback. Tiles SHALL remain in a horizontally scrollable row with distinct selected styling. In addition to native Tab/Enter/Space behavior, arrow keys SHALL move focus between deck tiles without starting a reading.

#### Scenario: Select a visual deck tile
- **WHEN** the user activates a deck tile
- **THEN** that deck is selected and its selected styling is updated

#### Scenario: Navigate tiles with arrow keys
- **WHEN** a setup deck tile has keyboard focus and an arrow navigation key is pressed
- **THEN** focus moves predictably among deck tiles without starting or navigating away from setup

#### Scenario: Activate a tile using a keyboard
- **WHEN** a deck tile has keyboard focus and Enter or Space is pressed
- **THEN** that tile is activated as a deck selection without starting a reading
