# Craw companion

Run `craw companion`, or start the companion binary with the Craw CLI installed. Use `--help` for shortcuts and `--version` to check the build. The ANSI plasma strip moves while a command runs. Set `CRAW_REDUCED_MOTION=1` for a static header or `NO_COLOR=1` for plain text.

The workspace adapts [Termiji](https://github.com/LuxDevNet/termiji)'s shell handoff and history palette to a Rust terminal. The two-run view, field lens and persistent terminal option draw on [Tern](https://github.com/stencil-hq/tern)'s workspace model. [Mokkit](https://github.com/agnamo-labs/mokkit) describes remote onboarding. Its default branch has no UI code to import. Each pane calls the same Craw CLI as a direct terminal run. The Rust binary has no external crates. Scraping requires the corresponding Craw runtime and Node. Noa, Kirby and VM commands use their respective Craw adapters and configuration.

Windows and Linux x64 users can run the packaged executable directly with `craw companion`. A standalone Windows executable checks `npm_config_prefix` and then the default `%APPDATA%/npm` prefix.

To build from the repository root, run these commands with Rust 1.74 or newer.

```sh
cargo test --locked --manifest-path cli/companion/Cargo.toml
cargo run --locked --release --manifest-path cli/companion/Cargo.toml
```

The in-tree binary detects `bin/craw.js` from its own build location. For a copied binary set `CRAW_CLI_JS` to the absolute entry file and optionally `CRAW_NODE` to your Node executable. Unix also supports a `craw` executable on PATH. Set `NO_COLOR=1` to disable accents.

| Pane | Input |
| --- | --- |
| /scrape | One or more public HTTP(S) URLs, separated by spaces |
| /jobs | Search keywords |
| /noa | A single-line prompt for Noa |
| /vms | `list`, `boat https://example.org` or `agent37 https://example.org` |
| /kirby | A supported GitHub repository URL |
| /plugins | `list` |
| /records | A previous run number, e.g. `1` |
| /memory | A query to search Cognitium |
| /remember | A single-line note to store explicitly in Cognitium |
| /terminal | `open` for the local shell, or `attach NAME` for an optional persistent tmux session |

## Inspect a run

Type `/split 1` to pin run 1, then run another command or select another entry in `/records`. Use `/solo` to focus. In either layout, `/find TEXT` filters lines before paging and `/find` clears the filter. Use `/lens` for a short view of common fields in pretty-printed JSON and `/raw` to return to all output. `/history TEXT` searches summaries and captured stdout. `/diagnose` asks the configured NOA model for troubleshooting advice using only a failed command's pane name and exit status. It never sends captured output or tries suggested commands.

For persistent shells, install tmux and use `attach work` in the terminal pane. Detach with Ctrl+B then D. Type the same command later to rejoin. tmux owns persistence and pane splits, while the companion keeps its own run history only in RAM. `open` works without tmux. Type `exit` to leave a normal shell.

VM requests may use billable provider resources. The terminal is an interactive child process attached to the local TTY. It starts only on explicit input in an interactive session. Page text, agent output and prompts never become shell commands. Do not paste credentials into prompts. Commands use process arguments and may appear in local process listings.

Use `/prev` and `/next` to page, `/save path` to export the selected run’s original stdout to a **new** file, `/clear` to clear in-memory history, and `/quit` to exit. The companion retains 12 runs and up to 2 MiB each of stdout and stderr per run. Truncated runs cannot be exported. An exit status of `ok` describes the CLI process. Check the returned data for workflow status. A 180-second local process timeout does not cancel a remote run.

