# Backlog implementation acceptance

The user authorized implementing all open Beads work using the defined agents. All seven roles were used: task-controller, scout, planner, worker, checker, reviewer and maintenance-reviewer. Independent work was assigned disjoint ownership; shared application edits were sequenced. Parent retains tracker and integration ownership. No Git commits, remote operations or hosted CI execution were performed.

## Implemented scope

Static catalog and deployment tooling; guarded transactional storage with unread-History write prevention; centralized browser/layout/brand/artwork/portable HTML presentation and fail-closed ownership/resource guards; keyboard deck navigation, bounded Unicode excerpts, nonrecursive image fallback and help-first Settings; versioned draft autosave with explicit Home resume/discard; strict legacy JSON preview/confirmation/non-overwriting merge and route-safe metadata preservation; shared accessible dialog lifecycle; extracted import controller; serial deterministic/browser quality gates and dormant CI configuration.

Original saved-record fields, final card order, complete-deck offline truth, fresh Practice entry, user interpretation edits, plain-text Email and self-contained HTML outputs are protected. Import does not restore visible JSON export or import current HTML/Text downloads. Draft restoration is explicit, not an override of fresh entry.

## Executed evidence

The complete `node scripts/quality-gates.mjs all --require-browser` passed after independent reviews and bounded corrections. It ran deterministic Node/Go/design/brand/catalog checks plus real Chrome online90, offline64, input581, HTML173, Email56, draft recovery, import, UI65, motion8090, practice18, dialog and static-only19 journeys. The Node suite at that run contained 518 passing tests. The final maintenance correction adds a focused header-navigation test; its separate final suite result is recorded in Beads. Earlier viewer40 and Python static-host tests4 also passed.

Private fixtures/profiles were used throughout. Browser input testing corrected a subpixel-only native-scroll oracle failure using a tested maximum-one-CSS-pixel vertical edge allowance; focus identity, enabled state, hit testing, horizontal containment and editable readable-height checks remain unchanged. The failed evidence was retained rather than labeled a product pass.

Independent reviews found and corrected catalog publication races/missing cardbacks/false readiness, blocked-startup History data loss, import identity/XSS hazards, draft debounce navigation loss, sandbox-preview keyboard ownership, and duplicated responsive navigation policy. Inline style allowances still pin complete unchanged producers and full file contexts; legitimate context changes were reviewed and fixtures refreshed, not widened.

## Remaining external acceptance

`card-reader-codex-e4v` remains open: physical iOS/Android/desktop and Firefox/mail-app sharing, native image copy/save/paste and external compose behavior require actual device access. Desktop Chrome protocol interception and emulation are not substitutes. No email/message was sent. Hosted CI has been configured but cannot be claimed executed in this local-only repository.

OpenSpec changes remain active pending a separately reviewed canonical promotion/archival. Structural validation is not device certification. Beads is the progress tracker; this document is an evidence record, not a task checklist.
