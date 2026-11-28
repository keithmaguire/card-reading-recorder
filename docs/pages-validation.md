# Repository artifact validation (parent-run browser gate)

Automated artifact gate (parent only, after model subprocesses exit):

```sh
NODE_OPTIONS=--max-old-space-size=256 node scripts/pages-artifact-journey.mjs
```

This creates private decks/profile, builds the actual repository artifact, verifies
static 404s, hash detail and legacy image Text/HTML preparation, clears HTTP cache,
stops its owned host and repeats after reload. It does not establish the remaining
random/chosen, history/editor, Settings/sentinel-cache acceptance below; those
remain parent gates. No browser execution is claimed by adding this runner.

Build into a **new, private output directory** (the builder refuses existing directories):

```sh
NODE_OPTIONS=--max-old-space-size=256 node scripts/build-pages.mjs /tmp/owned-pages-artifact
WEB_ROOT=/tmp/owned-pages-artifact WEB_BASE=/card-reading-recorder/ STATIC_404=1 ADDR=127.0.0.1:8080 node scripts/serve-static.mjs
```

Use a new disposable browser profile. Never seed an existing user library.
Confirm `/card-reading-recorder/history` and nonexistent assets return 404, while
`/card-reading-recorder/#/history` opens and reloads. Exercise direct `#/new`,
`#/practice`, `#/history`, and `#/reading/<encoded-id>` entry, back/forward and
saved-editor cancellation. Save random and chosen fixture readings and verify
history/detail, Text, standalone HTML and image sharing preparation.

Seed fixture snapshots with root-relative `/decks/<known-deck>/<image>` and
same-origin absolute equivalents; verify displayed grid, zoom, journal thumbnail,
HTML preparation and image attachments without changing stored JSON. Include an
external URL and another application's path as negative fixtures.

Create sentinel root and other-deployment caches. Wait for the worker to activate
and Settings to report a complete deck. Clear the owned deck through Settings;
verify sentinels survive, then prepare the deck again. Clear browser HTTP cache
through DevTools protocol, stop the server process, and reload the hash detail.
Verify detail images, new local reading, Text and HTML preparation with the host
stopped. Offline emulation alone is insufficient. Record worker/cache names,
requests, console errors and unchanged persisted snapshots.

These are required acceptance steps, **not evidence they have run**. Independent
cache/migration and original-contract review remains required before integration.
