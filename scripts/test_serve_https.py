"""Exercise the HTTPS host's real static handler over private loopback HTTP.

TLS/certificate generation is unchanged and intentionally not exercised here.
Run: python3 -B -m unittest discover -s scripts -p 'test_serve_https.py'
"""

import functools
import http.client
import pathlib
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer

from serve_https import AppHandler


class QuietAppHandler(AppHandler):
    def log_message(self, *args):
        pass


class StaticHostTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="card-reader-static-test-")
        self.addCleanup(self.temp.cleanup)
        self.root = pathlib.Path(self.temp.name)
        self.shell = b"<!doctype html><title>private test shell</title>"
        self.catalog = b'[{"id":"custom","label":"Published label","manifestPath":"/decks/custom/custom.json","basePath":"/decks/custom","cardback":"/decks/custom/cardback.jpg"}]'
        self.manifest = b'{"cards":[{"filename":"ace.jpg","name":"Ace"}]}'
        for name, body in {
            "index.html": self.shell,
            "styles.css": b"body{}",
            "decks/catalog.json": self.catalog,
            "decks/custom/custom.json": self.manifest,
            "decks/custom/cardback.jpg": b"private image fixture",
            "decks/unpublished/unpublished.json": self.manifest,
            "decks/unpublished/cardback.jpg": b"img",
            "api/decks": b"obsolete discovery",
        }.items():
            target = self.root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(body)
        handler = functools.partial(QuietAppHandler, directory=str(self.root))
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.addCleanup(self.server.server_close)
        thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 2)
        self.addCleanup(self.server.shutdown)

    def request(self, route, method="GET"):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=3)
        try:
            connection.request(method, route)
            response = connection.getresponse()
            return response.status, response.headers, response.read()
        finally:
            connection.close()

    def test_shell_routes_and_static_mime_and_bytes(self):
        cases = [
            ("/", self.shell, "text/html"),
            ("/new", self.shell, "text/html"),
            ("/practice", self.shell, "text/html"),
            ("/history", self.shell, "text/html"),
            ("/reading/r-1?from=history", self.shell, "text/html"),
            ("/settings", self.shell, "text/html"),
            ("/styles.css", b"body{}", "text/css"),
            ("/decks/catalog.json?refresh=1", self.catalog, "application/json"),
            ("/decks/custom/custom.json", self.manifest, "application/json"),
            ("/decks/custom/cardback.jpg", b"private image fixture", "image/jpeg"),
        ]
        for route, expected, mime in cases:
            for method in ("GET", "HEAD"):
                with self.subTest(route=route, method=method):
                    status, headers, body = self.request(route, method)
                    self.assertEqual(status, 200)
                    self.assertEqual(headers["Content-Type"].split(";")[0], mime)
                    self.assertEqual(headers["Cache-Control"], "no-store")
                    self.assertEqual(body, expected if method == "GET" else b"")

    def test_api_and_missing_assets_are_real_404s(self):
        for route in (
            "/api", "/api/", "/api/decks", "/api/decks?refresh=1", "/api/unknown",
            "/missing.css", "/missing.js", "/decks/missing.json",
            "/decks/custom/missing.jpg", "/decks/custom/missing", "/icons/missing",
        ):
            for method in ("GET", "HEAD"):
                with self.subTest(route=route, method=method):
                    status, _, body = self.request(route, method)
                    self.assertEqual(status, 404)
                    self.assertNotIn(self.shell, body)

    def test_missing_catalog_is_not_generated_from_deck_directories(self):
        (self.root / "decks/catalog.json").unlink()
        status, _, body = self.request("/decks/catalog.json")
        self.assertEqual(status, 404)
        self.assertNotIn(self.shell, body)

    def test_empty_catalog_remains_authoritative(self):
        (self.root / "decks/catalog.json").write_bytes(b"[]\n")
        status, headers, body = self.request("/decks/catalog.json")
        self.assertEqual(status, 200)
        self.assertEqual(headers["Content-Type"], "application/json")
        self.assertEqual(body, b"[]\n")


if __name__ == "__main__":
    unittest.main()
