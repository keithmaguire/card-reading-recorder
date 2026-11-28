# Dependency-free Node HTTPS tooling (phase 1)

## Why
Local HTTPS/PWA testing must remain available before any proposal to retire Go or Python tooling. Static Pages distribution does not itself supply a local TLS host.

## What changes
Add a Node built-in HTTPS host reusing the static request handler, with explicit certificate loading and optional OpenSSL self-signed generation. Preserve all existing Go/Python sources, dependencies, workflows and browser fixture selection. See docs/node-tooling-migration.md for capability acceptance and outstanding evidence.

## Acceptance boundary
GET/HEAD routes, asset MIME/bytes, reserved API 404, base/strict mode and realpath containment remain shared. Certificate pairs are never overwritten; half-pairs and invalid keys fail explicitly. Generation uses private temporary output and a mode-0600 key. Loopback is the default; LAN binding is opt-in and does not imply certificate trust. Parent independent parity and combined/browser checks are required before phase 2; this proposal grants no deletion authority.
