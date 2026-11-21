## Why

USER-approved: Firefox Android and Firefox Fedora currently download EML drafts. The user explicitly replaces the old HTML/EML email contract with text-only email and an optional way to copy/save individual card images, without OAuth, native integration, new dependencies or backend work.

## What Changes

- Use an ordinary, synchronously activated mailto link containing the complete prepared subject and plain-text body for a single reading or exactly the selected archive.
- Keep the share sheet open, with selectable full text for unconfigured handlers or mailto length limits. Do not detect handler availability or claim delivery.
- Offer real, lazy full-source images with native browser copy/save menus and individual safe open/save links. Explain that paste support varies and save-and-attach is the fallback.
- Retire HTML email/MIME/EML construction, email-file sharing/download and internal email filenames after caller tracing. Preserve Message preparation, Text/JSON schemas, saved records and cache migration.
- Rebase the active PWA fallback delta and retarget only email-specific future design centralization clauses. Design centralization remains planned.

## Capabilities

### Modified Capabilities
- `reading-ui-pages-and-navigation`: text-only email preparation, honest fallbacks and separate native image access.

## Impact

Runtime: `web/app-share.js`, `web/app-core.js`, `web/app.js`, `web/styles.css`, shell v22 (deck cache v3 unchanged). Tests cover encoding, ordering, unsafe URLs, independent Message memoization and share-sheet lifecycle. Optional browser verification uses private fixtures and inspects/intercepts the protocol boundary, never a real mail account or clipboard.

## Approval and promotion boundary

This is the approved pending active email change, explicitly superseding canonical HTML/EML clauses. The child leaves canonical specs and historical archives unchanged. Parent independently reviews original/new contracts and code, runs browser/Go checks after model subprocesses exit, and owns canonical promotion/archive and Beads updates. No physical Firefox or native mail-handler certification is claimed.
