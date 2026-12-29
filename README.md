# LastSeat

[Run the live experiment](https://lastseat-orcin.vercel.app)

How do 12 buyers get a confirmation for one seat when the database stores only one owner?

LastSeat releases a crowd of buyers against one PostgreSQL row, then slows down the transaction trace so you can see the mistake. In the included [100-buyer run](public/traces/naive-100.json), 12 buyers read an empty seat and successfully committed an update. Only the last writer kept it.

![LastSeat with 100 buyers and one available seat](docs/lastseat.jpg)

## Try the experiment

1. Start a sale with **Naive check** and 100 buyers.
2. Choose **Jump to both reads**. Both highlighted buyers saw a free seat. Step forward through their writes and confirmations.
3. Select **Compare strategies** under Buyer activity. Compare confirmations, total time or P95 latency, then open the optimistic locking run to see a stale update rejected.

A live run can turn out differently. An unguarded write is unsafe even when the timing happens to yield one confirmation. Increase the checkout delay in Advanced settings to make overlapping reads more likely.

## Run locally

Use Bun, Go 1.25 or later and a running PostgreSQL server with a role that can create a dedicated database. The example uses a local Unix socket under /tmp. Change the URL to match your setup.

```sh
bun install --frozen-lockfile
createdb lastseat
psql -X -v ON_ERROR_STOP=1 -d lastseat -f schema.sql
cp -n .env.example .env.local
bun run portable
bun run serve
```

Open [LastSeat on localhost](http://127.0.0.1:4179). The Go server binds to loopback. For hot reload, leave it running and start `bun run dev` in a second terminal. Vite proxies the API to Go.

For a self-contained demo, just install dependencies and run `bun run portable`. Open `LastSeat.html` in a browser. It embeds the fonts, artwork, code and all 16 recorded PostgreSQL runs. It works offline. With no database configured, the regular app also defaults to recorded mode.

## What actually runs

[React](src/main.tsx) submits a strategy, buyer count, checkout delay and dropout probability. The [Go handler](httpapi/run.go) validates that input before starting the [experiment](internal/race/race.go).

- Each sale gets a unique row and a start gate. One goroutine per buyer waits for release. Buyers who drop out leave before acquiring a connection.
- A pool of 12 connections per process bounds database concurrency. On a cold start, parallel pings warm the pool before the timed burst so connection setup gives the first buyer less of a head start. Each participating buyer uses a separate transaction at Read Committed isolation. A confirmation requires one affected row and a successful commit.
- The server checks the final owner and the row's version against the trace. It deletes the experiment row afterward. A later run removes abandoned rows older than an hour.
- The browser replays the measured timestamps over 5.6 seconds at normal playback speed. The trails illustrate activity. The event lanes and transaction table use measured times. Up to 32 runs stay in memory until reload.

| Strategy | How the seat is claimed | What happens under contention |
| --- | --- | --- |
| Naive check | Read availability, then update by ID | An old decision can overwrite a newer owner. |
| Row lock | Read with `FOR UPDATE` and hold the lock through checkout | Other buyers wait, then see the committed owner. |
| Optimistic locking | Update only if the version is unchanged and the seat is free | A stale update changes zero rows. |
| Atomic update | Use one conditional update with `owner IS NULL` | Only the first eligible update succeeds. |

Times use microseconds from the release gate. Latency includes connection queuing, database work and the configured delay. Percentiles use nearest rank and exclude dropouts. Throughput divides completed non-dropout attempts by the burst duration. The locking read includes query and network time as well as any lock wait.

The four strategies run sequentially on fresh rows. Dropouts are sampled independently. The atomic strategy waits before checking availability, so all its participants incur the delay while holding a connection. The others skip it when a read finds a taken seat. Treat the timings as observations of these checkout flows. They do not establish which SQL statement is fastest.

## Verify and regenerate

```sh
export TEST_DATABASE_URL='postgres:///lastseat?host=/tmp'
go test -race -count=1 ./...
go vet ./...
bun test src
# With the local server running, LastSeat.html built and Node and Chrome installed
bun run test:ui
```

The database tests skip without TEST_DATABASE_URL. They exercise all four methods, simultaneous sales and the public quota. The browser checks run through live sales, outage recovery, seven viewport widths and every offline replay.

- `bun run record` replaces the 16 example traces using DATABASE_URL. Rebuild afterward. The 20 ms recordings have no dropouts.
- The [venue](art/venue.ts) uses instanced Three.js geometry. The browser loads a pre-rendered WebP and draws the active buyers on canvas. To regenerate the venue, start Vite on port 5173 and run `bun run render:art` with Chrome and WebGL available.
- [Hosting plan and release checks](docs/hosting.md)
