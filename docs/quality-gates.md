# Quality gates

Run from the repository root with Node 22+ (native WebSocket) and Go matching
`go.mod`. No npm dependencies or installation step is needed.

- Basic Node tests, without Chrome or Go: `node --max-old-space-size=256 --test --test-concurrency=1` (the existing `npm test` also discovers the tests without starting journeys).
- Deterministic gates: `node scripts/quality-gates.mjs deterministic`.
- Opt-in browser gates: `node scripts/quality-gates.mjs browser`.
- Require browser coverage: `node scripts/quality-gates.mjs browser --require-browser`.
- Both in order: `node scripts/quality-gates.mjs all --require-browser`.

The deterministic plan runs Node tests serially with a 256 MB heap, `go test -p 1
./...`, design ownership checks, generated brand drift checks and deck catalog
drift checks. Checks do not regenerate committed artifacts. A drift failure must
be investigated before intentionally regenerating with the existing generators;
do not overwrite evidence simply to obtain a passing gate.

The browser plan runs these actual scripts serially with Node:

| Script under `scripts/` | Coverage |
| --- | --- |
| chosen-reading-journey.mjs | reading, save, reload and share |
| chosen-reading-offline.mjs | service-worker/offline reading |
| chosen-input-journey.mjs | native keyboard/touch input |
| html-file-journey.mjs | portable HTML download/preview |
| plain-text-email-journey.mjs | plain-text email |
| unfinished-draft-journey.mjs | unfinished draft restore |
| reading-import-journey.mjs | import validation and recovery |
| ui-residual-journey.mjs | residual UI/modal behavior |
| reduced-motion-journey.mjs | reduced-motion presentation |
| practice-query-journey.mjs | practice query flow |

These use `withBrowserFixture`, which creates owned temporary decks, server,
Chrome profile and deterministic images; it does not use a user's collection or
an existing server. Browser journeys build the Go fixture server. The optional
standalone viewer journey is not part of this gate. Browser availability means
an executable `/usr/bin/google-chrome`, the path the current fixture actually
launches. Other Chrome paths and `CHROME_PATH` are not supported by that fixture.
Missing Chrome produces an explicit SKIP locally; `--require-browser` fails
instead. Missing Go, launch failures and journey assertions never become skips.

The runner stops on the first failed command and propagates numeric exit codes;
signal termination fails, timeout returns 124, and launch errors return 1.
Each command has a five-minute limit. On POSIX, owned process groups are killed
on completion, timeout or runner SIGINT/SIGTERM so descendants are not left
running. Forced termination may leave private temporary directories for
inspection; normal fixture completion cleans its owned files. Windows cannot
provide the POSIX descendant-cleanup guarantee; the real fixture targets Linux.
No program can clean up after the runner itself receives SIGKILL.

`.github/workflows/quality.yml` is a dormant hosted GitHub Actions configuration
until this local-only repository is hosted. It uses Ubuntu's installed Chrome
at the fixture's exact path and fails closed if that prerequisite changes;
there is no setup-chrome output/path mismatch or silent CI skip. It runs the
deterministic gates before required browser gates. Adding this file does not
establish that hosted CI has run or passed. No external CI run was performed
as part of authoring it.

Run heavyweight Go/browser gates only when the resource owner permits them
(and after model subprocesses exit in the constrained development profile).
Runner unit tests use only owned temporary Node commands; they are evidence for
orchestration, not evidence that browser journeys passed. Parent integration
must execute the real gates on the combined checkout and independently review
the fail/skip boundary. Headless Chrome/native CDP input is not physical-device
certification: iOS Safari, Android browsers, mobile mail-client handoff,
virtual keyboards, accessibility assistive technology and device-specific
viewport/gesture behavior still require manual testing.
