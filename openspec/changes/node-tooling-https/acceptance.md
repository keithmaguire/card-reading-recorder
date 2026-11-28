# Node-only tooling acceptance

Beads `card-reader-codex-njv` tracks the user-approved dependency-free Node consolidation. The original Go and Python sources/tests were read and retained while replacement gaps were closed; removal occurred only after independent prerequisite parity approval and actual Node-hosted browser validation.

## Preserved capabilities

HTTP static serving, app route fallback, real API/static404 responses, GET/HEAD/MIME, deployment base/strict mode, IPv4 and bracketed IPv6 configuration, local HTTPS, existing/custom certificate loading and default development certificate generation, certificate reuse, explicit LAN binding, cache policies and bounded signal shutdown are covered by Node built-ins and tests. The existing optional OpenSSL executable remains necessary only when generating a new development certificate; supplying a certificate avoids generation. No third-party npm packages were added.

Loopback is the safer default; LAN use is still explicitly available. Custom missing/incomplete certificates fail without overwriting user files. A Node runtime replaces the former optional Go executable recipe; no embedded-binary requirement existed in the current implementation. Existing local binaries/certificates were not deleted. Historical evidence remains historical.

## Verification and review

Full Node-only quality gate passed: 596 tests, zero skips/failures, design/brand/catalog checks and all native Chrome reading/input/sharing/HTML/draft/import/edit/dialog/motion/practice/Pages-offline journeys. Spawned HTTP and HTTPS CLI tests cover IPv4/IPv6, explicit arguments, SIGINT/SIGTERM, unfinished TLS connections and port refusal after shutdown. New decoded-traversal negatives protect namespaces before fallback decisions. Independent result review accepted both corrected routing and lifecycle boundaries.

Dependency-policy checks reject package dependency declarations and real non-native imports using the shared lexical extractor. Inert import-looking strings are not dependencies; the Pages builder retains strict extraction defaults. Runtime-migration checks prevent active Go/Python commands from returning. The duplicate static-only practice fixture/run was removed while retaining its unconditional API404 check and all25 practice assertions; Pages remains a distinct mode.

All15 strict OpenSpec items passed. Validation ran locally on Node25.8.0; Node22 LTS is declared in `.nvmrc` and CI but hosted Node22 execution has not been claimed. No hosted deployment, physical-device testing, Git commit, push, package installation or unrelated application/data changes were performed in this migration.
