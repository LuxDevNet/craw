# Craw runtime

Node 24 recommended. From the checkout run `node bin/craw.js serve` and open http://127.0.0.1:8787. Use `npm ci && npm link` for the installed command and legacy features. Run `craw companion` with a Rust toolchain. See [terminal controls](../cli/companion/README.md) and [adapter setup](../plugin/README.md).

## Interfaces

- Direct CLI, independent of installed packages and provider accounts — `node bin/craw.js direct https://example.com`. Standard HTTP(S) ports, public IPv4, robots checks, up to 20 inputs and 50 records. JavaScript is not executed.
- Stdio MCP — set command to `node` and args to the absolute bin/craw.js path followed by `mcp`. HTTP MCP accepts JSON-RPC POST at /mcp. Use initialize, tools/list and tools/call with craw_capabilities, craw_scrape or craw_run.
- REST — GET /api/v1/capabilities then POST /api/v1/runs with the JSON below. Poll GET /api/v1/runs/{id}, cancel via DELETE. The CLI command `craw api '<json>'` submits to CRAW_API, defaulting to loopback. `craw run '<json>'` executes locally.
- `craw ask "Summarize the job"`, `craw jobs "engineer"`, `craw kirby <alias>`, `craw vms` and `craw vm boat https://example.com` require the corresponding adapter. Selecting an external executor may consume provider credits.

```json
{"workflow":"craw.scrape","executorId":"local","shards":1,"input":{"startUrls":["https://example.com"],"maxPages":1,"maxRecords":1}}
```

## Owner-managed hosting

Static files are in site/. The Wrangler configuration declares craw.agnamo.com. The gateway stays unavailable until its operator sets CRAW_ORIGIN to a dedicated HTTPS reverse proxy for the Node service, CRAW_ORIGIN_TOKEN to the service's CRAW_TOKEN and a separate CRAW_TOKEN for dashboard/API clients. The proxy must preserve paths, set Host to 127.0.0.1:8787 and reject unauthenticated access. Keep credentials out of static files. The local host is single operator, memory-only, with a rolling run history. Do not share a single token between tenants. The Worker does not execute Node, Rust or provider CLIs. No CI job deploys this service.

## Checks

Run `node oujiji/proof.mjs` before installing dependencies, then `npm run test:core`, `node --test plugin/adapters.test.mjs ludvig/runtime/ludvig.test.ts`, `node oujiji/check.mjs` and `cargo test --locked --manifest-path cli/companion/Cargo.toml`. Release packaging uses boat-small with Rust preinstalled.
