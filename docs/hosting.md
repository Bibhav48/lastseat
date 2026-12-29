# Hosting LastSeat

[Open LastSeat](https://lastseat-orcin.vercel.app) · [Vercel project](https://vercel.com/bibhav48s-projects/lastseat)

LastSeat runs on the Vercel Hobby team with a dedicated Neon Free database in iad1. The integration supplies production environment variables. The local database remains independent. Git pushes do not trigger deployment.

The project also has `lastseat.bibhavadhikari.com.np` assigned. Before sharing that URL, confirm the Cloudflare DNS-only CNAME and HTTPS with `vercel domains verify lastseat.bibhavadhikari.com.np`. The default Vercel URL works independently.

## Release from a clean checkout

The initial deployment used a clean archive of committed runtime files. To repeat it after testing and committing changes, run these commands from the repository root. This path omits scratch data, the offline export and local credentials.

```sh
set -eu
release=$(mktemp -d)
git archive HEAD api httpapi internal go.mod go.sum bun.lock index.html package.json public src art tsconfig.json vite.config.ts | tar -xf - -C "$release"
(
  cd "$release"
  vercel link --project lastseat --scope bibhav48s-projects --yes
  vercel deploy --prod --scope bibhav48s-projects --yes
)
```

## Two release options

**Recorded demo**. Build with `bun run build` and serve `dist/` on a static host. No database or API is required. The client falls back to its recorded traces when the API is missing. Each visitor can change the method and buyer count. The recorded delay and dropout settings stay fixed.

**Live experiment**. Use the Vite frontend plus the [Go function](../api/run.go) and a dedicated Neon PostgreSQL database. Use the project root, the Vite framework preset, `bun run build` and the `dist` output directory. See the [Vercel Go runtime guide](https://vercel.com/docs/functions/runtimes/go).

1. Choose nearby compute and database regions. Apply [schema.sql](../schema.sql) once against the dedicated database. Give the runtime role access to the two tables only.
2. Set the pooled connection URL as the server-only DATABASE_URL with TLS enabled. Keep preview and production databases separate. Never prefix the variable with VITE_.
3. Test the preview address before changing DNS. Confirm the API returns configured true and local false. This GET only checks for configuration, so run an actual sale as well. Verify fresh and warm starts, a strategy comparison, mobile layout and recorded fallback.
4. Verify a public POST with 1,000 buyers returns HTTP 400. The UI should still offer that size as a recording. Confirm that the largest permitted live sale finishes within the function timeout.
5. Check traffic limits and spending controls. Add the subdomain to the Vercel project, then enter only the record it specifies for that name in Cloudflare. Leave the apex and portfolio records alone. Verify HTTPS, the live API and a replay from the custom address before linking the portfolio.

## Public limits

The public handler accepts 10, 50 or 100 buyers. Checkout delay is bounded at 100 ms and dropout probability at 50%. Each process allows two simultaneous sales and uses at most 12 database connections. A shared PostgreSQL counter admits 24 runs per minute across instances. One comparison consumes four runs. The quota is global, so one visitor can exhaust it. It does not limit inbound requests or the number of serverless instances. Consider edge rate limits before promoting the link.

A busy lab returns HTTP 429. An unavailable database returns HTTP 503. The UI offers recorded mode in either case. To disable live sales, remove DATABASE_URL and redeploy. The local server allows 1,000 buyers and bypasses the public quota. Keep it on loopback.
