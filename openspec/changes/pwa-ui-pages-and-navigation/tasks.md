> Historical checklist retained as evidence, not an active work tracker. Canonical specs and the reconciled proposal supersede obsolete page counts, interpretation gating and offline restrictions below. Beads `card-reader-codex-e4v` tracks remaining actual-platform acceptance and `card-reader-codex-zsp` tracks top-of-Settings help placement. The user confirmed retaining the fitted/overlapping Draw row; any contrary scrolling description below is superseded. Unrun checks have not been marked complete; new work is tracked exclusively in Beads.

## 1. Information Architecture and Flows

- [ ] 1.1 Implement the six-page navigation structure defined in `reading-ui-pages-and-navigation`
- [ ] 1.2 Implement route/state transitions for Home -> Draw (reveal stage) -> Draw (interpret stage) -> Reading Detail
- [ ] 1.3 Implement secondary navigation for History, Settings/Decks, and Install & Offline Help

## 2. Page-Level UI

- [ ] 2.1 Build Home/New Reading controls for question, deck selection, and card count
- [ ] 2.2 Build Draw Cards reveal interactions for selected card count
- [ ] 2.3 Build staged interpretation editor below cards on Draw page with Save Reading action
- [ ] 2.4 Build Reading Detail presentation and per-reading share actions (save file, send message, send email)
- [ ] 2.5 Build History list and detail navigation
- [ ] 2.6 Build Settings/Decks controls for defaults, cache status, clear cache, and share archive actions (save file, send message, send email)
- [ ] 2.7 Implement share sheet labels, helper text, success toasts, and offline disabled-state copy per design
- [ ] 2.8 Implement share payload templates, subject/body mapping, and deterministic filename generation
- [ ] 2.9 Increase card display size to target large touch-friendly presentation
- [ ] 2.10 Implement responsive breakpoints for phone/tablet/desktop layout optimization

## 3. PWA Install and Offline Behavior

- [ ] 3.1 Add web app manifest and installable metadata for standalone launch
- [ ] 3.2 Implement service worker strategy for app shell plus deck caching on first use
- [ ] 3.3 Implement offline gating so Save to File remains available while message/email share actions require online mode
- [ ] 3.4 Add offline state messaging and action-level feedback

## 4. Validation and Acceptance

- [ ] 4.1 Verify all scenarios in `reading-ui-pages-and-navigation/spec.md`
- [ ] 4.2 Verify all scenarios in `pwa-install-and-offline-view/spec.md`
- [ ] 4.3 Validate OpenSpec change artifacts pass `openspec validate --changes pwa-ui-pages-and-navigation`
- [ ] 4.4 Validate share action behavior and fallbacks on iOS Safari, Android Chrome, and one desktop browser
