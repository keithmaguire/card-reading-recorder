## Decisions

Email is a real mailto anchor, not a Web Share file. `createShareContent().getEmail()` synchronously memoizes `{ subject, text, href }` independently of the existing Message promise. Subject CR/LF become spaces; both subject and the complete body are separately UTF-8 query encoded with no recipient, truncation or arbitrary length limit. Preview uses the same prepared subject/text. The link is refreshed synchronously on archive selection before asynchronous Message preview preparation.

No handler-detection API is assumed. Activating Email neither closes the sheet nor reports success. The Email pane explains editable unsent drafts, missing handlers and client URI limits, and retains selectable full text. Message capability checks, file fetching, attachment preview safety and cancellation remain independent and unchanged.

Native details contain grouped reading question/date/deck and ordered card position/name/full-source images. Only HTTP(S) source URLs are used for lazy images and individual open/save links; labels are HTML escaped. No thumbnails, Clipboard API, canvas/PNG conversion or permissions are involved. Browser menu copy/paste support varies; save-and-attach is explicitly documented. Broken remote images retain alt text, labels and source links; absent/unsafe URLs show an unavailable message. Empty archive selection disables the email link and clears preview; request tokens prevent pending previews from publishing after close or selection changes.

## Retirement boundary

Original callers: app.js `sendAsEmail` consumed EML/filename and alone called `downloadBlob`; `createShareContent.getEmail` alone called reading/archive HTML and MIME builders. `fetchImageDataUrl` was only supplied for HTML email. These paths and emailFilename metadata are retired by explicit USER supersession, not retained for obsolete tests. `buildCardImageFile`, `blobToDataUrl`, `safeImageDataUrl` and Message file capability behavior remain. Archive payload gains internal `readings` solely for its concrete native gallery consumer; serialized JSON/Text bytes and saved records do not change.

## Evidence and limits

Bounded Node tests cover exact text/preview/mailto equality, long multiline Unicode, query/header injection, native image associations and unsafe URLs, plus existing Message/Text/JSON regressions and source-path share state. Shell v21 upgrades to v22 while deck v3, real legacy v1 migration and root offline fallback remain tested. Optional real-app browser journey uses the existing private fixture and inspects actual rendered anchors/images and lifecycle; parent must execute it. Headless emulation does not certify Firefox physical gestures, OS handlers, email sending or native menu copy. Independent code and original/new contract review remain parent acceptance gates.

## Deferred work

No web/design migration, saved-history changes, reveal schema changes, RDM/zoom/async-start changes or unrelated UI improvements. Centralization remains planned under epic `card-reader-codex-t2o`; parent decides retirement/retarget of its email leaf `.5`. Existing help-placement and actual-platform acceptance obligations remain open.
