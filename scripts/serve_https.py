#!/usr/bin/env python3

import argparse
import json
import pathlib
import ssl
import subprocess
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


def discover_decks(deck_root: pathlib.Path) -> list[dict]:
    decks = []
    if not deck_root.exists():
        return decks

    for entry in sorted(deck_root.iterdir()):
        if not entry.is_dir():
            continue

        deck_id = entry.name
        manifest_name = f"{deck_id}.json"
        manifest_path = entry / manifest_name
        cardback_path = entry / "cardback.jpg"
        if not manifest_path.exists() or not cardback_path.exists():
            continue

        decks.append({
            "id": deck_id,
            "label": humanize_deck_label(deck_id),
            "manifestPath": f"/decks/{deck_id}/{manifest_name}",
            "basePath": f"/decks/{deck_id}",
            "cardback": f"/decks/{deck_id}/cardback.jpg",
        })

    return decks


def humanize_deck_label(deck_id: str) -> str:
    if not deck_id:
        return "Untitled Deck"
    return " ".join(part[:1].upper() + part[1:] for part in deck_id.split("-") if part)


def should_serve_app_shell(request_path: str) -> bool:
    clean_path = "/" + request_path.lstrip("/")
    if clean_path == "/":
        return True
    if clean_path.startswith("/api/"):
        return False
    if clean_path.startswith("/decks/") or clean_path.startswith("/icons/"):
        return False
    return pathlib.PurePosixPath(clean_path).suffix == ""


def ensure_dev_certificate(cert_path: pathlib.Path, key_path: pathlib.Path) -> None:
    cert_path.parent.mkdir(parents=True, exist_ok=True)
    if cert_path.exists() and key_path.exists():
        return

    subject_alt_name = "DNS:localhost,IP:127.0.0.1,IP:0.0.0.0"
    command = [
        "openssl",
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-sha256",
        "-days",
        "365",
        "-nodes",
        "-keyout",
        str(key_path),
        "-out",
        str(cert_path),
        "-subj",
        "/CN=localhost",
        "-addext",
        f"subjectAltName={subject_alt_name}",
    ]
    try:
        subprocess.run(command, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except FileNotFoundError as exc:
        raise SystemExit(
            "OpenSSL is required to generate a local HTTPS certificate automatically. "
            "Install openssl or pass --cert and --key."
        ) from exc
    except subprocess.CalledProcessError as exc:
        raise SystemExit("Failed to generate local HTTPS certificate with openssl.") from exc


class AppHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, directory: str, deck_root: pathlib.Path, **kwargs):
        self.deck_root = deck_root
        super().__init__(*args, directory=directory, **kwargs)

    def do_GET(self):
        if self.path == "/api/decks":
            decks = discover_decks(self.deck_root)
            body = json.dumps(decks).encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if should_serve_app_shell(self.path):
            self.path = "/index.html"

        return super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Serve the app locally over HTTPS for PWA/install testing.")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", default=8334, type=int)
    parser.add_argument("--web-dir", default="web")
    parser.add_argument("--cert", default=".local-https/localhost-cert.pem")
    parser.add_argument("--key", default=".local-https/localhost-key.pem")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    repo_root = pathlib.Path(__file__).resolve().parent.parent
    web_dir = (repo_root / args.web_dir).resolve()
    deck_root = web_dir / "decks"
    cert_path = (repo_root / args.cert).resolve()
    key_path = (repo_root / args.key).resolve()

    ensure_dev_certificate(cert_path, key_path)

    handler = lambda *handler_args, **handler_kwargs: AppHandler(  # noqa: E731
        *handler_args,
        directory=str(web_dir),
        deck_root=deck_root,
        **handler_kwargs,
    )
    server = ThreadingHTTPServer((args.host, args.port), handler)

    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certfile=str(cert_path), keyfile=str(key_path))
    server.socket = context.wrap_socket(server.socket, server_side=True)

    print(f"HTTPS server listening on https://localhost:{args.port}")
    print(f"Serving files from {web_dir}")
    print(f"Certificate: {cert_path}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
