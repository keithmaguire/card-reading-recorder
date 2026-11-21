# Polished HTML reading layout

## Why
USER-approved request: “THe html output looks a bit rubbish. Have the question up the top, then the cards in a single horizontal row, then the reading. Make it all look nice”. This supersedes the flat Text-dump HTML template, not the Text or Email formats.

## What Changes
- Give every selected reading an actual question heading, quiet date/deck/card-count metadata, one ordered horizontally scrollable card row, and the complete verbatim interpretation below it.
- Use warm paper/ink colors, serif headings, bounded uncropped full-source card faces, wrapped captions and restrained article dividers. Preserve archive export timestamp from existing internal serialized metadata.
- Keep HTML-only raster verification, CR escaping at both parse levels, sandbox/CSP, memoization and stale-selection protections unchanged. Bump shell v23 to v24, with deck ownership/migration and root fallback unchanged.
- Update unit and parent-only real-download geometry/semantic evidence. No new dependencies, saved-schema or export UI changes.

## Impact and Acceptance
Affected sources: `web/app-share.js`, shell version and share/journey tests. Portable CSS stays in app-share.js until planned `card-reader-codex-t2o.9`; centralization is not implemented here. No duplicate future styling task is created.

Acceptance requires complete raw interpretation equality (including CR/CRLF/LF, Unicode and numbered card names), field-preserved metadata, exact preview/download bytes, verified inert images or associated notices, 1–7 ordered cards, and real downloaded-file geometry at 320, 390 and 1024 pixels. At narrow widths only the row scrolls; first/last cards remain reachable. Parent owns browser/Go checks, isolated promotion proof and independent code plus original-contract review before integration. Physical-platform/help obligations remain unfinished. No canonical promotion or archive is performed by this change author.
