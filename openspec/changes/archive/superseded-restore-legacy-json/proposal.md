> SUPERSEDED by remove-legacy-json (xt0). Historical only; archived WITHOUT canonical promotion. Never promote the enclosed restore delta.

# Restore legacy JSON readings (h7p)

Add Settings file import for existing version 1.0 single-reading and archive JSON exports only. No export UI, HTML/Text import, new schema, or draft changes.

High-risk boundaries: raw validation must precede normalization, archive failure is atomic, identities never change, and storage succeeds before application state changes. Independent contract/security review and parent-run real browser evidence are required before integration.

Implementation boundary: strict pure parser/merge planner plus a cohesive file/confirmation controller; minimal Settings and route hooks. Existing unavailable-deck snapshots remain valid. Tests cover malformed values, unsafe URLs, duplicate/conflicting identities, failed writes and stale asynchronous reads. Parent owns combined checks and closure.
