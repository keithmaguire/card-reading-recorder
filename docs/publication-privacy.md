# Public repository privacy boundaries

## Code and private project state

This GitHub repository is public. Source, reviewed configuration, specifications and synthetic test fixtures may be published. Credentials, personal reading exports, backups, local logs and operational Beads records must remain private.

The local Beads Dolt database remains authoritative and ignored. Issue/interaction JSONL files are excluded from tracking and automatic export is disabled. Existing local records are preserved. Do not force-add them or configure Dolt replication to the public GitHub remote. Arrange an explicitly approved private backup/replication destination separately; an issue export is not a complete database backup. Shared Beads configuration/hooks remain tracked after review.

Future commits in this checkout use the repository-local GitHub noreply identity. This does not alter the global Git identity, previous commits, previously published issue exports or copies held elsewhere. GitHub secret scanning and push protection were verified enabled during this work.

## Filesystem and deployment

Ignore rules cover environment files, key/certificate containers, private export/backup/log directories and local binary/build output. Only sanitized example environment files may be published. Ignore rules are a safety net, not access control: already tracked files and Git history are unaffected.

Keep private material outside `web/` and preferably outside the checkout. Pages publishes a validated runtime dependency closure plus only catalog-listed deck manifests, cardbacks and referenced card assets. Unlisted files, unpublished decks and miscellaneous backups are not included. Canonical containment prevents graph aliases from importing unlisted deck data or outside-root files; unsafe/missing inputs fail before creating output.

The dependency-free Node HTTP and HTTPS development servers default to loopback. Keep that safe default unless deliberately testing on a trusted LAN; explicitly binding `0.0.0.0` exposes the server. These servers are not an authenticated publication boundary. Serve only the public `web/` tree, never the repository or a directory containing personal files or secrets. Keep certificates/private keys outside deployment inputs. Automatic development certificate generation optionally invokes installed OpenSSL; custom matching PEM files need no generator.

## Historical cleanup and limits

The initial audit found no credential-like matches, but found personal email in commit metadata and issue-owner fields, plus local paths and device-testing context in issue notes. With explicit user approval, published `master` was subsequently rewritten to replace personal author/committer email with the verified GitHub noreply identity and remove both operational Beads JSONL files throughout its history.

Independent verification compared every source/result commit: all other tracked file bytes, commit messages, names, dates and parent relationships were preserved. Other local branches/worktrees were intentionally left unchanged and must not be blindly merged or pushed, because they retain pre-cleanup history. Private verified backups remain outside this repository. Local Beads data was preserved, not erased.

The rewrite was published with an explicit remote lease and the resulting remote ref was verified. This removes the targeted data from reachable published `master` history, not copies held in cached GitHub objects, forks, old links or previous clones. GitHub Support may be needed to purge retained sensitive objects. Any actual exposed credential must be revoked/rotated rather than merely deleted; no credential was identified by this audit.
