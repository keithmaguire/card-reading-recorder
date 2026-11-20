## Current planning status

Design centralization remains planned (`card-reader-codex-t2o8`, per parent context), not implemented. The historical sequencing note below predates completion of chosen-reading `4gq`, including zoom `.8`, mode/CTA `.9` and its browser journey. Preserve those accepted refinements during future relocation; do not treat them as pending integration. No design-system requirement is promoted by the chosen-reading archive.

## Why

The app's visual language is mostly defined in `web/styles.css`, but browser templates, JavaScript layout options, standalone email templates, PWA metadata and icon assets also contain design decisions. A visual redesign currently requires searching unrelated application code. The user requested one well-documented design location and confirmed that plain CSS, JavaScript and HTML are appropriate; introducing SCSS or Jinja would add unnecessary tooling.

## What Changes

- Make `web/design/` the authoritative home for authored visual definitions, browser styles, layout/motion policy, email presentation, branding and UI artwork.
- Document entry points, ownership, component/selector mapping, tokens, deliberate app/email differences, generated outputs, runtime-measurement exceptions and verification commands in `web/design/README.md`.
- Remove authored browser presentation literals from application templates and event/layout code; retain semantic markup and runtime measurements there.
- Centralize email style definitions while continuing to emit portable, self-contained inline-styled email HTML.
- Centralize PWA/brand metadata and UI icon sources, with checked generated compatibility outputs where platform-required locations must remain outside the directory.
- Add ownership, generated-output and offline import/precache checks, plus browser regression coverage.
- Use small dependency-ordered Beads tasks, not a parallel Markdown task list.

## Capabilities

### New Capabilities
- `design-system`: Central ownership and documentation of design definitions across browser, email and installed-app surfaces.

### Modified Capabilities
- None. This change preserves reading behavior, saved/export schemas and the approved chosen-reading requirements.

## Impact

- Browser: `web/styles.css`, application templates, responsive strip settings, motion settings, stylesheet/asset references and related tests.
- Email/share: `web/app-share.js` presentation definitions and self-contained email output tests; not share/export schema or delivery behavior.
- Branding/offline: HTML/PWA metadata, UI icons, service-worker shell version/precache, and browser-fixture asset copying.
- Tooling: dependency-free Node checks or generation commands where needed. No SCSS, Jinja, template engine, CSS framework, bundler or mandatory browser dependency for basic `npm test`.
- Sequencing: land or explicitly reconcile the pending zoom-caption and mode/CTA refinements before moving their files. Preserve the paused online browser journey and update its fixture asset discovery when necessary. This specification does not claim that the runtime migration is already implemented.
