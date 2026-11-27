## Context

See proposal.md for motivation. The app is a static native HTML/CSS/JavaScript PWA served by Go. `web/app.js` owns Home, routes and the existing setup textarea; `web/reading-draft.js` owns draft state. There is no separate querent-description input or saved description field. `web/sw.js` explicitly precaches app-shell scripts. Existing specifications distinguish fresh `/new` setup from a legitimate return to a started reading.

The user confirmed: a Home entry, normal editable reading behavior, generation only on opening fresh practice, default all/mixed options, offline operation, and proposal-only work now.

## Goals / Non-Goals

**Goals:** Preserve the existing interface and record format; provide locally generated reference-style consultations; make fresh-entry versus resume behavior explicit and testable.

**Non-Goals:** Backend generation, AI services, Go/WASM, a new visual reading workflow, regeneration controls, category/setting selectors, practice-specific saved badges, and changes to deck-cache completeness rules.

## Decisions

### Browser-native generation rather than a Go service

Implement a dependency-free browser JavaScript module with a small `{description, question}` generation boundary and injectable randomness for tests. Bundle all banks and clarification rules locally. Adapt the supplied script to repository module/testing conventions rather than loading an external or temporary file. Go serves those assets as it does other app scripts.

A Go endpoint cannot generate fresh queries when the server is unreachable. Go/WASM could run locally but introduces an unnecessary compilation/runtime path into a native-web app. A finite pool of server-generated examples would not implement fresh local generation.

### Preserve the actual reference model

Carry across the complete question banks including topic extensions, character banks, opening/speech/demeanour variation and individual-question clarification rules. Defaults select a category uniformly, then one of that category's flattened question patterns, then slot values with repeated slots held consistent. Mixed settings do not filter traditional or contemporary material.

Descriptions use one through five sentences with the reference's 12/28/35/20/5 percent distribution, optional garment detail and consistent pronouns. A 24 percent clarification attempt only appends a sentence when the chosen question pattern has a compatible rule and all required slot values exist. Match rules against the pattern as the reference does; do not silently start using the unused extension `clarifications` arrays or invent backstory. Preserve observable variety and probabilities; a production random sequence need not match a particular example run.

Keep the reference script in this change's `reference/` directory so implementation does not depend on `/tmp` surviving. It is documentation input only, not an application feature shipped by this proposal.

### Reuse the existing question field and saved format

Proposed review decision: prefill the existing textarea with `description + "\n\n" + question`. Both portions are editable in the same control. This avoids adding a new field to an interface requested to look identical, and ensures description and full question naturally survive saving and sharing in the existing question field. The same combined text consequently becomes the existing draw/detail title; do not truncate or silently discard the description. This layout choice is proposed, not an additional user-confirmed answer.

Use the same setup renderer, controls, styles and accessibility conventions. Prefilled non-whitespace text satisfies the normal question condition immediately, so deck selection can appear without requiring a fake input event. Remaining steps still require the same valid deck/count/mode/selection as ordinary setup. Do not auto-start a reading.

### Distinguish fresh practice entry from state refresh

Use `/practice` as an entry route to the shared setup. The Home Practice Query action deliberately starts a new practice draft, clears prior active reading/chosen-card/search state through the established fresh-setup path, retains allowed deck/count defaults, defaults to Random draw, and inserts exactly one generated pair before initial rendering. A direct fresh visit to `/practice` also creates one pair.

A same-session nonfresh return to an existing practice draft or active started reading preserves edits, selected cards, revealed cards and interpretation. Cache/network rerenders and navigation back to the active session must not invoke generation. Leaving for Home and activating Practice Query again is a deliberate fresh entry. A cold load with no active draft is fresh; do not add draft persistence as part of this feature. Fresh `/new` retains its empty-question behavior and must never inherit practice text. Fresh practice focuses the existing textarea once; refreshes do not steal focus.

A new generation is a new random sample, not a guarantee of unique text; no cross-session deduplication or history is required.

### Offline assets belong to the app shell

Precache every generator module/content asset and revise the app-shell cache version coherently. Generate without fetch, external scripts or a server API. Test offline reload of `/practice` using existing navigation fallback as well as Home entry with the server stopped. Full reading still requires a completely cached chosen deck; generation itself does not. Do not claim uncached first-ever installation or unavailable native sharing delivery works offline.

## Risks / Trade-offs

- Large source banks or regex changes lose coverage → retain the reference snapshot, compare content completeness and exercise every category/pattern deterministically.
- Combined description/question makes titles longer → preserve full text and test existing responsive wrapping and export fidelity; review this presentation before implementation approval.
- Rerender generation destroys user edits → generate only at explicit fresh-entry boundaries and test repeated refresh/resume events.
- New scripts missing from cache → assert app-shell inclusion and perform real offline reload/server-unreachable acceptance.
- Fictional consultations include sensitive topics such as health, death and conflict → preserve the requested all/mixed model without representing generated questions as factual knowledge or generating answers.
- Existing active UI/design proposals overlap Home/setup → reuse existing tokens/components and revalidate deltas before promotion; do not mark unrelated acceptance complete.

## Migration Plan

After proposal approval, create Beads implementation/validation work for generator adaptation, shared-setup navigation, offline asset integration and acceptance. Deploy shell/module/cache changes together using the current static-serving mechanism. No API or saved-record migration is required. Roll back by removing the entry/module integration and advancing the shell cache version again; existing readings remain readable as ordinary text records. Do not archive until implementation and offline acceptance actually pass.
