# Practice Query implementation acceptance

User approved implementation after clarification that browser JavaScript, rather than server-side Go, provides offline behavior. Beads `card-reader-codex-xu2` tracks implementation; `card-reader-codex-v23` tracks the original proposal. No Markdown task checklist is maintained.

## Implemented

Home provides Practice Query at `/practice`. The existing reading setup receives description, blank line and full question in its editable question field. Fresh entry generates once; preserving renders, network/cache events, back to the active practice setup and return to the active Draw retain edits and reading state. Fresh ordinary New Reading remains empty. Random and chosen modes use the existing validation/start/reveal/save/share contracts and record schema. No category, setting or regenerate controls were added.

`web/practice-generator.js` adapts the complete reference into a native module with all/mixed defaults and injectable test randomness. The service-worker shell is version 25 and precaches the module. The temporary reference path is not a runtime dependency. Go needs no change because static assets and arbitrary SPA routes are already served.

## Validation

- `npm test`: 405 tests passed, zero failures. Includes deterministic 2,000-seed reference parity, content-bank preservation, every-pattern coverage, clarification negatives, sketch thresholds, variety, fresh/resume lifecycle, both selection modes, ordinary saving and complete combined-text share payloads.
- `go test ./...` and `go vet ./...`: passed.
- `npm run journey:practice`: actual headless Chrome with private Go fixture, real service-worker installation and complete fixture deck caching; 15 checks passed. Server process stopped and independent TCP refusal confirmed, HTTP cache cleared, network emulation disabled connectivity before reading operations. Covered fresh generation, edit preservation on offline event, chosen order, return/resume interpretation, local saving, ordinary empty setup, another local generation, random draw, direct `/practice` navigation and reload with server unreachable. Chrome may reset `navigator.onLine` after a new document; server refusal and successful cached navigation, not that property alone, establish server-independent operation.
- `npm run journey:chosen:offline`: existing real-Chrome offline regression journey passed 64 assertions, including all actual entry/import modules served through the service worker.
- `openspec validate --all --strict --no-interactive`: all nine items passed.
- `git diff --check`: passed.
- Independent read-only review: no actionable findings in generator, route/state handling, caching and associated tests.

## Boundaries

No physical mobile/Firefox certification or external mail/message delivery was performed. Existing unrelated native-sharing platform work remains open. The change is not archived or promoted into the canonical baseline in this session. No Git commits, pushes, pulls or remote sync were performed.
