## Why

The app is fully functional but feels transactional — forms, plain lists, basic image swaps. The visual theme (Art Nouveau, warm palette, Fraunces serif) signals something meaningful, but the interaction patterns undermine that intent. Users performing a personal ritual deserve an experience that matches the ceremony of the act.

## What Changes

- Replace the Home/New Reading form grid with a sequential, step-by-step ritual flow that guides the user through question → deck → card count as distinct focused moments.
- Add cinematic card reveal: 3D CSS flip animation on reveal, staggered fan-in entrance when the Draw page loads, and an enhanced zoom view with card name typography.
- Redesign the History list into a personal journal/grimoire view: each reading rendered as a rich card with mini card thumbnails, question headline, interpretation excerpt, and metadata badge footer.

## Capabilities

### New Capabilities
- `home-screen-ritual-flow`: Sequential three-step input flow on Home replacing the form grid.
- `card-reveal-cinematic`: 3D flip animation on card reveal, staggered entrance animation, enhanced zoom view with card name.
- `history-journal-view`: Rich journal-card layout for History entries with thumbnails, headline, and excerpt.

### Modified Capabilities
- `reading-ui-pages-and-navigation`: Updated to reflect new Home step flow and History card layout.

## Impact

- Affects `web/styles.css`, `web/app.js`, and `web/index.html`.
- No changes to backend, data model, routing, or share logic.
- Progressive enhancement only — all existing functionality is preserved; this change adds presentation layers.
