## MODIFIED Requirements

### Requirement: Offline operation SHALL support local readings and share preparation
With its required shell and deck resources cached, the application SHALL support local reading activity and viewing saved History/Detail offline. Local persistence and Text/HTML export SHALL remain available. HTML files SHALL contain complete prepared text and available embedded full-source raster card images, with visible card-associated unavailable notices for missing images. Message and email preparation SHALL remain available subject to actual device capabilities and cached resources; availability SHALL NOT be disabled solely by offline status. Sending/delivery through another app MAY depend on that app and connectivity. Email SHALL remain plain text and independent of HTML image preparation. Shell upgrades SHALL preserve existing deck-cache ownership, legacy-cache migration and root-navigation fallback behavior.

#### Scenario: Prepare content offline
- **WHEN** the application is offline and the user opens a share sheet
- **THEN** Text/HTML downloads and message/email preparation are offered according to capability rather than an Online required gate

#### Scenario: Explain delivery limitations
- **WHEN** the user prepares a message or email
- **THEN** helper text explains that the receiving app, device capabilities and connection may affect sending
