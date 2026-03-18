## ADDED Requirements

### Requirement: History SHALL display readings as journal cards instead of list rows
The History page SHALL render each reading as a rich journal card panel, replacing the single-line list row format.

#### Scenario: History shows journal cards
- **WHEN** the History page is displayed with saved readings
- **THEN** each reading is rendered as a journal card panel, not a single-line text row

### Requirement: Journal card SHALL display card thumbnails from the reading
Each journal card SHALL show a row of up to four card thumbnails from the reading, using the cardback image as a fallback if card images are not cached.

#### Scenario: Journal card shows card thumbnails
- **WHEN** a journal card is displayed for a reading with cached card images
- **THEN** up to four card thumbnails from that reading are shown in a row within the card

#### Scenario: Journal card shows cardback fallback thumbnails
- **WHEN** a journal card is displayed for a reading whose card images are not cached
- **THEN** up to four cardback image thumbnails are shown as placeholders

#### Scenario: Thumbnails have accessible alt text
- **WHEN** a journal card thumbnail is rendered
- **THEN** the thumbnail img element has alt text set to the card name for cached images, or an empty alt for cardback placeholders

### Requirement: Journal card SHALL display the question as a prominent headline
Each journal card SHALL render the reading question as the primary heading element within the card.

#### Scenario: Question shown as headline
- **WHEN** a journal card is displayed
- **THEN** the reading question is rendered as a prominent heading using the app's display typeface

### Requirement: Journal card SHALL display a faded interpretation excerpt
Each journal card SHALL display the first approximately 120 characters of the interpretation text, faded at the truncation point using a CSS gradient mask.

#### Scenario: Interpretation excerpt shown
- **WHEN** a journal card is displayed for a reading with interpretation text
- **THEN** a truncated excerpt of the interpretation is shown, fading out at the bottom edge

#### Scenario: No excerpt shown for readings with no interpretation
- **WHEN** a journal card is displayed for a reading with no interpretation text
- **THEN** no excerpt element is rendered

### Requirement: Journal card SHALL display a metadata footer with deck badge and date
Each journal card SHALL include a footer row containing the deck name as a styled badge and the reading date.

#### Scenario: Journal card footer shows deck badge and date
- **WHEN** a journal card is displayed
- **THEN** the card footer contains the deck display name as a pill/badge and the reading date

### Requirement: Journal card delete action SHALL be revealed on hover or focus
The delete action for each journal card SHALL be visually hidden by default and revealed when the card receives hover or keyboard focus, positioned in the top-right corner of the card.

#### Scenario: Delete button hidden by default
- **WHEN** a journal card is displayed with no hover or focus
- **THEN** the delete button is not visually prominent (opacity 0 or visually hidden)

#### Scenario: Delete button revealed on hover
- **WHEN** the user hovers over a journal card
- **THEN** the delete button becomes visible

#### Scenario: Delete button revealed on keyboard focus
- **WHEN** the journal card or any focusable element within it receives keyboard focus
- **THEN** the delete button is visible with a focus ring

### Requirement: Journal card thumbnails SHALL use lazy loading
Journal card thumbnail images SHALL use lazy loading to avoid blocking page render or causing unnecessary network/cache requests.

#### Scenario: Thumbnails use lazy loading
- **WHEN** journal cards are rendered
- **THEN** all thumbnail img elements have loading="lazy" set
