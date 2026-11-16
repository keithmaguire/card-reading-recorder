# history-journal-view Specification

## Purpose
Define the implemented History journal panels, ordered lazy thumbnails, question headings, visually limited excerpts, metadata and delete presentation. Failed-image fallback and approximately 120-character excerpt verification remain explicit active work.

## Requirements

### Requirement: History SHALL display readings as journal cards instead of list rows
History SHALL render saved readings as journal panels containing thumbnails, question, available interpretation excerpt and metadata, rather than single-line rows.

#### Scenario: Display saved History
- **WHEN** History contains matching saved readings
- **THEN** each is represented by a rich journal card that opens the saved reading

### Requirement: Journal card SHALL display card thumbnails from the reading
A journal card SHALL include up to four lazy-loaded face thumbnails in reading order when their stored image paths are available. If a card has no image path, the deck cardback SHALL be used when available, with empty fallback alt text; face thumbnails SHALL use the card name as alt text.

#### Scenario: Display stored card images
- **WHEN** a saved reading has image paths for its cards
- **THEN** up to four ordered face thumbnails are rendered with their names as alt text and lazy loading

#### Scenario: Stored image path is absent
- **WHEN** a card has no image path and its deck cardback is available
- **THEN** a cardback thumbnail with empty alt text is rendered

### Requirement: Journal card SHALL display the question as a prominent headline
Each journal card SHALL use the saved question as its primary heading in the application's display typeface.

#### Scenario: Read a journal heading
- **WHEN** a journal card is shown
- **THEN** the reading question is its prominent headline

### Requirement: Journal card SHALL display a faded interpretation excerpt
Journal cards with interpretation SHALL display a visually clamped excerpt with a bottom gradient fade. Empty interpretations SHALL omit the excerpt element. The committed baseline uses CSS line limiting rather than claiming a verified 120-character truncation.

#### Scenario: Display interpretation excerpt
- **WHEN** a journal card has nonempty interpretation
- **THEN** the excerpt is visually constrained and fades near its lower edge without changing the saved full interpretation

#### Scenario: No interpretation exists
- **WHEN** interpretation is empty
- **THEN** no excerpt element is shown

### Requirement: Journal card SHALL display a metadata footer with deck badge and date
A journal footer SHALL show the saved/resolved deck name as a badge and the reading date.

#### Scenario: Display journal metadata
- **WHEN** a journal card is shown
- **THEN** its deck badge and saved date appear in the footer

### Requirement: Journal card delete action SHALL be revealed on hover or focus
The delete action SHALL be de-emphasized by default and become visible when the journal card is hovered or receives focus within. The button SHALL have an accessible delete label and keyboard focus treatment.

#### Scenario: Reveal delete action
- **WHEN** the user hovers or focuses within a journal card
- **THEN** its delete action becomes visible and can be activated without opening a different reading
