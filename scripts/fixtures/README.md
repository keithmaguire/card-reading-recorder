# Design assurance fixtures

`original-portable.css` is the exact UTF-8 bytes between the first `<style>` and `</style>` in `web/app-share.js` decoded from the ORIGINAL assignment artifact `/tmp/design-assignment-files.json`. It is not extracted from the relocated current exporter. Length: 1717 bytes. SHA-256: `3dd255efe4810f21a849c54c24163b62fa6a451e2fdc61394cf31784d758c32a`.

Historical reproduction command (optional Python 3, only with the preserved assignment artifact). This records past evidence, not a runtime, test or CI requirement:

```python
import base64, hashlib, json
from pathlib import Path
original = base64.b64decode(json.loads(Path('/tmp/design-assignment-files.json').read_text())['web/app-share.js'])
expected = original.split(b'<style>', 1)[1].split(b'</style>', 1)[0]
actual = Path('scripts/fixtures/original-portable.css').read_bytes()
assert actual == expected
print(len(actual), hashlib.sha256(actual).hexdigest())
```

`inline-producers.json` pins reviewed complete producer bodies and the complete containing-file SHA-256. This deliberately fails closed on *any* containing-file edit, including unrelated edits, rather than attempting JavaScript scope inference with regex. Review the path, producer, and full-file context before refreshing these records. These are current runtime-exception fixtures, not historical preservation evidence. Only the portable CSS fixture is an original-source preservation baseline.
