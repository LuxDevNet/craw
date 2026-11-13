# Objective

Craw is the base host for Agnamo scraping packages. The host owns the generic public-page scraper and the plugin endpoint contract. Vertical tools such as jobs, social, and ecommerce register as plugins that use the Craw base.

Local scrape does not need Apify, an Apify token, or the Apify SDK.

## Problems solved

- `@agnamo/craw` is not on the registry yet. Local install is the path that works.
- Craw never upgrades a direct 403 to Bright Data automatically, including LinkedIn and Indeed URLs. Bright Data is `--route brightdata` only.
- Public sidecar URLs are rejected. SearXNG must be a localhost URL.
- The Actor stays private. Do not `apify push`, set it public, or Store-list it.

## Features

- `craw scrape`, with optional `--schema`, `--route brightdata`, and `--route search`. Writes `stream.jsonl`, `CONTEXT.json`, and `CARD.json`.
- Interactive TUI when `craw` is run with no arguments.
- `craw doctor` reports Firecrawl, Bright Data, and SearXNG as `pass`, `warn`, or `missing` without printing secrets.
- Plugin `manifest()` and `craw plugins --json` so a marketplace can index a package without installing it.
