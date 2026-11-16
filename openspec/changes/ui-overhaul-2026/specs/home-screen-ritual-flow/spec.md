## MODIFIED Requirements

### Requirement: New Reading SHALL present question input as the sole initial setup control
New Reading SHALL initially expose only the question input area and SHALL focus its textarea on deliberate fresh entry. Deck/count/start controls SHALL stay hidden until their preceding inputs are supplied. Cache/network refreshes and subsequent interaction SHALL not steal focus or reset an in-progress question. This setup is distinct from the Home dashboard.

#### Scenario: Enter a fresh setup
- **WHEN** the user deliberately enters a fresh New Reading setup
- **THEN** the empty question textarea is focused and later setup controls are hidden

#### Scenario: Preserve interaction focus
- **WHEN** cache/network updates refresh an in-progress setup
- **THEN** current question, valid setup state and user control focus are preserved

#### Scenario: Supply a question and deck
- **WHEN** the user enters a non-whitespace question and selects a deck
- **THEN** deck selection and then count/start controls become available in order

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
