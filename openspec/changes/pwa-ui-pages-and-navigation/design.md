## Historical design context — reconciled 2026-11-15

This document preserves the original design discussion; it is not the current normative baseline. Canonical `openspec/specs/` and the revised proposal/delta take precedence. The user confirmed the current Home dashboard and separate setup/browse, immediately visible interpretation, offline share preparation, install-time attempts to cache all decks, separate Text/JSON choices and question-first saved detail. Conflicting text below is superseded. Remaining actual-platform share acceptance is tracked in Beads `card-reader-codex-e4v`; top-of-Settings help placement is tracked in `card-reader-codex-zsp`. The user subsequently confirmed retaining the fitted/overlapping Draw row, superseding the older horizontal-scrolling intent below. No physical-platform pass or completed placement is inferred here.

## Approved file-format and button update — 2026-11-21

The later `html-file-sharing` contract replaces visible Save as JSON/JSON previews with Save as HTML/HTML previews for single readings and selected archives. Files contain full text and embedded available raster images, with explicit unavailable notices; no app server or remote styles/fonts are required. The exact preview is sandboxed, and cancelled/changed selections cannot produce stale downloads. The Email anchor now says **Send as email** and shares primary-button styles, while its draft stays plain text. Saved JSON records are unchanged. These decisions supersede older JSON-option and Email-label examples below; remaining physical-platform/help work is still open.

## Approved email supersession — 2026-11-21

The promoted `plain-text-email-sharing` change (archived as `2026-11-21-plain-text-email-sharing`) replaces historical HTML/EML/email-file expectations: ordinary synchronous mailto, complete prepared plain text and safe subject, no Web Share dependency, no automatic download/send, no detectable-handler claim, and selectable full-text fallback. Optional real full-source images are separate, using native browser copy/save menus and safe open/save links with variable paste support and save-and-attach guidance. The sheet and selection remain open after Email. Canonical promotion does not complete remaining PWA physical-platform/help obligations or certify a physical mail handler, native image menu or paste support.

## Context

The MVP is a local-only oracle/deck reading web app that must be installable as a PWA on phone and desktop-class browsers. Data is stored on-device only, random draw is client-side, offline operation supports viewing plus save-to-file sharing, and message/email sharing requires online mode.

This design defines UI information architecture and wireframe-level behavior without committing to a specific frontend framework.

## Goals / Non-Goals

**Goals:**
- Define all MVP pages and the user journey between them.
- Specify required page sections and controls at wireframe level.
- Define offline and install UX boundaries clearly.
- Make share entry points and expected outcomes unambiguous.

**Non-Goals:**
- Pixel-perfect visual design, typography, or branding decisions.
- Backend/API contracts for multi-user or sync (out of scope for local-only MVP).
- Advanced journaling features (tags, analytics, card meaning engine).

## Decisions

### Decision: Use a 6-page MVP IA with staged Draw flow
Use these pages:
1. Home / New Reading
2. Draw Cards
3. Reading Detail (Saved)
4. History
5. Settings / Decks
6. Install & Offline Help (page or modal)

Rationale:
- Separates high-intent reading flow from management pages.
- Keeps each page focused and predictable on small screens.
- Provides explicit location for install/offline expectations.

Alternative considered:
- Merge interpretation and detail into one page. Rejected because post-save behavior and share actions become ambiguous.

### Decision: Define a linear primary journey with side loops
Primary path: Home -> Draw (reveal stage) -> Draw (interpret stage) -> Saved Detail.
Secondary loops: Saved Detail <-> History, and global access to Settings and Install Help.

Rationale:
- The primary flow matches user intent and reduces branching complexity.
- History/detail loop supports review/share without disturbing new reading creation.

### Decision: Model deck caching as implicit system behavior with explicit user visibility
Deck assets are cached on first use of each deck. Settings includes per-deck cache status and clear-cache action.

Rationale:
- Meets requirement to avoid large up-front downloads.
- Makes storage behavior visible for trust and troubleshooting.

Alternative considered:
- Pre-cache all decks at install. Rejected due larger initial download and slower first-run.

### Decision: Offline mode allows file sharing but blocks network share channels
When offline, users can browse history and detail pages for existing readings and use save-to-file sharing. Message/email sharing actions are disabled or deferred with explicit messaging.

Rationale:
- Aligns with stated product boundary.
- Prevents ambiguous behavior about creating unsynced artifacts.

### Decision: Increase card presentation size and enforce responsive layouts
Drawn cards are presented at roughly double prior baseline size. Layout adapts at phone/tablet/desktop breakpoints so card arrangement and control density remain readable and touch-friendly.

### Navigation Map (ASCII)
```text
                     ┌──────────────────────┐
                     │ Install & Offline    │
                     │ Help                 │
                     └──────────┬───────────┘
                                │
┌───────────────┐      ┌────────▼────────┐      ┌───────────────┐
│ Settings/Decks│◄────►│ Home/New Reading│─────►│ Draw Cards     │
└───────────────┘      └─────────────────┘      └──────┬────────┘
                                                        │ Continue -> interpret stage (same page)
                                                        │ Save
                                                        ▼
                                               ┌────────────────┐
                                               │ Reading Detail │
                                               │ (Saved)        │
                                               └──────┬─────────┘
                                                      │
                                            ┌─────────▼─────────┐
                                            │ History           │
                                            └───────────────────┘
```

### Wireframe Sketches (ASCII)
Home / New Reading
```text
+--------------------------------------------------+
| Card Reader                                      |
| [Question......................................] |
| Deck: [Deck A v]                                |
| Cards: [3 v]                                    |
|                                                  |
|                [ Start Draw ]                    |
|--------------------------------------------------|
| History | Settings | Install Help                |
+--------------------------------------------------+
```

Draw Cards
```text
+--------------------------------------------------+
| Q: "What should I focus on?"   Deck: CBD   3     |
|                                                  |
|   [ LARGE CARD ] [ LARGE CARD ]                  |
|   [ LARGE CARD ]                                 |
|                                                  |
| [Reveal All]                      [Continue]     |
|                                                  |
| Interpretation (appears after Continue)          |
| +----------------------------------------------+ |
| |                                              | |
| +----------------------------------------------+ |
|                       [Save Reading]            |
+--------------------------------------------------+
```

Reading Detail (Saved)
```text
+--------------------------------------------------+
| Saved • 2026-03-10 21:00                         |
| Question: ...                                    |
| Deck: ...   Cards: ...                           |
|--------------------------------------------------|
| Interpretation text...                           |
|--------------------------------------------------|
| [Share Reading] [Back to Home]                    |
+--------------------------------------------------+
```

History
```text
+--------------------------------------------------+
| History                                          |
| [Search....] [Deck filter v]                     |
|--------------------------------------------------|
| 2026-03-10 | CBD | "What should I focus on..."   |
| 2026-03-08 | RW  | "How should I..."             |
| ...                                              |
+--------------------------------------------------+
```

Settings / Decks
```text
+--------------------------------------------------+
| Defaults                                         |
| Deck: [CBD v]   Cards: [3 v]                     |
|--------------------------------------------------|
| Deck cache status                                |
| CBD: Cached      RW: Not cached                  |
| [Clear Deck Cache] [Share Archive]               |
|--------------------------------------------------|
| License / Attribution                             |
+--------------------------------------------------+
```

Install & Offline Help
```text
+--------------------------------------------------+
| Install on your device                           |
| - Android: Add to Home Screen                    |
| - iOS: Share > Add to Home Screen                |
|--------------------------------------------------|
| Offline behavior                                 |
| - You can view saved readings                    |
| - Save to File works offline                     |
| - Send as Message/Email requires online mode     |
+--------------------------------------------------+
```

### Front-End State Model (Route/State Machine)

#### Route Table

| Route | Page | Primary purpose |
|---|---|---|
| `/` | Home / New Reading | Collect question, deck, and card count |
| `/draw` | Draw Cards | Perform draw, reveal cards, and capture interpretation in staged UI |
| `/reading/:id` | Reading Detail (Saved) | View one reading and share |
| `/history` | History | Browse saved readings |
| `/settings` | Settings / Decks | Defaults, cache controls, share archive |
| `/help/install-offline` | Install & Offline Help | Install and offline usage guidance |

#### Machine Context

```text
appContext = {
  network: "online" | "offline",
  defaults: { deckId, cardCount },
  draft: {
    question,
    deckId,
    cardCount,
    drawnCards[],
    interpretationText
  },
  readingsIndex[],
  deckCacheStatus: { [deckId]: "not-cached" | "caching" | "cached" | "error" }
}
```

#### Top-Level Machine

```text
┌────────────────────────────────────────────────────────────────┐
│ APP                                                           │
│                                                                │
│  BOOTSTRAP                                                     │
│    ├─ load defaults/readings/cache status                      │
│    └─> READY                                                   │
│                                                                │
│ READY (parallel concerns)                                      │
│   A) NAVIGATION REGION                                         │
│      HOME <-> SETTINGS <-> HELP <-> HISTORY                    │
│        │                                                        │
│        └─ START_DRAW [valid draft] -> DRAW                     │
│                                       │ CONTINUE_TO_INTERPRET  │
│                                       │ (same route/stage)     │
│                                       │ SAVE                   │
│                                       v                        │
│                                   READING_DETAIL               │
│                                                   <-> HISTORY   │
│                                                                │
│   B) CONNECTIVITY REGION                                        │
│      ONLINE <-> OFFLINE                                         │
│      (gates network share actions)                              │
└────────────────────────────────────────────────────────────────┘
```

#### Screen States and Transitions

Home / New Reading:
- Entry action: hydrate draft with defaults if draft is empty.
- Event `UPDATE_QUESTION`, `SELECT_DECK`, `SELECT_CARD_COUNT`: mutate draft.
- Event `START_DRAW`:
  - Guard `question not empty`, `deck selected`, `cardCount in allowed range`.
  - Action: navigate to `/draw`.

Draw Cards:
- Entry actions:
  - if deck cache status is `not-cached`, dispatch `CACHE_DECK_BEGIN`.
  - dispatch `DRAW_CARDS` using client RNG.
- Event `REVEAL_CARD(index)` or `REVEAL_ALL`.
- Event `CONTINUE_TO_INTERPRET`:
  - Guard `drawnCards length == cardCount`.
  - Action: show interpretation text entry stage below cards on `/draw`.
- Event `UPDATE_INTERPRETATION(text)` updates draft text.
- Event `SAVE_READING`:
  - Guard `network == online` per current MVP rule.
  - Action: persist to local storage, append `readingsIndex`, clear transient reveal state, navigate `/reading/:id`.
- Event `SAVE_READING` when offline:
  - Action: block and show offline limitation message.
- Event `BACK_TO_HOME`: keep draft and navigate `/`.

Reading Detail:
- Event `SHARE_READING` opens share options: `SAVE_FILE`, `SEND_MESSAGE`, `SEND_EMAIL`.
- Event `SAVE_FILE`:
  - Guard `reading exists in local storage`.
  - Action: produce file download in JSON or human-readable text.
- Event `SEND_MESSAGE`:
  - Guard `network == online`.
  - Action: invoke platform share composer with single-reading payload.
- Event `SEND_EMAIL`:
  - Guard: reading exists locally (no online or file-sharing gate).
  - Action: activate a real mailto link with full prepared single-reading subject/plain body; retain the sheet and manual-copy/image fallback.
- Offline share attempt:
  - Action: block and show offline limitation message.
- Event `GO_HISTORY` -> `/history`.
- Event `GO_HOME` -> `/`.

History:
- Entry action: load index from local storage.
- Event `OPEN_READING(id)` -> `/reading/:id`.
- Event `GO_HOME` -> `/`.

Settings / Decks:
- Events `SET_DEFAULT_DECK`, `SET_DEFAULT_CARD_COUNT`: persist defaults.
- Event `CLEAR_DECK_CACHE(deckId|all)`: clear cached assets and update status.
- Event `SHARE_ARCHIVE` opens share options: `SAVE_ARCHIVE_FILE`, `SEND_ARCHIVE_MESSAGE`, `SEND_ARCHIVE_EMAIL`.
- Event `SAVE_ARCHIVE_FILE`:
  - Guard `network == online`.
  - Action: download full archive in JSON and/or human-readable text.
- Event `SEND_ARCHIVE_MESSAGE`:
  - Guard `network == online`.
  - Action: invoke platform share composer with archive payload.
- Event `SEND_ARCHIVE_EMAIL`:
  - Guard: at least one reading selected (no online or file-sharing gate).
  - Action: activate a real mailto link with the complete prepared selected-archive subject/plain body; retain selection, sheet and manual-copy/image fallback.

Install & Offline Help:
- Read-only informational state.
- Event `BACK` returns to previous route.

#### Event and Guard Summary

Core events:
- `START_DRAW`, `DRAW_CARDS`, `REVEAL_CARD`, `REVEAL_ALL`, `CONTINUE_TO_INTERPRET`
- `SAVE_READING`, `SHARE_READING`, `SAVE_FILE`, `SEND_MESSAGE`, `SEND_EMAIL`
- `SHARE_ARCHIVE`, `SAVE_ARCHIVE_FILE`, `SEND_ARCHIVE_MESSAGE`, `SEND_ARCHIVE_EMAIL`
- `SET_DEFAULT_DECK`, `SET_DEFAULT_CARD_COUNT`, `CLEAR_DECK_CACHE`
- `NETWORK_CHANGED(online|offline)`

Core guards:
- `canStartDraw`: required draft fields valid.
- `canContinueToInterpret`: draw complete.
- `canSave`: online and interpretation is present (or empty if allowed by product choice).
- `canShareFile`: reading or archive data exists locally.
- `canShareNetwork`: online.

#### Transition Constraints

- Direct route entry to `/draw` without a valid draft SHALL redirect to `/`.
- Direct route entry to `/reading/:id` with unknown id SHALL redirect to `/history` with feedback.
- Network changes SHALL NOT discard draft data; they only gate actions.
- Offline mode SHALL continue to allow `SAVE_FILE` and `SAVE_ARCHIVE_FILE` actions.
- Deck caching failures SHALL keep user on current route and show retry affordance.

### Share Sheet UX Copy and States

#### Entry points
- Reading Detail primary action label: `Share Reading`
- Settings/Decks archive action label: `Share Archive`

#### Share sheet title and subtitle
- Single reading sheet title: `Share Reading`
- Single reading subtitle: `Choose how to share this reading`
- Archive sheet title: `Share Archive`
- Archive subtitle: `Choose how to share your full reading archive`

#### Share options (single reading)
1. `Save to File`
   - Helper copy: `Download as JSON or Text`
   - Availability: online and offline
2. `Send as Message`
   - Helper copy: `Send using your device's share options`
   - Availability: online only
3. `Email text only`
   - Helper copy: `Open an editable, unsent text draft; copy/save images separately in the Email preview`
   - Availability: online and offline; handler/delivery depends on the receiving app

#### Share options (archive)
1. `Save Archive to File`
   - Helper copy: `Download full archive as JSON or Text`
   - Availability: online and offline
2. `Send Archive as Message`
   - Helper copy: `Send full archive using your device's share options`
   - Availability: online only
3. `Email text only`
   - Helper copy: `Open an editable, unsent text draft for selected readings; copy/save images separately`
   - Availability: online and offline; handler/delivery depends on the receiving app

#### Disabled-state copy (offline)
- Disabled option badge: `Online required`
- Disabled option helper text: `Connect to the internet to use this option`
- Optional inline banner (share sheet): `You're offline. Save to File is available; message and email sharing need an internet connection.`

#### Success toasts
- Single file saved: `Reading file saved`
- Archive file saved: `Archive file saved`
- Message handoff started: `Opening share options`
- Email: no success toast or handler-availability claim; retain full-text fallback and image access.

#### Error and fallback copy
- Generic share failure: `Couldn't complete sharing. Please try again.`
- Message unavailable: explain capability limitation and retain file export. Email handler availability cannot be detected; explain manual text-copy fallback without an unsupported-device claim.
- File save failure: `Couldn't save file. Please check available storage and try again.`
- Empty archive guard: `No readings available to share yet.`

#### Format selection copy (for Save to File actions)
- Prompt title: `Choose file format`
- Option labels: `JSON` and `Text`
- Single reading default: `Text`
- Archive default: `JSON`

### Share Payload Templates and File Naming

#### Placeholder conventions
- `{date}`: local date in `YYYY-MM-DD`
- `{timestamp}`: local timestamp in `YYYYMMDD-HHmm`
- `{deck}`: selected deck display name, slugged to lowercase hyphen form
- `{questionSlug}`: first meaningful words from question, slugged and truncated
- `{count}`: number of cards in reading

#### File naming rules
- Single reading JSON: `reading-{date}-{deck}-{questionSlug}.json`
- Single reading text: `reading-{date}-{deck}-{questionSlug}.txt`
- Archive JSON: `reading-archive-{timestamp}.json`
- Archive text: `reading-archive-{timestamp}.txt`

Normalization:
- Allowed filename chars: `a-z`, `0-9`, `-`, `_`, `.`
- Collapse repeated separators to single `-`
- Max filename length (excluding extension): 80 chars
- Empty `questionSlug` fallback: `untitled`

#### Single-reading payload template (text)

Subject/title:
- `Reading • {date} • {deck}`

Body:
```text
Question:
{question}

Deck:
{deck}

Cards ({count}):
{cardList}

Interpretation:
{interpretation}

Created:
{isoTimestamp}
```

`{cardList}` format:
- One card per line: `- {position}. {cardName}`

#### Archive payload template (text)

Subject/title:
- `Reading Archive • {date}`

Body header:
```text
Reading Archive
Total Readings: {total}
Exported: {isoTimestamp}
```

Per-reading block:
```text
---
Reading {index}
Date: {readingDate}
Deck: {deck}
Question: {question}
Cards: {cardCsv}
Interpretation:
{interpretation}
```

#### JSON payload contract (high-level)
- Single reading JSON root keys:
  - `version`
  - `reading`
- Archive JSON root keys:
  - `version`
  - `exportedAt`
  - `totalReadings`
  - `readings`

Versioning:
- Initial payload version string: `1.0`
- Future schema changes increment version and keep backward-compatible import handling where feasible.

#### Channel-specific payload mapping
- Save to File:
  - Uses full text or JSON payload as chosen.
- Send as Message:
  - Uses text template only (single or archive) to maximize share-target compatibility.
- Text Email:
  - Uses the same prepared subject and full plain-text body as its preview; UTF-8 query escaping and header-safe subject, no truncation.
  - Images remain separate; no HTML/EML, automatic send/download, clipboard API or promise of pasted-image support.

### Platform Behavior Matrix and Fallback Rules

#### Capability checks
Message uses native share and attachment capabilities without an online-only gate. Email uses an ordinary real mailto anchor synchronously, without checking navigator.share/canShare or fetching images. Handler availability cannot be detected. Full selectable text remains available for missing handlers and client URI limits; Email never auto-downloads EML. The optional native image panel is separate from the text draft.

#### Platform matrix

| Platform | Send as Message | Send as Email | Save to File | Primary fallback if unavailable |
|---|---|---|---|---|
| iOS Safari (PWA/browser) | Prefer native share sheet via `navigator.share` | Ordinary text-only `mailto:` link; selectable full-text fallback | Supported via file download/share-save flow | Show fallback prompt and route to Save to File |
| Android Chrome (PWA/browser) | Prefer native share sheet via `navigator.share` | Prefer `mailto:` deep link | Supported via file download | Show fallback prompt and route to Save to File |
| Desktop Chrome/Edge | Try `navigator.share` when available; otherwise unavailable | `mailto:` deep link | Supported via file download | Show fallback prompt and route to Save to File |
| Desktop Safari/Firefox | Message share typically unavailable | `mailto:` deep link | Supported via file download | Show fallback prompt and route to Save to File |

#### Fallback behavior
- If user selects `Send as Message` and platform cannot invoke a share target:
  - show: `Messaging share isn't available on this device. You can Save to File instead.`
  - keep share sheet open with `Save to File` highlighted.
- If user selects text Email:
  - let the real mailto link open an editable unsent draft; do not detect a handler or claim success.
  - keep the share sheet and selection open, with full selectable text and separate native image access.
  - explain that long links can exceed mail-client limits and manual text copy is the fallback; no silent truncation.
- If `navigator.share` invocation fails due to cancellation:
  - show non-error info toast: `Sharing canceled`.
- If `navigator.share` invocation fails due to capability/runtime error:
  - show: `Couldn't open sharing options. You can Save to File instead.`

#### Install-help alignment copy
- iOS install guidance line remains: `Share > Add to Home Screen`.
- Android install guidance line remains: `Add to Home Screen`.
- Desktop guidance line: `Use your browser install option (Install app / Add to dock).`

## Risks / Trade-offs

- [Offline rule confusion] -> Mitigation: Show persistent offline banner and label each share channel as "Available offline" or "Online required".
- [Deck images increase storage footprint] -> Mitigation: Cache per deck on first use and expose cache status/clear controls in Settings.
- [Share payload drift over time] -> Mitigation: Version JSON payload schema and keep text share format stable and human readable.
- [Route/state complexity in single-page flow] -> Mitigation: Treat each page as explicit state with typed transition guards.
