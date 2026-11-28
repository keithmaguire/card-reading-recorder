## ADDED Requirements

### Requirement: Repository deployment SHALL work without server route rewriting
The application SHALL support `https://keithmaguire.github.io/card-reading-recorder/` through a dependency-free native-JavaScript build. Repository navigation SHALL use artifact hash routes, including direct entry and browser history. Existing local/root clean-path navigation SHALL remain supported. Imports, assets, catalog paths, manifest start URL/scope and service-worker URL/scope SHALL resolve within the configured deployment. Runtime artifact operation SHALL NOT require backend APIs.

#### Scenario: Open and reload a saved-detail route
- **WHEN** a repository hash detail URL is opened or reloaded on a static host with no SPA rewrite
- **THEN** the application shell loads and resolves the logical saved-detail route within the repository base

#### Scenario: Run locally at root
- **WHEN** the existing root deployment is used
- **THEN** existing clean application routes and root asset URLs remain supported

### Requirement: Deployment SHALL preserve saved records and cache ownership
Deployment SHALL NOT rewrite existing saved records to change image URLs. Known same-origin legacy root image URLs SHALL remain usable non-destructively in display and share preparation. Repository shell and deck caches SHALL have deployment-specific ownership. Repository activation, migration, fallback and Settings clearing SHALL NOT delete, adopt or read unrelated root/other-deployment cache data. Root deployment SHALL retain its explicit legacy cache migration compatibility and existing validity/completeness protections.

#### Scenario: Activate beside another deployment
- **WHEN** the repository worker activates with root and unrelated deployment caches present
- **THEN** only obsolete caches owned by that repository deployment may be removed

#### Scenario: Prepare a saved legacy image
- **WHEN** a supported saved snapshot contains a same-origin root deck image URL
- **THEN** display and share preparation resolve it compatibly without changing the persisted snapshot

### Requirement: Published artifact SHALL have verified offline runtime closure
The build SHALL publish only web runtime resources, deck content and generated deployment metadata, including `.nojekyll`. Its shell precache SHALL cover the exact transitive runtime asset graph using safe validated references, with regressions for malformed and unsupported references. Arbitrary source/data regular-expression rewriting SHALL NOT be used. Design exemption hashes SHALL only be refreshed after verifying the exact exempt producer bodies remain unchanged.

#### Scenario: Missing or unsafe runtime edge
- **WHEN** a required runtime dependency is absent or its reference cannot be safely resolved
- **THEN** validation fails rather than publishing an incomplete shell

#### Scenario: Reload without a host
- **WHEN** the repository artifact has prepared its shell and complete deck, HTTP cache is cleared and the host is stopped
- **THEN** saved detail and local reading/share preparation remain available through the owned service-worker caches

### Requirement: Pages publication SHALL use a constrained workflow
The workflow SHALL run on push to master and manual dispatch, use configure-pages/upload-pages-artifact/deploy-pages with required Pages and identity-token permissions and deployment concurrency, and publish only the built web artifact. It SHALL NOT build Go or log secrets. Local validation SHALL NOT be described as a verified hosted deployment.

#### Scenario: Publish the artifact
- **WHEN** an authorized Pages workflow runs
- **THEN** only the generated web artifact is uploaded and deployed through the Pages actions
