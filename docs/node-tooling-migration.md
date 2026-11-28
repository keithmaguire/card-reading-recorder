# Node tooling migration: dependency-free Node runtime

## Current fixture maintenance

All browser fixtures use Node. The no-op static-only option and duplicate
practice alias/run have been removed; `journey:practice` runs all 25 checks,
including direct API 404 verification. `pages: true` remains distinct for
base-path artifacts and strict static 404 handling. Phase records below are
historical evidence, not current API guidance.

## Phase 2 decision and removal provenance

Parent explicitly authorized removal after reporting 595 Node tests and actual
full browser default-Node/Pages/offline parity passed, plus independent static,
TLS/certificate/custom-path/address IPv4/IPv6/lifecycle parity approval.
The user selected dependency-free Node. Removed only `cmd/server/main.go`,
`cmd/server/main_test.go`, `go.mod`, `scripts/serve_https.py` and
`scripts/test_serve_https.py`; no other active Go/Python sources were present.
Local ignored binaries, certificates and user files are not removal targets.
The dead `waitForBuild` fixture API and its three Go-build-specific tests were
removed; general cleanup/error-primary protections and Node CLI equivalents remain.
Quality now uses native Node only; optional OpenSSL remains the explicitly
external development certificate generator. No npm dependencies were added.
Parent owns the post-removal browser repeat and independent maintenance review.
Hosted CI and Node 22 execution are not asserted by local validation.

Phase-2 local validation on Node v25.8.0:
- `NODE_OPTIONS=--max-old-space-size=256 node scripts/quality-gates.mjs deterministic`
  passed: 594/594 Node tests, zero failures/skips, followed by design ownership,
  generated-brand drift and deck-catalog checks. Test duration: 17.98 seconds.
  Count changes from 595 are exactly three dead build tests removed and two
  migration-audit regressions added; Node CLI and general lifecycle tests remain.
- `NODE_OPTIONS=--max-old-space-size=256 openspec validate node-tooling-https --strict`
  passed. This establishes structural validity, not hosted execution or semantic approval.
- New textual execution-surface audit has positive/negative cases, checks active
  source extensions, automation/scripts and native gate commands, and complements
  the existing lexical import and empty-dependency policy. It is not a shell parser.
  Its first negative-case run exposed a regex word-boundary mistake; the narrow
  correction passed both audit tests before the full quality run. Failed evidence
  remains `/tmp/njv-phase2-audit.log`; passing evidence is
  `/tmp/njv-phase2-audit-fixed.log`, `/tmp/njv-phase2-quality.log` and
  `/tmp/njv-phase2-spec.log`.
- Removed original bytes are preserved outside deployment inputs at
  `/tmp/njv-phase2-removed/`; original SHA-256 values are recorded in
  `/tmp/njv-phase2-removal-sha256`. Ignored local `server` binary and
  `.local-https/` certificate pair remain untouched.

## Historical phase 1 record (past state, retained verbatim below)

All remaining phase-1 statements about retained sources, pending browser checks
or deletion authorization describe the state at that time, not current blockers.

This was a capability/evidence comparison, not authorization to delete legacy tooling.
Baseline: `25eadaf8720a0795364df2f463f16e655f684a02`. Original Go handler/tests,
Python HTTPS host/tests and browser fixture/tests were read in full before implementation.

## Usage

Run `node scripts/serve-https.mjs` (Node built-ins only). Defaults: host
`127.0.0.1`, port `8334`, repository-relative `web`, and ignored
`.local-https/localhost-cert.pem` / `localhost-key.pem`.
Options: `--host`, `--port`, `--web-dir`, `--cert`, `--key`.
Relative paths resolve from the repository, like Python; absolute paths are accepted.
Both custom TLS arguments are required and must name existing matching PEM files.
Encrypted keys are not supported. Existing pairs are read without modification.
A half-pair fails without overwriting either file. Automatic generation only applies
to the default absent pair, using an optional installed OpenSSL executable with
`req -addext`; no package installation is performed. Generation has a 15-second
bound, private temporary output, exclusive publication, cleanup and key mode 0600.
Do not share private keys. Existing custom key permissions are not changed.

For LAN use explicitly pass `--host 0.0.0.0`; this retains the Python binding
capability but intentionally changes its unsafe all-interface default. A localhost
self-signed certificate is **not automatically trusted**, and does not cover arbitrary
LAN IPs. Supply a properly issued/trusted certificate with appropriate SANs for
phone testing. This phase does not establish phone/PWA/browser trust acceptance.
SIGINT/SIGTERM stops accepting requests and allows a bounded two-second drain.

## Capability and parity acceptance

| Existing role/contract | Phase-1 Node equivalent and evidence | Remaining acceptance/gap |
| --- | --- | --- |
| Go optional HTTP host, `ADDR`, static `web` | Existing `serve-static.mjs` retained; factory delegates to shared handler; original test passes unchanged | Go CLI all-interface `:8080` default intentionally not copied; Node defaults loopback. No Go run this phase |
| Go shell routes `/`, new, practice, history, reading, settings | Shared handler exercised through real HTTPS GET/HEAD | Parent independent original-contract review |
| Static authoritative catalog, manifests/images, MIME/bytes; API and missing assets 404 | Real TLS tests cover physical reserved API file, query strings, JSON/JPEG/CSS/JS/HTML, GET/HEAD, missing extensionless assets; unchanged HTTP test | No dynamic catalog discovery added; missing/empty catalog semantics inherited from static handler |
| Python HTTPS context and certificate loading | Built-in HTTPS/TLS real handshake with generated pair, custom pair load, invalid-key rejection | Existing Python tests only covered HTTP handler, not TLS; mismatched valid pair not separately tested |
| Python OpenSSL generation, reuse, custom cert/key | Real OpenSSL generation and byte-identical reuse tests; incomplete pair and missing executable negative tests; mode 0600 | Deliberate safety strengthening: custom missing/half pairs never silently generated/replaced |
| Python host/port/web-dir switches, no-store | CLI exposes all switches, repository-relative paths; HTTPS handler uses no-store | Spawned CLI uses all five explicit flags, real TLS, IPv4/IPv6 loopback, both signals and post-exit ECONNREFUSED; passed |
| Node HTTP no-cache | Preserved, unchanged test | HTTPS deliberately retains Python no-store instead |
| Node strict Pages/base path and realpath containment | Same handler for both protocols; TLS strict `/repo/`, outside-base, external symlink and malformed path negatives | Combined Node suite passed; browser run pending |
| Go compiled binary/local and VM deployment recipes | Go sources/build path untouched | Agreed phase-1 runtime replacement is Node; optional old binary recipe is not a required spec consumer. Existing files remain untouched |
| Historical single-binary embedding/distribution | Current `cmd/server/main.go` reads external `web`; no embed directive in current Go sources. Static Pages distribution needs no embedded binary | Historical embedding is not a current required consumer; no deletion authorized |
| Browser fixture default Go build/runtime and lifecycle tests | Phase 1b switches every fixture mode to Node; staticOnly/pages arguments retained; existing build lifecycle helpers/tests retained pending equivalent replacement | Combined Node suite passed; actual browser parity pending; no Go deletion authorized |
| Go/Python tests, dependencies, CI, documentation consumers | All retained | Phase 2 requires explicit authorization, consumer inventory and independent parity approval; no claim of deletion readiness |

## Validation provenance

Project test entry is `node --test` (`npm test`). Bounded phase-1 command:

```
NODE_OPTIONS=--max-old-space-size=256 node --test --test-concurrency=1 scripts/serve-static.test.mjs scripts/serve-https.test.mjs
```

Observed: 2 tests passed, 0 failures, approximately 1.5 seconds. TLS tests use owned
OS temporary directories, ephemeral IPv4 loopback ports, request timeouts, real
OpenSSL, no external services, and cleanup of servers/files. Certificate verification
is disabled only on the private test request; production trust is not asserted.
No Go build/test, Chrome, network installation or legacy deletion was performed.
Parent owns broader combined checks, independent security/contract review and phase-2 decision.

## Phase 1b evidence history

All original Go/Python files remain. HTTP ADDR now unwraps bracketed IPv6, validates numeric port syntax/range, and keeps omitted-host loopback binding. HTTP handles SIGINT/SIGTERM with bounded connection drain. Node 22 is declared by `.nvmrc` and package engines, matching existing CI Node 22; the available execution runtime was Node 25.8.0, so Node 22 execution remains unverified.

Before this bounded completion, the command covering server-cli, dependency-policy, serve-https, serve-static and browser-fixture tests passed 33 of 34 tests. Real spawned HTTP tests cover ephemeral ports, private webroot, deep route, HEAD, both signals, post-exit refusal, malformed ADDR and IPv6 (available, no skip). Existing TLS tests passed with real local OpenSSL. At that point spawned TLS CLI coverage and replacement owned-process startup timeout/reap coverage were incomplete; existing build helpers/tests were retained.

Prior dependency enforcement was BLOCKED: the initial regex scanned test fixture strings (`ghost`); excluding test files was insufficient, with a second false positive in reading-import-journey (`))`). This is an assurance-tool defect, not evidence of an npm dependency. Work paused after the repeated failure for parent triage; the guard must not be treated as acceptance or weakened to pass. Failed evidence: `/tmp/njv-phase1b-tests.log` and `/tmp/njv-phase1b-guard.log`. A lexical/parser-aware import scanner with positive/negative fixture-string tests needs authorization before proceeding.

### Authorized bounded completion

The validation-tool false positive is repaired using the existing production lexical
extractor, with explicit `allowExternalSpecifiers` for policy analysis only. The
allowed-import predicate is unchanged; default builder bare/computed rejection and
the original extractor corpus remain unchanged. Regression coverage includes inert
comments, strings and templates, live interpolation, static/re-export/dynamic edges,
native imports, packages and URLs. No blind parser correction pass was needed.

Targeted bounded run: 16/16 passed (3.61 s), including real spawned HTTPS CLI with
custom cert/key/web-dir/host/port, HEAD/deep routes/API rejection, both signals,
IPv4 and available IPv6, and ECONNREFUSED after exit.
Full combined command `NODE_OPTIONS=--max-old-space-size=256 node --test --test-concurrency=1`
passed **595/595**, zero failures or skips (20.08 s).
Logs: `/tmp/njv-targeted.log`, `/tmp/njv-full.log`.
Browser parity remains pending; these Node results do not assert browser acceptance.
Earlier failures below remain historical evidence, not current suite failures.

`openspec validate node-tooling-https --strict` passed with the new formal tooling delta (`/tmp/njv-phase1b-spec.log`). This is structural validity, not independent semantic-preservation approval. `git diff --check` passed for tracked edits. Global OpenSpec validation, Node 22 execution, browser journeys and independent review remain unverified; the full Node suite and spawned TLS CLI acceptance have now passed. No installation, Go/Chrome workload, external service, commit or deletion occurred.
