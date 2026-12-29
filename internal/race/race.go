// Package race runs one synchronized burst of buyers against an isolated PostgreSQL row.
package race

import (
	"context"
	"errors"
	"fmt"
	"math"
	"math/rand/v2"
	"slices"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const MaxConnections = 12

type Config struct {
	Strategy string `json:"strategy"`
	Buyers   int    `json:"buyers"`
	Delay    int    `json:"delay"`
	Drop     int    `json:"drop"`
}

func (c Config) Valid(local bool) bool {
	return slices.Contains([]string{"naive", "lock", "version", "atomic"}, c.Strategy) &&
		(c.Buyers == 10 || c.Buyers == 50 || c.Buyers == 100 || (local && c.Buyers == 1000)) &&
		c.Delay >= 0 && c.Delay <= 100 && c.Drop >= 0 && c.Drop <= 50
}

// Times are microseconds since release of the start gate. A nil timestamp
// indicates the buyer never reached that stage.
type Attempt struct {
	Buyer    int    `json:"buyer"`
	Start    int64  `json:"start"`
	Acquired *int64 `json:"acquired,omitempty"`
	ReadSent *int64 `json:"readSent,omitempty"`
	Read     *int64 `json:"read,omitempty"`
	Write    *int64 `json:"write,omitempty"`
	End      int64  `json:"end"`
	Status   string `json:"status"`
}
type Result struct {
	Config
	Trace     []Attempt `json:"trace"`
	Owner     int       `json:"owner"`
	Confirmed int       `json:"confirmed"`
	Rejected  int       `json:"rejected"`
	Dropped   int       `json:"dropped"`
	Elapsed   int64     `json:"elapsed"`
	P50       int64     `json:"p50"`
	P95       int64     `json:"p95"`
	P99       int64     `json:"p99"`
	Rate      int       `json:"rate"`
}

func Open(ctx context.Context, url string) (*pgxpool.Pool, error) {
	if url == "" {
		return nil, errors.New("DATABASE_URL missing")
	}
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = MaxConnections
	cfg.MaxConnIdleTime = 2 * time.Minute
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	return pgxpool.NewWithConfig(ctx, cfg)
}

// Warm idle capacity before the start gate. A cold serverless instance would
// otherwise give the first buyer a head start of several TLS handshakes.
// Each ping releases its own connection, even if two sales start together.
func warm(ctx context.Context, pool *pgxpool.Pool, buyers int) error {
	target := min(int32(buyers), pool.Config().MaxConns)
	if pool.Stat().TotalConns() >= target {
		return nil
	}
	var group sync.WaitGroup
	var first error
	var once sync.Once
	for range target {
		group.Go(func() {
			if err := pool.Ping(ctx); err != nil {
				once.Do(func() { first = err })
			}
		})
	}
	group.Wait()
	return first
}

func Run(ctx context.Context, pool *pgxpool.Pool, c Config) (Result, error) {
	if !c.Valid(true) {
		return Result{}, errors.New("invalid run")
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	if err := warm(ctx, pool, c.Buyers); err != nil {
		return Result{}, err
	}
	var id string
	_, err := pool.Exec(ctx, "DELETE FROM lastseat_runs WHERE created_at < now() - interval '1 hour'")
	if err != nil {
		return Result{}, err
	}
	err = pool.QueryRow(ctx, "INSERT INTO lastseat_runs DEFAULT VALUES RETURNING id::text").Scan(&id)
	if err != nil {
		return Result{}, err
	}
	defer func() {
		clean, stop := context.WithTimeout(context.Background(), 2*time.Second)
		defer stop()
		_, _ = pool.Exec(clean, "DELETE FROM lastseat_runs WHERE id=$1::uuid", id)
	}()
	r := Result{Config: c, Trace: make([]Attempt, c.Buyers)}
	var ready, done sync.WaitGroup
	gate := make(chan struct{})
	var zero time.Time
	var first error
	var once sync.Once
	ready.Add(c.Buyers)
	done.Add(c.Buyers)
	for i := range r.Trace {
		go func(i int) {
			defer done.Done()
			a := &r.Trace[i]
			a.Buyer = i + 1
			ready.Done()
			<-gate
			a.Start = time.Since(zero).Microseconds()
			if c.Drop > 0 && rand.IntN(100) < c.Drop {
				a.Status = "dropped"
			} else {
				if err := attempt(ctx, pool, c, id, zero, a); err != nil {
					once.Do(func() { first = err; cancel() })
				}
			}
			a.End = time.Since(zero).Microseconds()
		}(i)
	}
	ready.Wait()
	zero = time.Now()
	close(gate)
	done.Wait()
	if first != nil {
		return Result{}, first
	}
	var commits int
	err = pool.QueryRow(ctx, "SELECT COALESCE(owner,0),version FROM lastseat_runs WHERE id=$1::uuid", id).Scan(&r.Owner, &commits)
	if err != nil {
		return Result{}, err
	}
	times := make([]int64, 0, c.Buyers)
	for _, a := range r.Trace {
		r.Elapsed = max(r.Elapsed, a.End)
		if a.Status == "dropped" {
			r.Dropped++
			continue
		}
		times = append(times, a.End-a.Start)
		if a.Status == "confirmed" {
			r.Confirmed++
		} else {
			r.Rejected++
		}
	}
	if commits != r.Confirmed || (len(times) > 0 && (r.Owner < 1 || r.Owner > c.Buyers || r.Trace[r.Owner-1].Status != "confirmed")) {
		return Result{}, fmt.Errorf("row and trace disagree")
	}
	if len(times) > 0 {
		slices.Sort(times)
		q := func(n int) int64 { return times[(len(times)*n+99)/100-1] }
		r.P50 = q(50)
		r.P95 = q(95)
		r.P99 = q(99)
		r.Rate = int(math.Round(float64(len(times)) * 1e6 / float64(max(1, r.Elapsed))))
	}
	return r, nil
}

func attempt(ctx context.Context, pool *pgxpool.Pool, c Config, id string, zero time.Time, a *Attempt) error {
	stamp := func() *int64 { n := time.Since(zero).Microseconds(); return &n }
	a.Status = "rejected"
	conn, err := pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()
	a.Acquired = stamp()
	tx, err := conn.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var version int
	if c.Strategy != "atomic" {
		query := "SELECT owner IS NULL,version FROM lastseat_runs WHERE id=$1::uuid"
		if c.Strategy == "lock" {
			query += " FOR UPDATE"
		}
		var free bool
		a.ReadSent = stamp()
		if err := tx.QueryRow(ctx, query, id).Scan(&free, &version); err != nil {
			return err
		}
		a.Read = stamp()
		if !free {
			return tx.Rollback(ctx)
		}
	}
	if c.Delay > 0 {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Duration(c.Delay) * time.Millisecond):
		}
	}
	a.Write = stamp()
	query := "UPDATE lastseat_runs SET owner=$2,version=version+1 WHERE id=$1::uuid"
	args := []any{id, a.Buyer}
	switch c.Strategy {
	case "version":
		query += " AND owner IS NULL AND version=$3"
		args = append(args, version)
	case "atomic":
		query += " AND owner IS NULL"
	}
	tag, err := tx.Exec(ctx, query, args...)
	if err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	if tag.RowsAffected() == 1 {
		a.Status = "confirmed"
	}
	return nil
}
