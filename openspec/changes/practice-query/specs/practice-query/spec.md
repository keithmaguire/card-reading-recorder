## Purpose

Allow users to practise normal card readings with varied fictional querents and questions generated locally, without requiring connectivity or a separate reading interface.

## ADDED Requirements

### Requirement: Practice entry SHALL prefill the existing reading interface
The Home Practice Query action and a fresh visit to `/practice` SHALL open the same reading setup interface used for ordinary readings, prefilled with a generated description followed by a blank line and the full generated question in the existing editable question textarea. Both portions SHALL remain editable. Practice SHALL use the same styling, accessibility, deck/count controls, Random draw default, Choose cards option and separate start action. Prefilled text SHALL satisfy the question prerequisite without additional typing; all other validation SHALL remain in force. Practice SHALL NOT introduce a separate description field, category selector, setting selector or regenerate action, and SHALL NOT automatically draw cards.

#### Scenario: Open practice from Home
- **WHEN** the user activates Practice Query on Home
- **THEN** a fresh practice setup shows a generated description and full question as editable paragraphs in the existing textarea, focuses it once and exposes deck selection under the usual non-empty-question rule
- **AND** no reading starts until the user supplies the remaining valid inputs and activates the ordinary start action

#### Scenario: Edit or clear practice text
- **WHEN** the user edits either portion or clears the textarea
- **THEN** edits are retained and the ordinary question validation applies, including disabling start for whitespace-only input

#### Scenario: Use normal reading modes
- **WHEN** practice text, a deck and count are valid
- **THEN** Random draw and Choose cards obey the existing distinct start, ordered-selection and reveal rules without practice-specific controls

### Requirement: Practice generation SHALL follow the supplied default consultation model
Each fresh practice entry SHALL locally generate one description/question pair using the complete supplied reference's character banks, base and extended question patterns, slot banks and compatible individual-question clarification rules. Generation SHALL use all categories and mixed traditional/contemporary content without user configuration. It SHALL choose a category uniformly, choose uniformly among that category's flattened question patterns and consistently substitute each selected slot. Character sketches SHALL vary from one through five sentences with the reference's 12/28/35/20/5 percent probabilities, varied openings and optional concrete details, with consistent pronouns. Clarification SHALL be attempted with 24 percent probability and appended only when an applicable pattern rule has compatible slots. It SHALL clarify the actual question, not introduce obstacles, motives, outcomes or hidden backstory. Output SHALL contain no unresolved placeholders or undefined values. Fresh sampling SHALL NOT promise unique text.

#### Scenario: Generate across the default range
- **WHEN** practice generation is exercised across the reference categories and random branches
- **THEN** original and extension patterns, traditional and contemporary topics, short and long sketches and optional concrete details remain reachable without selecting options

#### Scenario: Preserve slot and pronoun consistency
- **WHEN** a generated pattern repeats a slot or a sketch refers to its querent
- **THEN** repeated slot values and pronouns remain consistent and the result contains complete readable text

#### Scenario: Append only a compatible clarification
- **WHEN** a clarification attempt occurs
- **THEN** a second question sentence is included only if the actual pattern has an applicable rule with all referenced slots available; otherwise the question stands alone

### Requirement: Practice generation SHALL occur only on fresh entry
A deliberate fresh Practice Query activation SHALL reset the prior active reading and draft-only selections under ordinary fresh-setup rules, retain permitted deck/count defaults, and generate once. Cache/network updates, setup rerenders, mode changes and legitimate nonfresh returns to the active practice session SHALL preserve the current text and reading state rather than regenerate. Ordinary fresh `/new` entry SHALL remain empty and SHALL NOT inherit generated content. No new persisted draft mechanism SHALL be required.

#### Scenario: Open another fresh practice
- **WHEN** the user returns Home and activates Practice Query again
- **THEN** a new pair is sampled, previous reading/chosen-card/search state is cleared and no old interpretation or revealed-card state leaks into the new draft

#### Scenario: Refresh an in-progress practice setup
- **WHEN** cache progress, network status or setup interaction causes a rerender
- **THEN** generated or edited text and valid selections remain unchanged and user focus is not stolen

#### Scenario: Return to an active practice reading
- **WHEN** the user makes a legitimate nonfresh return to the current started practice reading
- **THEN** the current question, ordered cards, reveal state and interpretation are preserved without generation

#### Scenario: Open ordinary New Reading
- **WHEN** the user deliberately opens a fresh ordinary New Reading setup
- **THEN** the existing empty question and placeholder behavior applies with no practice content carried over

### Requirement: Practice generation SHALL work without server connectivity
After the updated app shell has been successfully cached, Practice Query entry and generation SHALL work offline with every generation asset available locally and no request to a generator API or external service. Offline reload of the practice route SHALL remain usable. Reading with a completely cached deck SHALL retain the ordinary offline reading capabilities. First-ever uncached installation and delivery through external sharing applications SHALL NOT be claimed to work offline.

#### Scenario: Generate with the server unavailable
- **WHEN** the updated app shell is cached and the server and network are unavailable
- **THEN** the user can open Practice Query from Home and receive a fresh editable consultation without fetching generation assets

#### Scenario: Reload the practice route offline
- **WHEN** the user reloads `/practice` offline after the updated shell has been cached
- **THEN** the app opens a fresh practice setup with locally generated text rather than a server error

#### Scenario: Complete practice with a cached deck
- **WHEN** the user is offline with a completely cached selected deck
- **THEN** both reading modes, interpretation and local saving remain available under their existing rules

### Requirement: Practice readings SHALL use ordinary persistence and sharing
The final edited textarea text, including description and question unless the user removes them, SHALL flow through draw, interpretation, saving, saved detail, History and sharing as the existing question value. Practice SHALL NOT add a new record schema, required description field, practice flag or mode badge. Full text and final card order SHALL be preserved by existing formats, including offline share preparation with ordinary platform delivery limitations.

#### Scenario: Save and reopen practice
- **WHEN** a practice reading is edited, completed, saved and reopened
- **THEN** its final combined input, interpretation and ordered cards are retained using the ordinary record and presentation

#### Scenario: Share practice
- **WHEN** a saved practice reading is shared or exported alone or in a selected archive
- **THEN** the existing formats contain its complete final input and ordered cards without special practice metadata

#### Scenario: Load an existing reading
- **WHEN** a reading created before Practice Query is opened
- **THEN** it remains usable without migration or additional fields
