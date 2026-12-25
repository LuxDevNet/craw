# Craw local adapters

The coordinator loads `plugin/adapters.mjs` with built-in Node modules alone. Direct scraping does not import NOA, Kirby, Unjobbed or VM SDKs. `discover()` checks local package files and operator settings without opening a connection. Availability means configured. A run is the connectivity check.

## NOA

The agent ID is `noa`. Point `CRAW_NOA_ROOT` at the absolute path of a trusted `noa-agent` checkout (0.4.0 interface), or install its built package next to Craw. Use Node 22.18+ or Node 24 LTS. Set `CRAW_NOA_MODEL` or `NOA_MODEL` to an actual provider/model in NOA's catalog. For a local model set a value such as `ollama/llama3.2` after starting the server and installing that model. Hosted providers require their matching `NOA_<PROVIDER>_KEY` or `<PROVIDER>_API_KEY` in the local process environment. Hosted calls may incur charges.

```sh
CRAW_NOA_ROOT=/opt/noa CRAW_NOA_MODEL=ollama/llama3.2 craw ask "Describe the PageRecord fields."
```

Each one-shot prompt uses a temporary home, read-only mode, only the clock tool, no plugins or MCP and at most two turns. Mock models are excluded. Output contains the model, content and usage. No credentials or prior browser sessions are supplied via the request. This integration is an isolated Q&A surface. Craw never silently sends page contents to a model.

## Kirby

Set `CRAW_KIRBY_ROOT` to the absolute root of a trusted checkout providing `@agnamo/kirby` 0.3.1 and `bin/kirby.js`, or install that package alongside Craw. Set `CRAW_KIRBY_TARGETS` to a JSON map of permitted names to absolute local directories, for example `{"catalog":"/srv/catalog"}`.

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
