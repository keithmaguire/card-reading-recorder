package main

import (
	"mime"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestShouldServeAppShell(t *testing.T) {
	t.Parallel()

	tests := []struct {
		path string
		want bool
	}{
		{path: "/", want: true},
		{path: "/practice", want: true},
		{path: "/reading/r-123", want: true},
		{path: "/styles.css", want: false},
		{path: "/app.js", want: false},
		{path: "/decks/catalog.json", want: false},
		{path: "/decks/demo/missing", want: false},
		{path: "/icons/missing", want: false},
		{path: "/api", want: false},
		{path: "/api/decks", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.path, func(t *testing.T) {
			if got := shouldServeAppShell(tt.path); got != tt.want {
				t.Fatalf("shouldServeAppShell(%q) = %v, want %v", tt.path, got, tt.want)
			}
		})
	}
}

func TestServerServesStaticCatalogAndSpaRoutes(t *testing.T) {
	webDir := t.TempDir()
	shell := "<!doctype html><title>private test shell</title>"
	catalog := `[{"id":"custom","label":"Published label","manifestPath":"/decks/custom/custom.json","basePath":"/decks/custom","cardback":"/decks/custom/cardback.jpg"}]`
	manifest := `{"cards":[{"filename":"ace.jpg","name":"Ace"}]}`
	writeFile(t, filepath.Join(webDir, "index.html"), shell)
	writeFile(t, filepath.Join(webDir, "styles.css"), "body{}")
	writeFile(t, filepath.Join(webDir, "decks/catalog.json"), catalog)
	writeFile(t, filepath.Join(webDir, "decks/custom/custom.json"), manifest)
	writeFile(t, filepath.Join(webDir, "decks/custom/cardback.jpg"), "private image fixture")
	// Unpublished directories must not change the catalog or expose a discovery API.
	writeFile(t, filepath.Join(webDir, "decks/unpublished/unpublished.json"), manifest)
	writeFile(t, filepath.Join(webDir, "decks/unpublished/cardback.jpg"), "img")
	// Even a physical file in the reserved namespace is not an API.
	writeFile(t, filepath.Join(webDir, "api/decks"), "obsolete discovery")
	handler := newServerMux(webDir)

	tests := []struct {
		route string
		body  string
		mime  string
	}{
		{"/", shell, "text/html"},
		{"/new", shell, "text/html"},
		{"/practice", shell, "text/html"},
		{"/history", shell, "text/html"},
		{"/reading/r-1?from=history", shell, "text/html"},
		{"/settings", shell, "text/html"},
		{"/styles.css", "body{}", "text/css"},
		{"/decks/catalog.json?refresh=1", catalog, "application/json"},
		{"/decks/custom/custom.json", manifest, "application/json"},
		{"/decks/custom/cardback.jpg", "private image fixture", "image/jpeg"},
	}
	for _, tt := range tests {
		for _, method := range []string{"GET", "HEAD"} {
			t.Run(method+" "+tt.route, func(t *testing.T) {
				rec := httptest.NewRecorder()
				handler.ServeHTTP(rec, httptest.NewRequest(method, tt.route, nil))
				if rec.Code != 200 {
					t.Fatalf("status = %d, want 200", rec.Code)
				}
				mediaType, _, err := mime.ParseMediaType(rec.Header().Get("Content-Type"))
				if err != nil || mediaType != tt.mime {
					t.Fatalf("Content-Type = %q, want %s", rec.Header().Get("Content-Type"), tt.mime)
				}
				wantBody := tt.body
				if method == "HEAD" {
					wantBody = ""
				}
				if rec.Body.String() != wantBody {
					t.Fatalf("body = %q, want %q", rec.Body.String(), wantBody)
				}
			})
		}
	}

	for _, route := range []string{"/api", "/api/", "/api/decks", "/api/decks?refresh=1", "/api/unknown", "/missing.css", "/missing.js", "/decks/missing.json", "/decks/custom/missing.jpg", "/decks/custom/missing", "/icons/missing"} {
		for _, method := range []string{"GET", "HEAD"} {
			t.Run(method+" "+route, func(t *testing.T) {
				rec := httptest.NewRecorder()
				handler.ServeHTTP(rec, httptest.NewRequest(method, route, nil))
				if rec.Code != 404 || strings.Contains(rec.Body.String(), shell) {
					t.Fatalf("status = %d, body = %q; want real 404", rec.Code, rec.Body.String())
				}
			})
		}
	}
}

func TestServerDoesNotInventMissingCatalog(t *testing.T) {
	webDir := t.TempDir()
	writeFile(t, filepath.Join(webDir, "index.html"), "<!doctype html>shell")
	handler := newServerMux(webDir)
	for _, route := range []string{"/decks/catalog.json", "/api/decks"} {
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest("GET", route, nil))
		if rec.Code != 404 {
			t.Fatalf("GET %s status = %d, want 404", route, rec.Code)
		}
	}
}

func writeFile(t *testing.T, path string, content string) {
	t.Helper()

	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("mkdir %s: %v", filepath.Dir(path), err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}
