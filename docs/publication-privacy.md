# Public repository privacy boundaries

## Code and private project state

This GitHub repository is public. Source, reviewed configuration, specifications and synthetic test fixtures may be published. Credentials, personal reading exports, backups, local logs and operational Beads records must remain private.

The local Beads Dolt database remains authoritative and ignored. Issue/interaction JSONL files are excluded from tracking and automatic export is disabled. Existing local records are preserved. Do not force-add them or configure Dolt replication to the public GitHub remote. Arrange an explicitly approved private backup/replication destination separately; an issue export is not a complete database backup. Shared Beads configuration/hooks remain tracked after review.

Future commits in this checkout use the repository-local GitHub noreply identity. This does not alter the global Git identity, previous commits, previously published issue exports or copies held elsewhere. GitHub secret scanning and push protection were verified enabled during this work.

## Filesystem and deployment

Ignore rules cover environment files, key/certificate containers, private export/backup/log directories and local binary/build output. Only sanitized example environment files may be published. Ignore rules are a safety net, not access control: already tracked files and Git history are unaffected.

Keep private material outside `web/` and preferably outside the checkout. Pages publishes a validated runtime dependency closure plus only catalog-listed deck manifests, cardbacks and referenced card assets. Unlisted files, unpublished decks and miscellaneous backups are not included. Canonical containment prevents graph aliases from importing unlisted deck data or outside-root files; unsafe/missing inputs fail before creating output.

The optional Python HTTPS development server still requires care: its default LAN binding and filesystem-serving behavior are not an authenticated publication boundary. Prefer the loopback Node static server for local use, or explicitly restrict a development HTTPS server to trusted interfaces; never serve a directory containing personal files or secrets.

## Existing public exposure

The audit found no credential-like matches across the scanned published history, but did find personal email in commit metadata and issue-owner fields, plus local paths and device-testing context in historical issue notes. Current exclusions do not remove those historical copies. Removing them needs a separately scoped, backed-up history rewrite and lease-protected push. Cached GitHub objects, forks and prior clones cannot be recalled by a rewrite. Any actual exposed credential must be revoked/rotated rather than merely deleted.

No historical cleanup, source publication or repository-wide identity rewrite is implied by these preventive changes.
