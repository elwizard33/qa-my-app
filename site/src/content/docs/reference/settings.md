---
title: Settings
description: Every userConfig knob, editable via /plugin.
---

All runtime knobs live in `plugin/.claude-plugin/plugin.json` and are editable via `/plugin`. None of them is a secret: the plugin stores no passwords or API keys.

| Setting | Default | Purpose |
|---|---|---|
| `dev_url` | _empty_ | Override framework-detected dev URL. |
| `parallel_agents` | `3` | Concurrent `page-analyzer` agents during init/scan/sync (1–12). |
| `parallel_test_authors` | `4` | Concurrent `test-author` agents during init/scan/sync (1–16). |
| `parallel_test_runners` | `3` | Concurrent `test-runner` agents during `/qa-my-app:run-all` (1–12). |
| `browser_engine` | `playwright` | Browser-automation engine: `playwright` (default, all browsers, full fidelity, the only engine that supports logged-in testing) or `chrome-devtools` (Chrome-only, perf + Lighthouse; protected pages report BLOCKED). |
| `browser_channel` | `chromium` | `chromium`, `chrome`, `msedge`, `firefox`, `webkit` (`chrome-devtools` supports Chrome only). |
| `browser_headless` | `true` | Set false to watch agents work. |
| `settle_ms` | `5000` | Wait after navigation before snapshot (0–60000). |
| `auth_mode` | `none` | `none` / `storage-state` / `per-role`. See [Authenticating protected routes](/qa-my-app/guides/authentication/). |
| `auth_storage_state_path` | _empty_ | Playwright storage-state JSON file you saved after logging in yourself; used when `auth_mode = storage-state`. Loaded by the browser process; never read by Claude. Keep it gitignored. |
| `default_role` | `anonymous` | Assumed role when guards don't restrict. |
| `available_roles` | _empty_ | Multi-value list of roles the app supports — cross-referenced against route guards. |
| `task_depth` | `deep` | `deep` / `standard` / `smoke`. |
| `max_tasks_per_route` | `6` | Upper bound the test-author enforces (1–20). |
| `max_journeys` | `8` | Upper bound on multi-page [user journeys](/qa-my-app/guides/journeys/) the `journey-author` writes (0–30). `0` turns journeys off: none are proposed, rewritten or run by `run-all` and `verify`; `/qa-my-app:run J01` still runs one, and `sync` still removes journeys whose route is gone. |
| `exclude_globs` | _empty_ | Multi-value list of globs to skip during route discovery (e.g. `**/storybook/**`, `**/__tests__/**`). |

## Parallelism knobs

- **`parallel_agents`** — analyzer concurrency during `init`/`scan`/`sync`. Each agent spawns a real browser; the practical ceiling is whatever the dev server can serve concurrently.
- **`parallel_test_authors`** — pure markdown generation, no browser. Safe to keep high.
- **`parallel_test_runners`** — runner concurrency during `run-all`. Same browser-process cost as analyzers; the dev server's request capacity is the practical ceiling.
