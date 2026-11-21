# Card Reader PWA

A local-first card reading web app built with Go + vanilla JS.

Features:
- Question + deck + card count reading flow
- Card reveal and interpretation capture
- Local storage for saved readings
- Share actions (file, message, email)
- PWA support (manifest + service worker)

## Requirements

- Go `1.23+`
- A modern browser (Chrome, Safari, Edge, Firefox)

## Run Locally

From the project root:

```bash
go run ./cmd/server
```

Open:

```text
http://localhost:8080
```

Use a custom port:

```bash
ADDR=:8090 go run ./cmd/server
```

## Run Locally Over HTTPS

For install testing and share-sheet behavior, use the local HTTPS server:

```bash
python3 ./scripts/serve_https.py
```

Open:

```text
https://localhost:8334
```

Notes:
- The script preserves the app shell routing and `/api/decks` endpoint.
- On first run it generates a self-signed certificate in `.local-https/`.
- Your browser will warn that the certificate is not trusted unless you trust it locally or replace it with your own certificate.
- To use your own certificate:

```bash
python3 ./scripts/serve_https.py --cert /path/to/cert.pem --key /path/to/key.pem
```

## Build a Binary

```bash
go build -o card-reader ./cmd/server
```

Run it:

```bash
ADDR=:8080 ./card-reader
```

## Deploy on a Server

For production, run the Go server behind a reverse proxy and HTTPS.

### 1. Copy project to server

Place the repository at (example):

```text
/opt/card-reader
```

### 2. Build release binary

```bash
cd /opt/card-reader
go build -o /opt/card-reader/bin/card-reader ./cmd/server
```

### 3. Create a systemd service

Create `/etc/systemd/system/card-reader.service`:

```ini
[Unit]
Description=Card Reader PWA
After=network.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/opt/card-reader
Environment=ADDR=127.0.0.1:8080
ExecStart=/opt/card-reader/bin/card-reader
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

Enable and start:

```bash
sudo systemctl daemon-reload
sudo systemctl enable card-reader
sudo systemctl start card-reader
sudo systemctl status card-reader
```

### 4. Reverse proxy with Nginx

Create `/etc/nginx/sites-available/card-reader`:

```nginx
server {
    listen 80;
    server_name your-domain.example;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable it:

```bash
sudo ln -sf /etc/nginx/sites-available/card-reader /etc/nginx/sites-enabled/card-reader
sudo nginx -t
sudo systemctl reload nginx
```

### 5. Enable HTTPS (recommended/required for full PWA behavior)

Use Certbot (example):

```bash
sudo certbot --nginx -d your-domain.example
```

PWA install/share APIs work best under HTTPS.

## Offline Decks

After the service worker finishes installing, cached decks can be used without a
connection, including custom decks. Starting a reading prepares the selected
deck's discovery metadata, manifest, cardback, and card images for offline use.
Settings only reports a deck as cached when those resources are present.

Clear Deck Cache removes downloaded deck resources, not saved readings. Start a
reading while online to cache a deck again. Reload online to pick up manifest
changes; cached images are revalidated in the background. Incomplete updates
retain the previous usable offline manifest.

## Share Previews

The share sheet offers Message, Email, Text, and HTML previews. Each preview uses
the same prepared content as its share or download action. **Send as email** is
an ordinary mailto link with the complete subject/plain-text body for an editable,
unsent draft—not an EML download or automatic send. It does not require Web Share.
Handler availability cannot be detected; if no app opens or a long draft is
incomplete, select/copy the full Email preview text manually. The sheet stays open.

The Email preview's **Card images—copy or save separately** panel offers real
full-source images. Use browser right-click/long-press copy/save or individual
open/save links. Native copy/paste support varies by browser and mail app; save
and attach manually when paste is unavailable. Images are **not** automatically
included in Email. No clipboard API, image conversion or permission prompt is used.
Message previews still show supported image attachments or text-only fallback.
**Save as HTML** replaces Save as JSON for individual readings and selected
archives. Its sandboxed preview matches the standalone downloaded file, including
each actual question above one horizontal card row, then the full verbatim reading.
Warm paper/ink styling, bounded uncropped faces and wrapping captions stay readable;
narrow screens scroll the card row without widening the page. Date/deck/card-count
metadata and archive export timestamp remain discreetly visible. Unavailable images
retain their card slots and notices. Saved History and its JSON storage schema are unchanged.
The USER-approved [`polished-html-layout`](openspec/changes/archive/2026-11-21-polished-html-layout/proposal.md)
change replaces only the old flat HTML Text-dump template. Portable styles currently
live in `web/app-share.js`; their future `card-reader-codex-t2o.9` centralization is
still planned, not implemented.

This follows the canonical sharing requirements promoted by the USER-approved
[`plain-text-email-sharing`](openspec/changes/archive/2026-11-21-plain-text-email-sharing/proposal.md)
change. Historical HTML-email/EML requirements are superseded; design centralization
remains planned. Physical mail-handler and image-paste verification remains open.
The subsequent [`html-file-sharing`](openspec/changes/archive/2026-11-21-html-file-sharing/proposal.md)
change promotes the standalone HTML-file option and matching **Send as email** control;
HTML files are separate from the plain-text email draft.

Optional private real-app Email journey (same Chrome/Go fixture prerequisites as
below; run only after model subprocesses exit):

```bash
node scripts/plain-text-email-journey.mjs
node scripts/html-file-journey.mjs
```

The HTML journey downloads only to an owned temporary directory, compares the
file with the preview and opens it with the fixture server stopped. It also checks
button presentation, verbatim mixed-newline structured fields and seven-card geometry
at 320/390/1024px. Viewport-only screenshots are retained in its printed private
artifact directory for visual inspection; it does not certify physical mail clients.

It checks actual Email preview/mailto equality, selected-archive state, native
details/full-source decoded images and 320/390px layout. It intercepts the protocol
boundary: **not** native mail-client, physical Firefox, send or native image-menu
certification; no clipboard writes or user-directory downloads. Offline Email
preparation remains covered by capability-neutral code/Node checks; this optional
journey does not certify a server-offline reload.

## Tests

```bash
npm test
go test ./...
```

Optional online real-Chrome chosen-reading journey (Node.js 22+, Go, and
`/usr/bin/google-chrome` required):

```bash
npm run journey:chosen
```

This checks selection/search/reordering, the first chosen render state, image
decoding, saving and History/Detail order, setup resets, and random reveal/zoom.
It builds a temporary server and copies runtime assets into a private `/tmp`
fixture with two generated eight-card decks. Chrome runs headless with a private
profile and sandbox disabled, against localhost only; existing decks, browser
profiles and saved readings are not used. Owned processes and temporary files
are cleaned up on success or failure. Ordinary `npm test` needs no browser.

Optional native motion journey (same Node.js 22+, Go, Chrome prerequisites and
private localhost fixture; outside ordinary Node test discovery):

```bash
npm run journey:motion
```

This sets both motion preferences through CDP before real setup/native input.
Read-only MutationObserver/rAF sampling starts before entry and reveal. Native
transition events and live animation property/duration/keyframes prove reduced
Random's opposing 180ms opacity transitions and normal Random's 420ms 3D transform
for individual reveal and Reveal All, followed by settled-face checks. No fixed
sleep or mandatory intermediate frame is used. It also checks chosen insertion
and first-frame static fronts under both preferences, skipped reduced entrance,
face-down preference boundaries, static browse/saved fronts and decoded exact
zoom images. Observations finish before zoom; subsequent checks reacquire nodes.
The shared fixture owns and cleans up its temporary server, Chrome profile and
two generated eight-card decks; no existing browser/user data is used.

Optional focused native-input chosen-reading journey (same Node.js 22+, Go,
`/usr/bin/google-chrome` prerequisites and private fixture/owned cleanup):

```bash
npm run journey:chosen:input
```

This follows native CDP Tab/Shift+Tab, Enter/Space and text input from Home's
New Reading tile through real initial question autofocus, progressive setup,
search, selection, Earlier/Later, removal/re-addition and exact chosen Draw order.
It checks mode activation without navigation, disabled boundaries, connected
usable focus and visible keyboard outlines. At 320px and 390px it uses actual
CDP touch start/end taps for gallery and ordering controls (no drag), and checks
page overflow, fitted text/controls, count wrapping and fitted Draw cards. Reduced
motion is emulated before the **first** chosen insertion; read-only insertion and
first-queued-frame observations check static face-up fronts, no entrance/flip and
immediate interpretation/save. A short random start checks immediate interpretation
before reveal. Home New/Browse tiles and header Home/History/Settings use actual
route waits; render/zoom checks await queued frames, not fixed sleeps.

These are desktop headless Chrome viewport, touch-input and reduced-preference
emulations, not physical Android/iOS, mobile-browser or assistive-technology
certification. This optional focused journey does not replace the existing
online, offline or full motion journeys. Fake-CDP input/lifecycle unit tests in
ordinary `npm test` launch neither Chrome nor Go.

Separate cached-offline chosen-reading journey (same prerequisites and private
fixture; does not replace the online journey):

```bash
npm run journey:chosen:offline
```

This waits for real service-worker control and cached shell, discovery, manifests,
cardbacks and all fronts in both eight-card decks. It confirms owned-server exit
and independently verifies TCP connection refusal before switching CDP offline.
After clearing the HTTP cache (without bypassing the service worker), normal reloads
check actual app-module responses and parsing. Offline DOM interactions
then cover search, selection, removal/re-addition, reordering, first-inserted and
first-frame face-up cards, immediate interpretation/save, decoded exact fronts,
and save/History/Detail plus a persistent-detail reload. No state injection,
manual cache population or response substitution is used. Preparation failures
are failures, not a reason to weaken the offline checks; owned-resource cleanup
still runs after the early server stop.

## Specifications

See [the OpenSpec lifecycle guide](openspec/README.md) for canonical implemented requirements, active changes and their Beads tracking. Proposed or partially implemented features are not automatically part of the canonical baseline.

## Notes

- App data is stored in browser local storage on each device.
- There is no backend database.
- Deck assets are served from `web/decks/`.
