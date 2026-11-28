# GitHub Pages repository deployment

## Why

The approved deployment is https://keithmaguire.github.io/card-reading-recorder/. The current application assumes origin-root resources, clean-path server fallback and origin-wide cache names. Copying `web` alone therefore does not satisfy repository Pages hosting.

## What changes

Add a dependency-free native-JavaScript artifact builder and deployment-aware runtime URLs, routing and cache ownership. The published artifact contains only web runtime resources and deck content, with `.nojekyll`. Repository deployment uses hash routes; existing root-hosted clean routes remain supported. Add a master-push/manual Pages workflow with least required permissions and no Go build.

Existing saved records are not migrated or rewritten. Same-origin root image snapshots retain compatibility through non-destructive resource resolution at read/share time. Root cache migration remains explicitly root-only; repository workers never adopt or delete root or other deployments' caches.

## Protected contracts

Preserve canonical reading UI, local persistence, draft recovery, native sharing fallbacks and standalone HTML/Text export. Preserve static-deck-catalog discovery validation, complete-deck reporting and publish-metadata-last cache behavior. This change does not promote or archive other active changes or assert physical-platform acceptance.

## Evidence and review boundary

High risk: cache deletion, persisted URL interpretation, offline module closure and static routing cross ownership boundaries. Require bounded Node regressions for deployment URL/routing decisions, exact runtime asset closure, malformed/unsafe references, cache isolation and root migration. Require parent-run real subdirectory/static-404 browser acceptance with a private profile, stopped host and cleared HTTP cache. Independent review must separately examine cache ownership/migration and original contract preservation. No hosted deployment or browser acceptance is implied by structural checks.

## Status

Proposal and design only. Implementation and all acceptance remain outstanding. No production changes are authorized by this document beyond the feature already approved by the task owner.
