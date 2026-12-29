package handler

import (
	"github.com/jackc/pgx/v5"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestRejectBeforeDB(t *testing.T) {
	for _, body := range []string{`{"buyers":1000,"strategy":"naive"}`, `{"buyers":100,"strategy":"atomic","extra":2}`, `{"buyers":10,"strategy":"lock"}{}`, strings.Repeat(" ", 1025)} {
		req := httptest.NewRequest("POST", "/api/run", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		Handler(w, req)
		if w.Code != 400 {
			t.Errorf("unexpected status %d", w.Code)
		}
	}
}

func TestMethods(t *testing.T) {
	for _, tc := range []struct {
		method string
		status int
	}{{"GET", 200}, {"PATCH", 405}, {"POST", 415}} {
		w := httptest.NewRecorder()
		Handler(w, httptest.NewRequest(tc.method, "/api/run", nil))
		if w.Code != tc.status || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s got %d", tc.method, w.Code)
		}
	}
}

func TestPublicWindow(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set TEST_DATABASE_URL")
	}
	ctx := t.Context()
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)
	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	// Shadow the real table so the test never uses the deployment's quota.
	if _, err = tx.Exec(ctx, "CREATE TEMP TABLE lastseat_window (LIKE public.lastseat_window INCLUDING ALL) ON COMMIT DROP"); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 25; i++ {
		tag, err := tx.Exec(ctx, limitSQL)
		if err != nil || (tag.RowsAffected() == 1) != (i <= 24) {
			t.Fatalf("request %d: %v %v", i, tag, err)
		}
	}
	if _, err = tx.Exec(ctx, "UPDATE lastseat_window SET bucket=bucket-interval '1 minute'"); err != nil {
		t.Fatal(err)
	}
	tag, err := tx.Exec(ctx, limitSQL)
	if err != nil || tag.RowsAffected() != 1 {
		t.Fatalf("window reset: %v %v", tag, err)
	}
}
