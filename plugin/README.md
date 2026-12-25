# Craw local adapters

The coordinator loads `plugin/adapters.mjs` with built-in Node modules alone. Direct scraping does not import NOA, Kirby, Unjobbed or VM SDKs. `discover()` checks local package files and operator settings without opening a connection. Availability means configured. A run is the connectivity check.

## Cognitium

Use `craw remember "The public catalog uses JSON-LD"` to save a note, then `craw memory "catalog"` to retrieve the latest 50 literal matches. SQLite data lives at `~/.craw/memory.sqlite3`. Set **CRAW_MEMORY_DIR** to an absolute directory and **CRAW_MEMORY_SCOPE** to a stable name for a separate collection. These are host settings. The request cannot change either value. No scraped page or model prompt is saved automatically.

Only expose `memory.add` and `memory.search` to a trusted single operator. The configured scope is shared by all clients of that process. Notes are unencrypted, so keep secrets out of them. This adapter uses the database entry point and adjacent memory writer in @agnamo/cognitium 0.3.0. Run `node --test plugin/installed.test.mjs` after installing dependencies to validate this contract, including on upgrades.

## NOA

Run `craw noa` in a local interactive terminal to launch the installed agent with its own settings and permissions. This opens the agent in the current working directory. Craw does not launch it during scraping. Only the restricted one-shot operation below is exposed via REST and MCP.


The agent ID is `noa`. Craw resolves the installed noa-agent package. You may point `CRAW_NOA_ROOT` at an alternate trusted checkout. Use Node 22.18+ or Node 24 LTS. Set `CRAW_NOA_MODEL` or `NOA_MODEL` to an actual provider/model in NOA's catalog. For a local model set a value such as `ollama/llama3.2` after starting the server and installing that model. Hosted providers require their matching `NOA_<PROVIDER>_KEY` or `<PROVIDER>_API_KEY` in the local process environment. Hosted calls may incur charges.

```sh
CRAW_NOA_ROOT=/opt/noa CRAW_NOA_MODEL=ollama/llama3.2 craw ask "Describe the PageRecord fields."
```

Each one-shot prompt uses a temporary home, read-only mode, only the clock tool, no plugins or MCP and at most two turns. Mock models are excluded. Output contains the model, content and usage. No credentials or prior browser sessions are supplied via the request. This integration is an isolated Q&A surface. Craw never silently sends page contents to a model.

## Kirby

Craw includes @agnamo/kirby 0.3.1. Use `CRAW_KIRBY_ROOT` only for an alternate trusted checkout. Set `CRAW_KIRBY_TARGETS` to a JSON map of permitted names to absolute local directories, for example `{"catalog":"/srv/catalog"}`.

```sh
craw kirby catalog
craw kirby https://github.com/LuxDevNet/craw
```

Kirby runs its read-only `scan` operation and returns script paths, runtimes and package managers. For a public GitHub target, Craw requests one recursive tree and stages only empty files matching Kirby's filename patterns. It skips symlinks and refuses truncated, unsafe or oversized listings. It never checks out, runs, wraps or duplicates the target code. A named local target exposes filenames, so only configure directories intended for inspection.

## Unjobbed

Use a trusted checkout of [Unjobbed](https://github.com/LuxDevNet/unjobbed) with its locked dependencies installed, including `tsx`. Set `CRAW_UNJOBBED_ROOT` to its absolute path. The 1.1.0 adapter runs the local pipeline in temporary storage, without platform credentials. The pipeline itself uses its own Apify SDK locally. Each run is independent.

The default feeds are remoteok, remotive, himalayas, weworkremotely and hackernews. For ATS queries pass `companyBoards` with entries such as `greenhouse:stripe` or `lever:example`. Pass an empty sources array for ATS only. The gateway limits each source to 100 results and each request to 20 board names. It ignores external webhooks, proxy routes, arbitrary URLs, input file paths and environment settings. Results come from the actual JSON export and the SUMMARY error counts.

## Previously provisioned VMs

Install this version of Craw and Node on an isolated VM and make `craw direct` available on the VM's default noninteractive PATH. Only the fixed direct workflow runs. Use scoped credentials on the local host, never browser parameters.

| ID | Environment | Command API |
| --- | --- | --- |
| boat | BOAT_SANDBOX_ID, BOAT_API_KEY | [POST https://boat.dev/api/v1/sandboxes/{id}/commands](https://docs.boat.dev/api/reference/agent/execute-sandbox-command) |
| agent37 | AGENT37_INSTANCE_ID, AGENT37_API_KEY | [POST https://sandbox.agent37.app/v1/instances/{id}/exec](https://www.agent37.com/docs/agents-api/exec) |

```sh
craw vms
craw vm boat https://example.org
craw vm agent37 https://example.org
```

Each provider ID selects one preconfigured VM. A request can wake a sleeping instance and incur charges. No provisioning, automatic fallback or background retries occur. The provider may retain the command and target URLs. Do not put credentials in URLs. Cancellation stops the client waiting. The command may continue on the VM until its own timeout. Confirm its status before resubmitting. An incomplete or truncated provider response fails the run.

## Verification

Run `node --test plugin/adapters.test.mjs`. Tests use local fixture executables and intercepted provider HTTP responses. They never contact a live provider. Test authenticated calls separately on your own configured machine.
