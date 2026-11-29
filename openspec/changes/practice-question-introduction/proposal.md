# Practice question introduction

## Why

Generated practice enquiries need a clear transition from the fictional querent's description to their question, especially when reopened in saved readings or archives.

## What Changes

- Prefix each newly generated full question with literal `He asks: ` or `She asks: ` matching the presentation already selected for the querent, including one-sentence sketches.
- Keep the existing separate question paragraph, public description/question keys, original first-person question and clarification wording, random draws and ordinary persistence/sharing paths unchanged.
- Do not rewrite existing saved readings or archived enquiries.
- Advance the app-shell cache version so installed clients receive the updated generator.

## Impact

- Affected specification: `practice-query` (currently defined by the active `practice-query` change; not yet promoted to the canonical baseline).
- Affected implementation: private character-generation result, public question formatting and service-worker shell version; no app routing, schema or new modules.
- Evidence: deterministic comparison against the original reference including draw counts, both presentations and short sketches; extend the private-fixture browser journey for prefill, saving and archive text. Browser execution and independent review belong to the integrating parent.
