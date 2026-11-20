## Current residual scope

Per parent context, fresh focus `y5l.1` and crossfade `y5l.4` are complete and consolidated into archived `specified-card-readings`, with verbatim pre-transfer blocks retained there. This change remains active only for deck arrow navigation `.2`, failed-thumbnail fallback `.3` and excerpt-budget verification `.5`. Historical designs below do not reintroduce the transferred active replacements.

## Historical design context — reconciled 2026-11-15

The implemented portions of this design are now represented by canonical specs. The revised proposal and remaining MODIFIED deltas define current outstanding work, tracked by Beads `card-reader-codex-y5l`; this whole change is not yet complete. New Reading refers to `/new`, not the separate Home dashboard. Original interaction/layout descriptions below are historical context, and newer user-approved canonical requirements take precedence. The user subsequently confirmed retaining first-card-face deck previews with cardback fallback and responsive count-button wrapping; contrary cardback-only or always-single-row descriptions below are superseded.

## Context

The app has a cohesive Art Nouveau visual identity (warm beige palette, Fraunces + Manrope typography, botanical SVG textures) but its interaction model is utilitarian: a form on Home, a grid on Draw, a plain list on History. This design closes the gap between visual aspiration and interaction quality without touching data model, routing, or backend.

All changes are pure frontend (HTML structure, CSS, and JavaScript presentation logic). The existing state model and event handlers remain intact; this design wraps them in richer presentation.

## Goals / Non-Goals

**Goals:**
- Make the Home screen feel like beginning a ritual, not filling in a ticket.
- Make card reveal feel satisfying and physical.
- Make History feel like a personal journal worth revisiting.
- Preserve all existing functionality and accessibility expectations.

**Non-Goals:**
- New features (tags, search improvements, new share channels).
- Backend changes.
- Changes to routing, state management, or data persistence.
- New font or color system (existing CSS variables respected throughout).

## Decisions

### Decision: Home uses a progressive disclosure step-flow, not a wizard with next/back buttons

The three inputs (question, deck, card count) appear sequentially in the same vertical flow — each step slides/fades in after the previous one is populated, rather than navigating to a new screen or requiring an explicit "Next" button.

Rationale:
- Keeps the URL stable at `/` (no route changes).
- Avoids back-button confusion for a simple 3-field form.
- The question textarea is the single focused element on load, reducing cognitive load.

Alternative considered:
- Full multi-step wizard with `/home/step-1`, `/home/step-2`. Rejected — over-engineered for three fields.

Implementation notes:
- Steps 2 and 3 start `opacity: 0; max-height: 0; overflow: hidden` and animate in when the prior step has a valid value.
- Deck selector replaces `<select>` with a horizontal scroll row of visual deck tiles (cardback thumbnail + deck name).
- Card count replaces `<select>` with a row of 7 styled tap-target buttons (1–7).
- The "Draw cards" button appears only after all three steps are populated.

### Decision: Card flip uses CSS 3D transforms; entrance uses JS-driven staggered class application

Card flip animation uses the standard `transform-style: preserve-3d` front/back technique, toggled by adding a `.revealed` class to each `.card-slot`.

Staggered entrance: on Draw page load, each `.card-slot` starts with `.card-entering` (translated down + opacity 0) and a JS loop adds `.card-entered` with a per-card delay (index × 80ms) plus a small random rotation variance (±3deg, seeded per draw so it's stable on re-render).

Rationale:
- Pure CSS transitions avoid JS animation frames and are GPU-accelerated.
- Stagger delay is short enough to feel dynamic, long enough to be perceptible.

Alternative considered:
- Web Animations API. Rejected — CSS transitions are simpler and already in use.

Zoom enhancement:
- Card name rendered as a `<p class="zoom-card-name">` element below the image inside `.card-zoom-stage`.
- Soft vignette: a `radial-gradient` overlay on the backdrop.
- No new dependencies.

### Decision: History journal cards replace list rows; compact/expanded toggle deferred

Each reading in History is rendered as a `.reading-journal-card` panel instead of a `.reading-list-item` row. The panel contains:
1. A `.journal-thumbs` row: up to 4 card image thumbnails (or cardback placeholders) overlapping slightly.
2. A `.journal-question` heading (Fraunces, medium size).
3. A `.journal-excerpt` paragraph: first 120 chars of interpretation, faded at the bottom with a CSS mask.
4. A `.journal-meta` footer: deck badge pill + formatted date.

Delete button moves to a hover/focus-visible reveal within the card (top-right corner, `.journal-delete`).

The compact/expanded toggle mentioned in the review is deferred — the journal card layout is the single mode for now.

Rationale:
- Richer cards are the visual goal; toggle adds complexity for uncertain benefit.
- Four thumbnails is enough to recognise a reading at a glance without overwhelming the card.
- Overlapping thumbnails (fan) reinforce the card-reading metaphor.

### Decision: Deck tile selector uses existing cardback images; no new API

The deck tile in the Home step-flow uses `<img src="decks/{deckId}/cardback.jpg">` — the same asset already loaded for the Draw page. No new backend endpoint required.

### CSS Architecture

All new styles append to `styles.css` within labelled comment blocks. No CSS framework added. Existing CSS variable tokens (`--bg`, `--surface`, `--action`, `--text`, `--border`, `--shadow`, `--radius-*`) are used throughout new rules.

New CSS custom properties:
- `--flip-duration: 420ms` — card flip transition duration.
- `--enter-duration: 350ms` — card entrance animation duration.
- `--journal-thumb-size: 52px` — history thumbnail size.

### Accessibility

- Flip animation respects `prefers-reduced-motion`: falls back to instant opacity crossfade.
- Stagger entrance respects `prefers-reduced-motion`: all cards appear instantly.
- Deck tile selector keyboard navigable (arrow keys cycle tiles, Enter selects).
- Card count buttons are `<button>` elements with `aria-pressed` reflecting selection state.
- Journal cards: delete button has visible focus ring; thumbnail images have `alt` from card name.

## Risks / Trade-offs

- [History thumbnail images add network/cache cost] → Mitigation: thumbnails use same deck cache already populated during draw; `loading="lazy"` on all thumb `<img>` tags.
- [Step-flow feel confusing on first load if question textarea is not obviously the entry point] → Mitigation: large, high-contrast placeholder text and auto-focus on load.
- [Card rotation variance makes grid uneven] → Mitigation: variance is small (±3deg) and only applied during the brief entrance; cards settle to 0deg rotation in resting state.
