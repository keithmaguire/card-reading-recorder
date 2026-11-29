# Practice question introductions acceptance

New practice enquiries retain the visitor sketch, a blank line, and the full question introduced as **He asks:** or **She asks:**. The introduction uses the presentation pronoun already selected for the visitor, including one-sentence sketches that contain no explicit pronoun. The public generator still returns only `description` and `question`; question wording, optional clarification and random draws remain unchanged apart from the introduction. Existing saved readings are not rewritten.

Deterministic validation passed 621 Node tests and design, brand and catalog checks, plus 18 strict OpenSpec validations. Tests compare 2,000 seeded outputs and random-draw counts against the original generator, exercise both one-sentence presentations, all question patterns and clarification behavior.

Parent real-Chrome practice acceptance passed 31 checks, including actual prefill, editing, saving, detail display, archive HTML content, unchanged previously stored enquiries and offline generation/reload. The Pages production-artifact journey also passed with shell v36. Independent source review accepted the complete base-to-result changes against the original source snapshots.

These checks cover local production artifacts, not physical devices or the hosted deployment.
