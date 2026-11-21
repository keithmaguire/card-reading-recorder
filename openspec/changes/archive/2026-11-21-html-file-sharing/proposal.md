# HTML file sharing

## Why
The approved user request replaces the visible JSON export with standalone HTML containing reading text and card images, and makes the Email anchor look like the other buttons with the exact label "Send as email".

## What Changes
- Replace JSON file actions/previews in both sheets with independently prepared, memoized HTML files and sandboxed previews.
- Preserve plain-text native mailto, Message, Text, saved JSON records, storage versions, modes and ordering.
- Embed only inert raster data images with missing-image notices; guard async publication/download after close or changed selection.
- Bump shell v22 to v23 without changing deck migration or root fallback.
- Retarget active PWA and future design language without implementing the design migration or closing platform obligations.

## Impact
Affected capabilities: reading-ui-pages-and-navigation and pwa-install-and-offline-view. No saved-record migration or rewriting of earlier historical archives is part of this change. Parent browser/offline validation and independent security/runtime plus original-contract review are required before integration. Canonical promotion uses the official archive operation.

## Tracking
Implementation and acceptance are tracked in Beads `card-reader-codex-g15`, not a duplicate Markdown checklist. Physical-platform verification remains open in `card-reader-codex-e4v`; design centralization remains planned.
