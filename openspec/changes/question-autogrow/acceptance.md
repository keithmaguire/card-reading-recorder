# Question autogrow and crash-recovery acceptance

Beads `card-reader-codex-9js` tracks the full-height New Reading/Practice question textarea. Native content sizing and the measured rows fallback preserve all text without internal vertical scrolling, including prefill, input/deletion, resize, Edit setup and Resume. Interpretation fields are unchanged. Physical Firefox was not executed; Chromium explicitly forced the fallback for browser acceptance.

After the laptop crash, all edits survived and a private recovery snapshot was created. Initial deterministic tests passed but a browser journey failed during Edit setup acquisition. A deterministic native-input harness regression reproduced the defect: transient layout movement caused immediate rejection inside the supposed stabilization loop. The harness now uses bounded reacquisition and requires two fresh stable visible hit-tested samples before native dispatch. Offscreen, covered, disabled and disconnected targets remain fail-closed. Per-request CDP timeouts use the acquisition deadline, pending state is cleaned up, late replies are ignored, and obscured targets are re-scrolled. Positive/negative regression tests and independent assurance review accepted these boundaries.

The journey also explicitly awaits destination controls after Edit setup and Practice navigation before reading them; this corrected a separately observed read-before-render test failure without changing product behavior. Failed logs were retained. No blanket retries, synthetic product clicks, visibility relaxation or production patch was used to suppress a test failure.

Final parent validation: 607 Node tests, complete native Chrome/browser quality suite, separate autogrow journey and all16 strict OpenSpec validations passed. Earlier three consecutive autogrow stress trials also passed; they are not a universal timing or physical-browser guarantee. Production autogrow source preservation and legacy restore removal received separate independent review.

Changes remain local/uncommitted, and physical-device testing remains paused.
