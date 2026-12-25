<h1 align="center">Craw</h1>
<p align="center"><strong>Turn public web pages into JSON from your terminal.</strong></p>
<p align="center">
  <a href="https://www.npmjs.com/package/@agnamo/craw"><img alt="npm version" src="https://img.shields.io/npm/v/%40agnamo%2Fcraw?style=flat-square&amp;label=npm&amp;color=b8ff00&amp;labelColor=101510"></a>
  <a href="https://github.com/LuxDevNet/craw/blob/main/LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/license-MIT-b8ff00?style=flat-square&amp;labelColor=101510"></a>
</p>
<p align="center">
  <a href="https://craw.agnamo.com">Website</a> ·
  <a href="https://github.com/LuxDevNet/craw/releases">Companion downloads</a> ·
  <a href="https://github.com/LuxDevNet/craw/blob/main/docs/index.md">API guide</a> ·
  <a href="https://github.com/LuxDevNet/craw/blob/main/plugin/README.md">Integrations</a>
</p>

## Get your first page

Use Node.js 24 and npm. Direct scraping runs on your machine without an API key, AI model, or hosted scraping account.

```sh
npm i -g @agnamo/craw
craw direct https://example.com
```

Each result includes the final URL, page title, text, and retrieval time. Here's a shortened [example from a real run](https://github.com/LuxDevNet/craw/blob/main/oujiji/direct-proof.jsonl).

```json
{
  "records": [
    {
      "url": "https://example.com/",
      "title": "Example Domain",
      "text": "This domain is for use in documentation examples…",
      "retrievedAt": "2026-12-25T05:09:23.817Z"
    }
  ],
  "errors": []
}
```

Pass multiple URLs to save a batch. If a page fails, Craw keeps the successful records, reports the failed input in `errors`, and exits with a nonzero status.

```sh
craw direct https://example.com https://example.org > pages.json
```

Direct mode reads the HTML a server sends. It checks robots.txt and accepts up to 20 public HTTP(S) URLs per run. Pages that build their content in JavaScript may yield very little text.

## Start the companion

The 0.2.2 package includes native Windows x64 and Linux x64 executables. On either platform, open PowerShell or your terminal and run the following commands. Other architectures require Rust and Cargo.

```sh
craw --version
craw noa --help
craw companion
```

In the companion, enter `/scrape`, paste a public URL, then enter `/save page.json`. Use `/memory` to search your saved notes and `/quit` to exit. If you downloaded the package from [GitHub Releases](https://github.com/LuxDevNet/craw/releases), install it with `npm i -g ./agnamo-craw-0.2.2.tgz` after checking the SHA256SUMS file.

## Choose your workspace

| I want to… | Run |
| --- | --- |
| Browse commands and plugins in the terminal | `craw` |
| Inspect runs, chart records, and export JSON | `craw serve` → [open the local dashboard](http://127.0.0.1:8787) |
| Work with a local shell and agent panes | `craw companion` → [Rust companion setup](https://github.com/LuxDevNet/craw/blob/main/cli/companion/README.md) |
| Save extracted records as a JSON Lines file | `craw scrape https://example.com` |
| Check optional services | `craw doctor` |
| List installed scraping plugins | `craw plugins --json` |

The `scrape` command writes to `storage/datasets/default/stream.jsonl` in the current directory. Use `direct` for a single JSON document you can pipe into another program.

## Add a workflow

Choose the tools you need in the [setup guide](https://github.com/LuxDevNet/craw/blob/main/plugin/README.md). The examples below assume you've configured the corresponding integration.

| Tool | Try it |
| --- | --- |
| **NOA** · Ask your chosen model a question | `craw ask "How should I compare two JSON exports?"` |
| **Cognitium** · Save a note | `craw remember "Review the documentation every Friday"` |
| **Cognitium** · Find it again | `craw memory "documentation"` |
| **Kirby** · Inventory scripts in a public repository | `craw kirby https://github.com/LuxDevNet/craw` |
| **Unjobbed** · Search job feeds by role | `craw jobs "data engineer"` |
| **Boat and Agent37** · Check configured machines | `craw vms` |

NOA is opt-in. Pick a local model or configure a hosted provider. Running a hosted model or a remote machine may incur charges. Keep keys out of prompts and target URLs.

## Connect an MCP client

For clients that use an `mcpServers` configuration, add this entry. The client starts `craw mcp` and communicates over standard input and output.

```json
{
  "mcpServers": {
    "craw": {
      "command": "craw",
      "args": ["mcp"]
    }
  }
}
```

Call `craw_capabilities` to see which workflows are configured. Try `craw_scrape` with `{"startUrls":["https://example.com/"]}` or use `craw_run` for a specific workflow.

## Start a run over HTTP

With `craw serve` running, open another terminal and submit a URL.

```sh
curl -sS http://127.0.0.1:8787/api/v1/runs \
  -H 'Content-Type: application/json' \
  -d '{"workflow":"craw.scrape","input":{"startUrls":["https://example.com/"]}}'
```

Use the returned `id` in `GET /api/v1/runs/{id}` to read the result. The same server accepts MCP requests at `/mcp`. See the [API guide](https://github.com/LuxDevNet/craw/blob/main/docs/index.md) for authentication and cancellation.

[Report a problem](https://github.com/LuxDevNet/craw/issues) · [MIT license](https://github.com/LuxDevNet/craw/blob/main/LICENSE)
