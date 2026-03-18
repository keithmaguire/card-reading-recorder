package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
)

type deckDefinition struct {
	ID           string `json:"id"`
	Label        string `json:"label"`
	ManifestPath string `json:"manifestPath"`
	BasePath     string `json:"basePath"`
	Cardback     string `json:"cardback"`
}

func discoverDecks(deckRoot string) ([]deckDefinition, error) {
	entries, err := os.ReadDir(deckRoot)
	if err != nil {
		return nil, err
	}

	decks := make([]deckDefinition, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}

		deckID := entry.Name()
		manifestName := deckID + ".json"
		manifestPath := filepath.Join(deckRoot, deckID, manifestName)
		cardbackPath := filepath.Join(deckRoot, deckID, "cardback.jpg")

		if _, err := os.Stat(manifestPath); err != nil {
			continue
		}
		if _, err := os.Stat(cardbackPath); err != nil {
			continue
		}

		decks = append(decks, deckDefinition{
			ID:           deckID,
			Label:        humanizeDeckLabel(deckID),
			ManifestPath: "/decks/" + deckID + "/" + manifestName,
			BasePath:     "/decks/" + deckID,
			Cardback:     "/decks/" + deckID + "/cardback.jpg",
		})
	}

	sort.Slice(decks, func(i, j int) bool {
		return decks[i].ID < decks[j].ID
	})
	return decks, nil
}

func humanizeDeckLabel(deckID string) string {
	if deckID == "" {
		return "Untitled Deck"
	}
	parts := strings.Split(deckID, "-")
	for i, p := range parts {
		if p == "" {
			continue
		}
		parts[i] = strings.ToUpper(p[:1]) + p[1:]
	}
	return strings.Join(parts, " ")
}

func newServerMux(webDir string) http.Handler {
	deckRoot := filepath.Join(webDir, "decks")
	fileServer := http.FileServer(http.Dir(webDir))

	mux := http.NewServeMux()
	mux.HandleFunc("/api/decks", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		decks, err := discoverDecks(deckRoot)
		if err != nil {
			http.Error(w, "failed to list decks", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(decks)
	})

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if shouldServeAppShell(r.URL.Path) {
			http.ServeFile(w, r, filepath.Join(webDir, "index.html"))
			return
		}
		fileServer.ServeHTTP(w, r)
	})

	return mux
}

func shouldServeAppShell(requestPath string) bool {
	cleanPath := path.Clean("/" + requestPath)
	if cleanPath == "/" {
		return true
	}
	if strings.HasPrefix(cleanPath, "/api/") {
		return false
	}
	if strings.HasPrefix(cleanPath, "/decks/") || strings.HasPrefix(cleanPath, "/icons/") {
		return false
	}
	return path.Ext(cleanPath) == ""
}

func main() {
	addr := os.Getenv("ADDR")
	if addr == "" {
		addr = ":8080"
	}

	log.Printf("server listening on %s", addr)
	if err := http.ListenAndServe(addr, newServerMux("web")); err != nil {
		log.Fatalf("server failed: %v", err)
	}
}
