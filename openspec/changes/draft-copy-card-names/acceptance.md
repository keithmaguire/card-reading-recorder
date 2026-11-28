# Card-list refresh acceptance

The unfinished Draw panel now provides **Copy card names to interpretation**. It replaces only a verified generated prefix with current ordered face-up names and face-down placeholders, preserving interpretation notes. Repeated activation is idempotent. Initial prefill and automatic refresh of unedited interpretations remain unchanged; saved-reading editors are unaffected.

If the generated list itself has been manually changed or removed, Copy preserves all unknown text and prepends a fresh managed list with explanatory feedback rather than guessing which text it may delete. Draft-only provenance, mixed source newline reconciliation, native selection/caret handling, autosave and explicit Resume preserve authored text. A shared finite total interpretation limit is independent of provenance; oversized Copy refuses without publishing mutations or truncating text.

A related preexisting repository-deployment recovery defect was corrected: local deck image paths are validated before canonical comparison, including space/Unicode filenames and deployment-equivalent paths, without rewriting persisted card paths. Unsafe URLs/traversal and mismatched card identity remain rejected.

Independent source review accepted the integrated changes, including the corrected filename boundary. Parent validation passed 620 Node tests, design/brand/catalog checks, all real Chrome journeys, and 17 strict OpenSpec validations. Native acceptance covers individual/viewer/Reveal All updates after writing, repeated presses, conservative fallback, 100k-text recovery, mixed CR/Unicode, offline save, random/chosen readings and fresh-document Pages recovery. Physical-device and hosted production acceptance were not performed.

The first combined run timed out acquiring the saved-editor button in an unchanged journey. That journey then passed in isolation. The final full run passed with failure-only acquisition diagnostics installed privately; no diagnostics fired and no assertions were relaxed. The intermittent failure remains a separate investigation, not an established product or harness diagnosis.

These checks cover local production artifacts; they do not certify the hosted deployment or physical-device behavior.
