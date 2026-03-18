package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestShouldServeAppShell(t *testing.T) {
	t.Parallel()

	tests := []struct {
		path string
		want bool
	}{
		{path: "/", want: true},
		{path: "/history", want: true},
		{path: "/reading/r-123", want: true},
		{path: "/styles.css", want: false},
		{path: "/app.js", want: false},
		{path: "/decks/demo/cardback.jpg", want: false},
		{path: "/icons/icon-192.svg", want: false},
		{path: "/api/decks", want: false},
	}

	for _, tt := range tests {
		tt := tt
		t.Run(tt.path, func(t *testing.T) {
			t.Parallel()
			if got := shouldServeAppShell(tt.path); got != tt.want {
				t.Fatalf("shouldServeAppShell(%q) = %v, want %v", tt.path, got, tt.want)
			}
		})
	}
}

func TestServerServesAppShellForSpaRoutes(t *testing.T) {
	webDir := t.TempDir()
	writeFile(t, filepath.Join(webDir, "index.html"), "<!doctype html><title>spa</title>")
	writeFile(t, filepath.Join(webDir, "styles.css"), "body{}")

	handler := newServerMux(webDir)

	for _, route := range []string{"/", "/history", "/reading/r-1", "/settings"} {
		req := httptest.NewRequest("GET", route, nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != 200 {
			t.Fatalf("GET %s status = %d, want 200", route, rec.Code)
		}
	}
}

func TestServerServesStaticAssetsWithoutFallback(t *testing.T) {
	webDir := t.TempDir()
	writeFile(t, filepath.Join(webDir, "index.html"), "<!doctype html><title>spa</title>")
	writeFile(t, filepath.Join(webDir, "styles.css"), "body { color: red; }")

	handler := newServerMux(webDir)

	req := httptest.NewRequest("GET", "/styles.css", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("GET /styles.css status = %d, want 200", rec.Code)
	}

	missingReq := httptest.NewRequest("GET", "/missing.css", nil)
	missingRec := httptest.NewRecorder()
	handler.ServeHTTP(missingRec, missingReq)

	if missingRec.Code != 404 {
		t.Fatalf("GET /missing.css status = %d, want 404", missingRec.Code)
	}
}

func TestDeckDiscoveryEndpoint(t *testing.T) {
	webDir := t.TempDir()
	decksDir := filepath.Join(webDir, "decks")
	writeFile(t, filepath.Join(webDir, "index.html"), "<!doctype html>")
	writeFile(t, filepath.Join(decksDir, "sample-deck", "sample-deck.json"), `{"cards":[{"filename":"ace.jpg","name":"Ace"}]}`)
	writeFile(t, filepath.Join(decksDir, "sample-deck", "cardback.jpg"), "img")
	writeFile(t, filepath.Join(decksDir, "ignored-deck", "ignored-deck.json"), `{"cards":[]}`)

	req := httptest.NewRequest("GET", "/api/decks", nil)
	rec := httptest.NewRecorder()
	newServerMux(webDir).ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("GET /api/decks status = %d, want 200", rec.Code)
	}

	var got []deckDefinition
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatalf("decode decks: %v", err)
	}

	if len(got) != 1 {
		t.Fatalf("discovered %d decks, want 1", len(got))
	}
	if got[0].ID != "sample-deck" {
		t.Fatalf("deck ID = %q, want %q", got[0].ID, "sample-deck")
	}
	if got[0].Label != "Sample Deck" {
		t.Fatalf("deck label = %q, want %q", got[0].Label, "Sample Deck")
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
