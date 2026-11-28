# Explicit draft card-name copy

## Why
After interpretation has been edited, reveal correctly stops automatic replacement, but users need an explicit way to refresh the generated card list without losing notes.

## What Changes
Add Draw-only **Copy card names to interpretation**. Each activation replaces only a verified generated prefix with the current ordered face-up names / Face Down markers. Preserve initial prefill, unedited reveal updates and dirty guard. Persist narrowly scoped prefix provenance only in the unfinished draft; no saved-reading schema, editor or timestamp changes. Unknown/edited/removed blocks are preserved, with explanatory prepend fallback and idempotent subsequent presses. Acceptance and independent review are recorded alongside this proposal.

## Design and evidence boundary
Provenance is an exact formatter-produced prefix, not a Cards-header parser. A changed or removed prefix loses authority; explicit copy prepends without deleting unknown text. Legacy inference enumerates at most 128 masks for at most seven cards and rejects ambiguous boundaries. Native textarea reconciliation preserves source newline spelling in authored notes. Full interpretation recovery is independent of optional prefix provenance: a finite total limit of 1,048,576 UTF-16 code units (JavaScript `.length`) includes both list and notes. Validation and copy preflight share this limit; oversized copy results are refused with actionable feedback and no text/provenance mutation or truncation. Other field bounds remain unchanged. No saved-reading metadata is added.

Implementation and acceptance progress remain parent-owned in Beads, not a duplicate tasks checklist. Bounded Node behavioral/integration checks cover hostile names, body headers, repeated actions, recovery, storage failures and actual listeners. Real-app offline/reload browser journeys and independent risk-boundary review have passed; see the accompanying acceptance evidence.

## Impact
Reading UI, unfinished draft allowlist, offline shell v35 and bounded/unit plus real-app browser journey evidence. No new dependency or external service.
