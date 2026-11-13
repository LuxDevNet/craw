# craw spine

Canonical map for this package. The same lists are in `spine.json` and `spine.yaml`.

## Platforms

- Node >=20.12
- optional Apify actor, private

## Dependencies

- cheerio
- tsx
- zod
- apify optional peer
- apify-client optional peer

## Features

- craw scrape (live)
- Interactive TUI (live)
- craw doctor (live)
- craw plugins --json (live)
- craw firecrawl scrape (live)
- Bright Data route (live only as --route brightdata; not automatic)
- SearXNG --route search (live; localhost URL only)
- Plugin manifest
- Static site in site/

## Functions

- craw (live). Live in this working tree. 0.1.0 is not on npm.
- craw scrape (live). Live in this working tree. 0.1.0 is not on npm.
- craw scrape --schema (live). Live in this working tree. 0.1.0 is not on npm.
- craw scrape --route brightdata (live). Live in this working tree. 0.1.0 is not on npm.
- craw scrape --route search (live). Live in this working tree. 0.1.0 is not on npm.
- craw doctor (live). Live in this working tree. 0.1.0 is not on npm.
- craw plugins --json (live). Live in this working tree. 0.1.0 is not on npm.
- craw firecrawl scrape (live). Live in this working tree. 0.1.0 is not on npm.

## Objects

- stream.jsonl, CONTEXT.json, and CARD.json
- CrawPlugin manifest: id, name, title, description, version, npmName, kind, endpoints, vertical, license
- site/plugins.json mirror of craw plugins --json
- Platforms: Node >=20.12; optional Apify actor, private
- Dependencies: cheerio, tsx, zod; apify and apify-client optional peers
- docs/ludvig.json: strict Ludvig theme; colors and fonts only from site/styles.css; other strings empty
- @agnamo/craw 0.1.0 is not on npm

## Connections

- craw scrape → public page. Local cheerio extraction first.
- craw scrape --schema → Firecrawl. Only after local JSON-LD, embedded JSON, and RSS fail, and only if a key or local URL is set.
- --route brightdata → Bright Data Unlocker. Explicit route. Never an automatic upgrade of a 403.
- --route search → SearXNG. Localhost URL only.
- vertical plugins → this host. unjobbed is the jobs plugin.
- site/styles.css → docs/ludvig.json. Theme file for this package. Tokens use only colors and fonts already in site/styles.css. Fields with no existing value are empty strings.
- @agnamo/craw 0.1.0 → npm. Not on npm. The registry is 404. publishConfig.access is public, but this package is not published.
