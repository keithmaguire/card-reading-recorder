## Current planning and prerequisite status

This migration remains planned (`card-reader-codex-t2o8`, per parent context). Chosen-reading `4gq` and all leaves, including zoom `.8`, mode/CTA `.9` and the browser journey, are complete. The pending/paused sequencing paragraph below is historical, not a current blocker or permission to access other worktrees. Future migration must preserve the integrated behavior and fixtures. UI focus `y5l.1` and crossfade `y5l.4` are separately completed canonical refinements; residual UI and PWA obligations remain active.

## Context

The application is a static HTML/CSS/JavaScript PWA served by a small Go server. Its browser stylesheet is centralized, but not all authored design decisions are. Email needs independent inline presentation, JavaScript currently supplies visual strip and animation constants, and installed-app appearance includes metadata and icons. The user approved retaining plain web technologies rather than adding SCSS or Jinja.

## Goals / Non-Goals

**Goals:**
- Give a designer one authoritative, documented directory to inspect and modify.
- Separate presentation policy from application behavior and measured runtime data.
- Preserve standalone email portability, accessibility, responsive behavior and offline operation.
- Preserve the appearance established by separately approved visual refinements during relocation.

**Non-Goals:**
- A visual redesign, new theme, CSS framework, server templating system or build-tool migration.
- Moving reading state, validation, route handling, layout algorithms or user/deck content into the design system.
- Altering saved readings, share/export schemas, cache ownership rules or unrelated modal behavior.

## Decisions

### One source directory, native formats

Use `web/design/` for authoritative visual sources. The planned organization is:

- `README.md`: inventory, ownership, component mapping, editing recipes and verification commands.
- `styles.css`: browser styles, organized and documented by tokens, foundations, components, responsive rules and reduced-motion behavior.
- `layout.js`: named visual layout/motion policies consumed by existing application/layout logic where CSS alone is unsuitable.
- `email.js`: named email style definitions, including any deliberately different email palette, typography, spacing and image rules.
- `brand.json`: installed-app/browser brand metadata and references to icon sources.
- `icons/`: UI and PWA artwork sources, retaining attribution/licensing information.

Filenames may be refined during the initial inventory, but authoritative presentation must not escape this directory. Browser CSS remains ordinary CSS, with custom properties for shared tokens. JavaScript modules remain ordinary ES modules. Do not introduce a preprocessor, template engine or bundler as a prerequisite.

### Define the boundary, not a ban on all numbers or inline output

Author-authored colors, font choices/sizes, spacing, decorative borders, shadows, radii, visual breakpoints, animation timing and visual layout thresholds belong in the design directory. Component structure and semantic/accessible markup remain in application renderers and reference named classes or imported design definitions.

Measured widths, calculated overlap/gaps, selected-card counts, card indices and other runtime data may be passed to declared CSS custom properties outside the directory. Layout calculations remain in the existing pure helper; their aesthetic defaults and call-site policy move into named design definitions. Prefer CSS for presentation and motion, using data-only custom properties where JavaScript supplies an index or measurement. Do not disguise fixed design literals as runtime data.

Document the exact runtime exception sites and their purpose. Content assets (tarot deck images/manifests), user interpretation text, protocol/schema constants and functional validation limits are not UI design definitions. UI/PWA artwork and brand colors are.

### Centralize email source, keep portable output

Email clients cannot be assumed to load app stylesheets or resolve CSS custom properties. Keep the existing email template structure and escaping behavior, but source its concrete visual values from `web/design/email.js`. Emitted email HTML must remain self-contained and inline-styled, including archive emails. The centralization rule applies to authored sources, not a ban on inline presentation in generated email output.

Do not force browser and email palettes to match when that would change current appearance. Document intentional channel differences rather than silently restyling exports. Preview and emitted MIME HTML must continue to use the same prepared content and card order.

### Platform outputs may be generated, not independently authored

HTML theme metadata, the web manifest and stable icon URLs may need output files outside the design directory. Prefer direct references to central assets when compatible. Where an external location is required or retained for compatibility, use a small dependency-free generator/check command from the central brand source, with clearly delimited generated regions or clearly marked generated files. Do not turn the whole application HTML into a new template system.

Document each generated output, source and regeneration command. A check must fail if outputs drift. Preserve app identity, icon attribution, installation behavior and existing URLs unless a migration is explicitly tested.

### Loading and offline integration are part of the migration

Update the actual HTML stylesheet reference and all runtime imports, CSS/asset URLs and fixture copying rules. Any new runtime module, stylesheet or UI asset must be available offline through shell precaching or an explicitly tested equivalent; CSS imports/URLs require coverage, not only JavaScript imports. Increment the shell version for runtime changes while retaining deck-cache ownership/version and migration rules.

A compatibility stylesheet, if retained, may only forward to the authoritative stylesheet and must be documented and tested offline; it must not become another authored style source.

### Preserve pending work and migrate incrementally

The zoom-caption refinement (`card-reader-codex-4gq.8`), mode/primary-action refinement (`card-reader-codex-4gq.9`) and online browser journey (`card-reader-codex-4gq.7.1`) have existing work or commitments. Do not overwrite their worktrees or integrate their changes incidentally. Resolve or land their work before dependent relocation. The inventory task may inspect committed sources, while browser-asset migration must include the integrated journey's fixtures.

Each migration leaf must be individually reviewed, tested and integrated before a dependent task starts. Shared production-file edits are sequential. Beads is the durable implementation plan; no Markdown task checklist is introduced.

## Validation Approach

- Ownership checks reject new authored browser inline style literals or application-side design constants outside the directory, with narrow documented data-only and generated-email exceptions. Include negative controls so the guard demonstrably catches a new stray style.
- Generated metadata/icon output checks detect drift without writing files during basic tests.
- Test actual entry-point and transitive runtime/CSS/asset precache coverage, not a manually duplicated import list alone.
- Preserve existing unit, navigation, draft, reveal, normalization, share-preview and MIME/email-output regressions.
- Run optional real-browser online/offline, wide/narrow, keyboard, reduced-motion and visual-hierarchy checks. Verify styles and assets load after a server-offline reload, not just a mocked offline flag.
- Keep `npm test` dependency-free and browser-optional. Run Go tests/vet/server build for integration.

## Risks / Trade-offs

Moving CSS and artwork can break relative asset URLs, source-reading tests, stale service-worker clients and browser-fixture copies. Explicit loading/precache tests and staged commits mitigate this. A naive style guard can misclassify generated email or legitimate measurements; document and narrowly test exceptions rather than scanning every numeric literal indiscriminately. Design documentation must evolve with production sources or it will become another stale inventory.
