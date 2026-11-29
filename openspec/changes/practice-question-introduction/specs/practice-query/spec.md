## MODIFIED Requirements

### Requirement: Practice generation SHALL follow the supplied default consultation model
Each fresh practice entry SHALL locally generate one description/question pair using the complete supplied reference's character banks, base and extended question patterns, slot banks and compatible individual-question clarification rules. Generation SHALL use all categories and mixed traditional/contemporary content without user configuration. It SHALL choose a category uniformly, choose uniformly among that category's flattened question patterns and consistently substitute each selected slot. Character sketches SHALL vary from one through five sentences with the reference's 12/28/35/20/5 percent probabilities, varied openings and optional concrete details, with consistent pronouns. Clarification SHALL be attempted with 24 percent probability and appended only when an applicable pattern rule has compatible slots. It SHALL clarify the actual question, not introduce obstacles, motives, outcomes or hidden backstory. Output SHALL contain no unresolved placeholders or undefined values. Fresh sampling SHALL NOT promise unique text. The public generator SHALL return exactly the description and question string keys. For new enquiries only, the full question SHALL begin exactly once with literal `He asks: ` or `She asks: ` matching the querent's already selected pronoun, even when the sketch contains only one sentence and no explicit pronoun. This introduction SHALL retain the original full question's first-person wording and compatible clarification unchanged, consume no additional random draws and remain in the existing separate paragraph after the description. Existing saved readings and archives SHALL NOT be rewritten.

#### Scenario: Generate across the default range
- **WHEN** practice generation is exercised across the reference categories and random branches
- **THEN** original and extension patterns, traditional and contemporary topics, short and long sketches and optional concrete details remain reachable without selecting options

#### Scenario: Preserve slot and pronoun consistency
- **WHEN** a generated pattern repeats a slot or a sketch refers to its querent
- **THEN** repeated slot values and pronouns remain consistent and the result contains complete readable text

#### Scenario: Append only a compatible clarification
- **WHEN** a clarification attempt occurs
- **THEN** a second question sentence is included only if the actual pattern has an applicable rule with all referenced slots available; otherwise the question stands alone

#### Scenario: Introduce a new enquiry with the selected pronoun
- **WHEN** a fresh practice enquiry is generated for either presentation, including a one-sentence sketch without an explicit pronoun
- **THEN** the separate question paragraph begins with the matching literal introduction exactly once, followed by the unchanged full original question and any compatible clarification, without changing random draw order or the public keys

#### Scenario: Preserve the introduction through ordinary persistence
- **WHEN** a newly generated practice enquiry is saved, reopened or exported in an archive
- **THEN** its final edited text retains the introduction through the ordinary question field without additional metadata
- **AND** previously saved readings and archives retain their existing text without migration
