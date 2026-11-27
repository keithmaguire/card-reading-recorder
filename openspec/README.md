# Requirements and change lifecycle

## Canonical baseline

`specs/<capability>/spec.md` contains the reconciled, implemented baseline, not every proposed feature. The baseline was established from committed application sources and available tests through `reconcile-implemented-baseline`. It does not claim that unrun physical-device acceptance passed.

The user confirmed these choices during reconciliation:

- Home remains a dashboard; New Reading and Browse Cards remain separate pages.
- Interpretation is immediately available, including before random cards are revealed.
- Offline message/email preparation remains available; actual delivery depends on the receiving app and connectivity.
- USER-approved [`plain-text-email-sharing`](changes/archive/2026-11-21-plain-text-email-sharing/proposal.md) is promoted and archived: ordinary text-only mailto, full selectable text fallback and separate native image access supersede HTML/EML email clauses. Earlier archives are unchanged. Physical mail-handler/image-paste verification remains open in `card-reader-codex-e4v`; design centralization is implemented and verified, pending canonical promotion review. Standalone HTML-email style leaf `card-reader-codex-t2o.5` is superseded, not implemented; browser sharing styles remain covered by the other design tasks.
- Installation attempts to cache every discovered deck; incomplete downloads are not complete offline decks.
- USER-approved [`html-file-sharing`](changes/archive/2026-11-21-html-file-sharing/proposal.md) replaces visible JSON exports/previews with Text and standalone HTML choices and gives **Send as email** matching primary-button styling. Saved JSON records and question-first detail are unchanged. The subsequent [`polished-html-layout`](changes/archive/2026-11-21-polished-html-layout/proposal.md) promotes the question → single horizontal card row → full reading hierarchy and responsive warm-paper presentation. HTML-file presentation centralization is implemented in `card-reader-codex-t2o.9`; neither change revives HTML Email/EML or closes physical-platform work.
- Deck tiles retain first-card-face previews, with cardbacks as fallback.
- Count buttons retain responsive wrapping on narrow screens.
- Draw cards retain fitted widths and controlled overlap rather than a horizontally scrolling Draw container.

## Active changes

| Change | Why it remains active | Beads source of truth |
| --- | --- | --- |
| `pwa-ui-pages-and-navigation` | Help-first placement implemented; actual physical-platform native-share acceptance remains. | `card-reader-codex-e4v` |
| `ui-overhaul-2026` | Residual keyboard, thumbnail and excerpt work implemented and browser-verified; pending canonical promotion review. | `card-reader-codex-y5l` |
| `centralized-design-system` | Implemented and verified across online/offline, responsive, motion, viewer and portable-export surfaces; pending canonical promotion review. | `card-reader-codex-t2o` |
| `static-deck-catalog` | Static-only hosting, developer catalog and migration implemented and verified; pending promotion. | `card-reader-codex-4id` |
| `unfinished-reading-drafts` | Explicit recovery and safe versioned autosave implemented; real storage/reload/save/discard verified. | `card-reader-codex-cym` |
| `restore-legacy-json` | Strict previewed legacy import, non-overwriting merge and safe identity roundtrip implemented and verified. | `card-reader-codex-h7p` |
| `practice-query` | User-approved implementation and automated/Chrome offline acceptance complete; retained active pending canonical promotion/archival review. See its acceptance record. | `card-reader-codex-v23` (proposal), `card-reader-codex-xu2` (implementation) |

Historical proposal/design/checklist material is labelled where it conflicts with the reconciled baseline. Original full deltas remain in Git history. No historical checkbox was automatically marked complete. Do not interpret `openspec list` task counts as Beads progress: newer changes intentionally use Beads rather than a duplicate `tasks.md` tracker.

## Completed chosen-reading promotion

`specified-card-readings` is officially archived under `changes/archive/`; canonical reading UI, progressive setup and cinematic reveal now include the accepted chosen-reading behavior. Origin: `card-reader-codex-n32`; completion: `4gq` and all leaves, including zoom identity `.8` and mode/primary CTA `.9`. Separately completed UI fresh-question focus `y5l.1` and reduced-motion crossfade `y5l.4` were consolidated for promotion, not attributed to the original chosen request. The archive retains completion provenance and verbatim original proposal/design/deltas, including the transferred UI blocks.

Completion/open/planned tracker statuses here are supplied parent acceptance context, not independently queried by this documentation operation. Physical-platform native-share acceptance remains active PWA work; no unrun assistive-technology certification is claimed. Design centralization is implemented; see `docs/backlog-acceptance.md` for cumulative evidence and limits.

## Maintaining the lifecycle

1. Read the canonical capability before proposing a delta. ADDED introduces a genuinely new requirement; MODIFIED must match an existing canonical requirement name and include its complete intended replacement. Preserve baseline scenario names when extending them: validation also guards against accidentally dropping existing scenarios.
2. Track implementation, blockers, validation and user decisions in Beads. Keep unfinished requirements active even if adjacent code has landed.
3. Revalidate overlapping changes when rebasing or archiving. Fresh focus and reduced-motion crossfade are canonical after chosen-reading promotion; their superseded UI replacement blocks have been removed. Every surviving active MODIFIED block must retain the complete post-archive target, including its named scenarios and clauses; neither future UI nor PWA archival may erase accepted behavior.
4. Review implemented behavior and actual acceptance evidence before archiving. Preserve unresolved gaps and unrun platform checks as active work.
5. Archive a genuinely completed change with `openspec archive <name> --yes`, review the resulting canonical diffs, then validate again. Do not use `--skip-specs` or disable validation to conceal an incomplete feature.

Useful read-only checks:

```sh
openspec list --specs --json
openspec list --json
openspec validate --all --strict --no-interactive
openspec doctor --json
bd ready --json
```

Structural validation is not proof of implementation, browser compatibility or completed acceptance. Requirement-name matching and overlapping deltas also need review. Canonical baseline changes are documentation changes, not permission to alter application behavior without its own implementation task.
