## MODIFIED Requirements

### Requirement: Application navigation SHALL distinguish Home from reading setup
The application SHALL provide a Home dashboard at `/`, New Reading at `/new`, Practice Query at `/practice`, Draw Cards at `/draw`, Browse Cards at `/browse`, saved Reading Detail at `/reading/:id`, History at `/history` and Settings at `/settings`. Home SHALL provide entry points to ordinary reading setup, Practice Query and browsing rather than acting as the reading form. Practice Query SHALL reuse the ordinary reading setup interface with locally generated editable consultation text as specified by the practice-query capability.

#### Scenario: Launch application
- **WHEN** the user opens the application root
- **THEN** the Home dashboard is shown with actions to start a new reading, open Practice Query or browse cards

#### Scenario: Use global navigation
- **WHEN** the user uses the header navigation
- **THEN** Home, History and Settings are available directly on wide screens or through the compact menu on narrow screens

#### Scenario: Enter practice setup
- **WHEN** the user activates Practice Query on Home or directly visits a fresh `/practice` route
- **THEN** the shared reading setup opens with generated editable consultation text and no automatic card draw
