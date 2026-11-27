package main

import (
	"log"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

func newServerMux(webDir string) http.Handler {
	fileServer := http.FileServer(http.Dir(webDir))

	mux := http.NewServeMux()
	mux.HandleFunc("/api", http.NotFound)
	mux.HandleFunc("/api/", http.NotFound)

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
	if cleanPath == "/api" || strings.HasPrefix(cleanPath, "/api/") {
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
