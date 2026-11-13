# ISSUES

This package had no issue list. The lines below are constraints its docs already state.

- @agnamo/craw 0.1.0 is not published. The npm registry is 404. `publishConfig.access` is public, but this package is not on npm.
- Bright Data is not automatic. Craw never upgrades a direct 403 to Bright Data, including LinkedIn and Indeed URLs. `--route brightdata` is the only path.
- The Actor stays private. Do not `apify push`, set it public, or Store-list it.
- Open Dependabot PR #1 is not part of this product. Do not merge it.
- Public sidecar URLs are rejected. SearXNG must be a localhost URL.
