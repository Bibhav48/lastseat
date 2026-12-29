package main

import (
	"context"
	"encoding/json"
	"fmt"
	"lastseat.bibhavadhikari.com.np/internal/race"
	"os"
	"time"
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	pool, err := race.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		panic(err)
	}
	defer pool.Close()
	for _, n := range []int{10, 50, 100, 1000} {
		for _, m := range []string{"naive", "lock", "version", "atomic"} {
			r, err := race.Run(ctx, pool, race.Config{Strategy: m, Buyers: n, Delay: 20})
			if err != nil {
				panic(err)
			}
			fmt.Printf("%-8s %4d buyers %3d confirmations in %.1f ms\n", m, n, r.Confirmed, float64(r.Elapsed)/1000)
			if m != "naive" && r.Confirmed != 1 {
				panic("safe strategy oversold")
			}
			data, err := json.Marshal(r)
			if err != nil {
				panic(err)
			}
			if err := os.WriteFile(fmt.Sprintf("public/traces/%s-%d.json", m, n), data, 0644); err != nil {
				panic(err)
			}
		}
	}
}
