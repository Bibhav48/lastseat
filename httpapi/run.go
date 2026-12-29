// Package handler is shared by the Vercel function and the local server.
package handler

import (
	"context"
	"encoding/json"
	"github.com/jackc/pgx/v5/pgxpool"
	"io"
	"lastseat.bibhavadhikari.com.np/internal/race"
	"mime"
	"net/http"
	"os"
	"sync"
	"time"
)

var pool = sync.OnceValues(func() (*pgxpool.Pool, error) {
	return race.Open(context.Background(), os.Getenv("DATABASE_URL"))
})
var slots = make(chan struct{}, 2)

func Handler(w http.ResponseWriter, r *http.Request) { serve(w, r, false) }
func Local(w http.ResponseWriter, r *http.Request)   { serve(w, r, true) }

const limitSQL = `INSERT INTO lastseat_window (bucket,runs) VALUES(date_trunc('minute',now()),1)
ON CONFLICT(singleton) DO UPDATE SET bucket=excluded.bucket,
runs=CASE WHEN lastseat_window.bucket=excluded.bucket THEN lastseat_window.runs+1 ELSE 1 END
WHERE lastseat_window.bucket<>excluded.bucket OR lastseat_window.runs<24`

func serve(w http.ResponseWriter, r *http.Request, local bool) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodGet {
		// No database query just to display the landing page.
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]bool{"configured": os.Getenv("DATABASE_URL") != "", "local": local})
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "GET, POST")
		http.Error(w, "Method not allowed", 405)
		return
	}
	media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if media != "application/json" {
		http.Error(w, "Expected JSON", 415)
		return
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	dec.DisallowUnknownFields()
	var c race.Config
	if dec.Decode(&c) != nil || dec.Decode(&struct{}{}) != io.EOF || !c.Valid(local) {
		http.Error(w, "Invalid experiment settings", 400)
		return
	}
	select {
	case slots <- struct{}{}:
		defer func() { <-slots }()
	default:
		http.Error(w, "Lab busy", 429)
		return
	}
	p, err := pool()
	if err != nil {
		http.Error(w, "Database not configured", 503)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	if !local {
		tag, err := p.Exec(ctx, limitSQL)
		if err != nil {
			http.Error(w, "Database unavailable", 503)
			return
		}
		if tag.RowsAffected() == 0 {
			http.Error(w, "Trial limit reached. Try next minute.", 429)
			return
		}
	}
	result, err := race.Run(ctx, p, c)
	if err != nil {
		http.Error(w, "Experiment could not finish", 503)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(result)
}
