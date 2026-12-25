# Craw registry

spine.json and its YAML mirror declare the interface and workflow owners. src/runtime.mjs resolves installed capabilities for each call. A configured host owns a single in-memory run registry. Restarting it expires the last 32 runs.
