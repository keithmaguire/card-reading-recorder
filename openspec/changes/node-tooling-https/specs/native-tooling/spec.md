## ADDED Requirements

### Requirement: Native Node local tooling
The project SHALL support Node 22 local HTTP and HTTPS hosting without npm package dependencies. HTTPS SHALL accept explicit certificate and key paths, reject incomplete or invalid pairs without overwriting existing credentials, and optionally generate a private development pair with OpenSSL. Loopback SHALL be the default binding; custom interfaces SHALL be opt-in.

#### Scenario: Explicit local address
- **WHEN** HTTP ADDR is `[::1]:port`, IPv4 host:port, or :port
- **THEN** the host is parsed without IPv6 brackets and an omitted host binds loopback
- **AND** malformed addresses and ports fail with a diagnostic

#### Scenario: Static contract preservation
- **WHEN** either native server receives GET or HEAD
- **THEN** it preserves static bytes, MIME types, extensionless application routes, reserved API 404, base/strict options and realpath containment
- **AND** HEAD has no response body

#### Scenario: Browser fixture isolation
- **WHEN** a browser fixture starts in default or Pages mode
- **THEN** its server always uses Node and serves only a private temporary fixture
- **AND** default fixtures preserve extensionless application routes and reserved API 404 responses, while Pages fixtures preserve base-path hosting and strict static 404 behavior
- **AND** owned processes and temporary files are cleaned up on success or failure

#### Scenario: Dependency-free enforcement
- **WHEN** project dependency policy tests run
- **THEN** package dependency lists are empty and runtime/tooling module imports are native or relative

#### Scenario: Migration boundary
- **WHEN** native tooling is introduced
- **THEN** original Go and Python implementations remain until separately authorized removal
- **AND** no saved-reading, offline, deployment or application UI contract is removed
