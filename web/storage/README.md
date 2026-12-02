# Saved-reading storage

`index.js` is the sole provider selection point; consumers import `readingStorage`.
No dependencies, network, authentication or provider configuration enter the UI.
`local.js` exports a factory with a lazy browser-storage getter for isolated tests.

## Contract

All methods return Promises. Errors (including invalid input, unreadable history,
serialization, unavailable storage and quota errors) **reject**. Resolution of a
mutation means persistence succeeded, not merely that an in-memory copy changed.
No method falls back to volatile storage or silently resets unreadable history.

- `list(): Promise<Array>` returns detached stored records in storage order.
- `get(id: string): Promise<object | null>` returns a detached record or `null`.
- `save(reading: object): Promise<object>` upserts and returns the persisted record.
  Input needs a nonempty string `id`. A new reading is a complete JSON-compatible
  reading snapshot; an update is a **shallow field patch**, not a replacement.
  Unmentioned fields survive. Nested fields, if supplied, replace that entire
  field. The editor supplies only `id`, `interpretation` and `editTimestamps`, so
  original card snapshots and unknown metadata are never normalized or rewritten.
  New records go first; updates retain their slot. The caller creates identifiers
  and timestamps, not the provider. Callers must not reuse an ID for a new reading.
- `remove(id: string): Promise<boolean>` deletes just that record, returning `true`,
  or returns `false` without writing if it was absent.

IDs are opaque, case-sensitive and never generated/replaced by storage. Legacy
numeric IDs are addressable by their string representation (matching existing UI
normalization); their original stored type is retained. Multiple matching IDs
cause `get`, `save` and `remove` to reject rather than arbitrarily lose records.
Records contain the application's existing `id`, `createdAt`, `question`, `deckId`,
`deckLabel`, `cardCount`, `cards`, `interpretation` and optional `editTimestamps`.
Additional JSON fields are opaque to storage. Undefined, nonfinite numbers,
functions, symbols, cycles and BigInts are not supported reading data.

`list` does not validate or normalize the domain schema. The UI still uses
`normalizeStoredReadings` to filter unusable records and sort by descending
`createdAt` (stable ties), as before. Unrenderable legacy entries remain stored
and survive unrelated mutations. Providers must not expose mutable internal state.

## Local compatibility and failure safety

The adapter retains the exact `card_reader_readings` key and JSON-array format;
there is no migration, envelope or version change. Missing storage means `[]`;
malformed JSON or a non-array rejects without writing. Each mutation freshly reads
history before changing it; it never replaces history from a stale UI snapshot.
A blocked initial read followed by recovery can therefore safely save without
losing previously unseen records. Serialization completes before `setItem`.
Browser `setItem` failure leaves its old value intact. Reads never write.

Local operations have no suspension between read and write within one call.
Independent tabs still have the existing localStorage read/write concurrency
limitations; cross-device synchronization and conflict resolution are not promised.
The UI serializes mutations, retains input on rejection and prevents navigation
while a write is pending. Future providers must preserve these method semantics
(including read-after-write visibility); they handle their own atomic mutations.

Defaults (`card_reader_defaults`), unfinished draft (`card_reader_unfinished`),
and advisory cached-deck IDs (`card_reader_cached_decks`) remain separate in
`../reading-storage.js`. CacheStorage holds shell/deck assets, managed by the
service worker and deck-cache helpers, not this contract. No sessionStorage,
IndexedDB or server-side reading persistence exists.

The service worker precaches both runtime storage modules in shell v37; old and
new shells use the same saved-data format. Pages' existing module graph builder
includes them without any new build tooling. Reusable tests in
`contract-tests.js` accept a fresh-provider factory; the local suite supplies an
isolated Map-backed browser-storage double, not real user data or network.
