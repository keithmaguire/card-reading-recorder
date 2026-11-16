# Requirements and change lifecycle

## Canonical baseline

`specs/<capability>/spec.md` contains the reconciled, implemented baseline, not every proposed feature. The baseline was established from committed application sources and available tests through `reconcile-implemented-baseline`. It does not claim that unrun physical-device acceptance passed.

The user confirmed these choices during reconciliation:

- Home remains a dashboard; New Reading and Browse Cards remain separate pages.
- Interpretation is immediately available, including before random cards are revealed.
- Offline message/email preparation remains available; actual delivery depends on the receiving app and connectivity.
- Installation attempts to cache every discovered deck; incomplete downloads are not complete offline decks.
- Text and JSON remain separate export choices, and saved detail remains question-first.
- Deck tiles retain first-card-face previews, with cardbacks as fallback.
- Count buttons retain responsive wrapping on narrow screens.
- Draw cards retain fitted widths and controlled overlap rather than a horizontally scrolling Draw container.

## Active changes

| Change | Why it remains active | Beads source of truth |
| --- | --- | --- |
| `pwa-ui-pages-and-navigation` | Top-of-Settings help placement and actual iOS/Android/desktop native-share acceptance remain. | `card-reader-codex-zsp`, `card-reader-codex-e4v` |
| `ui-overhaul-2026` | Initial focus, deck arrow keys, unavailable-thumbnail fallback, reduced-motion crossfade and excerpt-budget verification remain. | `card-reader-codex-y5l` |
| `specified-card-readings` | Much core code has landed, but mode/CTA refinement and browser/offline/keyboard acceptance are not complete. | `card-reader-codex-4gq` |
| `centralized-design-system` | The native-web design consolidation is specified and planned, not implemented. | `card-reader-codex-t2o` |

Historical proposal/design/checklist material is labelled where it conflicts with the reconciled baseline. Original full deltas remain in Git history. No historical checkbox was automatically marked complete. Do not interpret `openspec list` task counts as Beads progress: newer changes intentionally use Beads rather than a duplicate `tasks.md` tracker.

## Maintaining the lifecycle

1. Read the canonical capability before proposing a delta. ADDED introduces a genuinely new requirement; MODIFIED must match an existing canonical requirement name and include its complete intended replacement. Preserve baseline scenario names when extending them: validation also guards against accidentally dropping existing scenarios.
2. Track implementation, blockers, validation and user decisions in Beads. Keep unfinished requirements active even if adjacent code has landed.
3. Revalidate overlapping changes when rebasing or archiving. Setup and reveal are intentionally touched by both residual UI work and chosen-reading work; neither may silently erase the other's accepted requirements. Initial question focus is not yet implemented merely because both active deltas request it.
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
