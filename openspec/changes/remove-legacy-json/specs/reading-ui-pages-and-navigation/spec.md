## ADDED Requirements

### Requirement: No legacy restore surface
The app SHALL NOT offer legacy JSON restore controls, file inputs, preview, confirmation, controller or parser APIs. Its runtime module graph, app-shell inventory, build artifact and quality journeys SHALL exclude the deleted restore module. Settings SHALL retain defaults, deck cache management, help and archive sharing. The obsolete restore proposal is superseded and archived without canonical promotion; its delta SHALL NOT be promoted later.

#### Scenario: Settings without restore
- **WHEN** Settings is opened
- **THEN** defaults, cache management and archive sharing remain available and no legacy restore control or file input is present

### Requirement: Preserve saved records without restore
Removal SHALL NOT migrate or delete localStorage JSON records or schemas, weaken timestamp validation or recovery, or change unrelated cache migrations. Saved interpretation durable save, no-op, failure rollback, timestamps, CR and Unicode fidelity and safe Text/HTML sharing SHALL remain supported.

#### Scenario: Editing existing records
- **WHEN** an existing saved reading is edited and shared
- **THEN** its immutable reading metadata and valid edit audit survive reload and sharing without any restore parser
