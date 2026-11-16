## MODIFIED Requirements

### Requirement: Journal card SHALL display card thumbnails from the reading
Each journal card SHALL show up to four lazy-loaded thumbnails in reading order. Face images SHALL use the card name as alt text. If a face image cannot load, including when its stored path is unavailable offline, a usable deck cardback SHALL replace it with empty alt text. Missing cardbacks SHALL not cause recursive image-fallback failures.

#### Scenario: Display stored card images
- **WHEN** a saved reading's face images load successfully
- **THEN** up to four ordered face thumbnails are shown with card-name alt text and lazy loading

#### Scenario: Stored image path is absent
- **WHEN** a card has no image path and its deck cardback is available
- **THEN** a cardback thumbnail with empty alt text is rendered

#### Scenario: Face image is unavailable
- **WHEN** a stored face image path is absent or its resource fails to load
- **THEN** an available deck cardback is shown with empty alt text rather than a broken face image

#### Scenario: Fallback also fails
- **WHEN** the fallback cardback is unavailable
- **THEN** the application avoids a repeating error/fallback request loop

### Requirement: Journal card SHALL display a faded interpretation excerpt
Each journal card with interpretation SHALL display approximately its first 120 characters, with a bottom-edge gradient fade. The full stored interpretation and saved detail SHALL remain unchanged. Cards without interpretation SHALL omit the excerpt element. The character-budget intent SHALL be verified rather than assumed from line clamping alone.

#### Scenario: Display interpretation excerpt
- **WHEN** a journal card has a long interpretation
- **THEN** it shows approximately the first 120 characters with a fade at the truncation area while detail retains the complete text

#### Scenario: No interpretation exists
- **WHEN** interpretation is empty
- **THEN** no excerpt element is shown
