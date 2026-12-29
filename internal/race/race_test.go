package race

import (
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"testing"
	"time"
)

func TestLimits(t *testing.T) {
	if !(Config{"lock", 100, 100, 50}).Valid(false) {
		t.Fatal("public boundary")
	}
	for _, c := range []Config{{"naive", 1000, 0, 0}, {"lock", -1, 0, 0}, {"other", 10, 0, 0}, {"version", 50, -1, 0}, {"atomic", 10, 10000, 0}, {"lock", 10, 0, 51}} {
		if c.Valid(false) {
			t.Fatalf("accepted %v", c)
		}
	}
}
func db(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set TEST_DATABASE_URL for PostgreSQL tests")
	}
	p, err := Open(t.Context(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(p.Close)
	return p
}
func TestTransactions(t *testing.T) {
	p := db(t)
	for _, method := range []string{"naive", "lock", "version", "atomic"} {
		t.Run(method, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
			defer cancel()
			r, err := Run(ctx, p, Config{method, 100, 35, 0})
			if err != nil {
				t.Fatal(err)
			}
			t.Logf("%s confirmed=%d rejected=%d owner=%d p95=%d us", method, r.Confirmed, r.Rejected, r.Owner, r.P95)
			if r.Confirmed+r.Rejected != 100 || r.P50 > r.P95 || r.P95 > r.P99 || r.Owner < 1 {
				t.Fatal("invalid totals")
			}
			if method == "naive" && r.Confirmed < 2 {
				t.Fatal("expected overlapping reads")
			}
			if method != "naive" && r.Confirmed != 1 {
				t.Fatal("expected exactly one")
			}
			for _, a := range r.Trace {
				if a.End < a.Start || a.Acquired == nil || a.Start > *a.Acquired || (a.Read == nil) != (method == "atomic") || (a.Status == "confirmed" && (a.Write == nil || *a.Write > a.End)) {
					t.Fatal(a)
				}
			}
		})
	}
}
func TestConcurrentRuns(t *testing.T) {
	p := db(t)
	for j := range 3 {
		t.Run(string(rune('a'+j)), func(t *testing.T) {
			t.Parallel()
			r, err := Run(t.Context(), p, Config{"version", 50, 10, 20})
			if err != nil || r.Confirmed != 1 || r.Dropped+r.Rejected+r.Confirmed != 50 {
				t.Fatalf("%v, %d confirmations", err, r.Confirmed)
			}
		})
	}
}
