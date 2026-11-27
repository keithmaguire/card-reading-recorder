# UI journey review

Tracked in Beads `card-reader-codex-jl4`. Source/action review covered every application route, shared viewer, share sheet, import and unfinished-reading recovery. Native Chrome acceptance exercised wide (1280px) and narrow (390px) layouts in private static-host fixtures. Physical phone testing remains paused.

## Action map

| Surface | Main journey | Secondary/exit paths |
| --- | --- | --- |
| Home | New Reading or Practice Query → setup | History, Browse, explicit Resume/Discard unfinished reading; global Settings |
| Setup | Question → deck → count/mode → Draw cards or Start reading | Chosen gallery search/select and ordered remove/reorder; Home exit |
| Draw | Reveal/inspect cards, edit interpretation → Save Reading → saved detail | Edit setup preserves current work; Return to reading restores an unchanged reading; separate Start new reading starts fresh; global navigation |
| Saved detail | Read saved question/cards/interpretation → Share Reading | Inspect cards; History exit |
| History | Search/filter → keyboard-accessible reading link → detail | Separate confirmed Delete; Home exit |
| Browse | Select deck → card spread → inspect card | One Change deck action from spread; Home exit from deck selection |
| Settings | Edit defaults → Save Defaults | Offline cache control, archive sharing, strict legacy import; Home exit; installation/help/developer instructions |
| Import | Select file → validated preview → confirm/cancel | Failures preserve existing history and drafts; duplicates/conflicts do not overwrite |
| Share | Four explicit send/save actions | Separately labelled Preview only controls, archive selection, separate image links, Close/Escape/outside exit |
| Viewer | Inspect/navigate/turn card where applicable | Escape/outside/swipe close, focus trap/restoration, independently scrollable identity |
| Recovery | Home Resume → validated setup/Draw | Explicit confirmed Discard; fresh New/Practice remains fresh |

## Corrections implemented

Removed duplicate Settings default-value summaries and redundant Browse-spread Back action. Aligned Home History wording with global navigation. Replaced ambiguous generic Back labels with destinations or reset consequences. Labelled preview controls as preview-only, without changing four direct share actions or native Email activation. Corrected stale design-status documentation.

Saving defaults no longer mutates an active reading or its Start identity; the next genuinely fresh setup consumes a pending saved-default snapshot once, while explicit Resume preserves it. History list refresh preserves search/filter nodes, focus and caret, updates the network badge in place, and offers semantic encoded reading links separate from deletion.

## Approved product decisions implemented

The user approved distinct Edit setup and Start new reading actions. Ordinary and practice readings now preserve their current work on Edit setup. An unchanged setup can Return to reading without replacing cards, reveal state or interpretation. Changed setup clearly warns that explicitly starting again replaces the previous cards/interpretation. Start new reading and fresh Home entry remain deliberate fresh boundaries.

Enter and Shift+Enter now retain native textarea behavior and insert newlines. Only the primary Draw cards / Start reading control starts a reading. These changes are recorded in the active UI OpenSpec delta.

Final parent validation: 526 Node tests, Go/design/brand/catalog checks, 12 strict OpenSpec validations, complete browser quality suite and separate 1280px/390px clarity journeys passed. Native ordinary/practice newline, edit, unchanged return and fresh reset are exercised by the practice/static journeys. The current three narrowly scoped inline producer exemptions received independent assurance review; historical timing of the pre-refresh verification artifact cannot be established and is not claimed.

## Evidence and boundaries

524 Node tests and the complete deterministic/browser quality gate passed. Separate new clarity journey passed at 1280px and 390px. Independent result review accepted defaults isolation, semantic navigation, preserved History controls and the corrected network badge. Required previews, native sharing fallbacks, gallery/ordered selection, recovery, imports, schemas, offline cache truth and unsent Email remain intact.

Browser test repairs respected product behavior: a fresh question is supplied before accessing gated deck controls; compact navigation is opened before using its links; only child-frame `about:srcdoc` creation is excluded from preview navigation failures. Main-frame navigation, downloads and popup checks remain enforced. Draft Save uses trusted keyboard activation rather than a synthetic event. No commits, remote operations or phone-data changes were performed.
