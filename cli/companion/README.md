# Craw companion

The terminal workspace follows Termiji’s local shell handoff and agent separation. Each pane calls the same Craw CLI as a direct terminal run. The Rust binary has no external crates. Scraping requires the corresponding Craw runtime and Node. Noa, Kirby and VM commands use their respective Craw adapters and configuration.

From the repository root, run these commands with Rust 1.74 or newer.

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
| /terminal | `open` to enter your local shell, then `exit` to return |

VM requests may use billable provider resources. The terminal is an interactive child process attached to the local TTY. It starts only on explicit input in an interactive session. Page text, agent output and prompts never become shell commands. Do not paste credentials into prompts. Commands use process arguments and may appear in local process listings.

Use `/prev` and `/next` to page, `/save path` to export the selected run’s original stdout to a **new** file, `/clear` to clear in-memory history, and `/quit` to exit. The companion retains 12 runs and up to 2 MiB each of stdout and stderr per run. Truncated runs cannot be exported. An exit status of `ok` describes the CLI process. Check the returned data for workflow status. A 180-second local process timeout does not cancel a remote run.
