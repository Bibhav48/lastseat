package main

import (
	handler "lastseat.bibhavadhikari.com.np/internal/httpapi"
	"log"
	"net/http"
	"os"
	"time"
)

func main() {
	addr := "127.0.0.1:4179"
	if os.Getenv("DATABASE_URL") == "" {
		log.Println("No DATABASE_URL. Recorded mode only.")
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/run", handler.Local)
	mux.Handle("/", http.FileServer(http.Dir("dist")))
	srv := http.Server{Addr: addr, Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 45 * time.Second}
	log.Printf("LastSeat http://%s", addr)
	log.Fatal(srv.ListenAndServe())
}
