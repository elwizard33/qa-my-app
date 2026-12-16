# QA My App — Architecture

> Detailed architecture reference. The [README](../README.md) carries the elevator-pitch version; this file is the full diagram + per-component breakdown.

## High-level flow

```mermaid
flowchart TD
    subgraph bootstrap["/qa-my-app:init  ·  bootstrap"]
      direction LR
      RD[route-discoverer<br/>AST / grep]
      PA[page-analyzer ×N<br/>Playwright MCP<br/>deep element inventory<br/>isolated browser process]
      TA[test-author ×M<br/>enforced markdown<br/>template]
      RD --> PA --> TA
    end

    bootstrap --> Catalog[(QA-tests/<br/>catalog.json + catalog.md<br/>routes/*.md<br/>tasks/T*.md<br/>.qa-catalog/fingerprints.json)]

    Catalog --> Execute["/qa-my-app:run-all  ·  execute"]

    Execute --> Runners[test-runner ×N<br/>parallel, isolated browser each<br/>writes result.md + screenshots]

    Runners --> Results[(QA-tests/results/runs/&lt;runId&gt;/<br/>run.json · task-queue.json<br/>report.html · summary.md<br/>&lt;taskId&gt;/result.md + screenshots)]

    Results --> History[(QA-tests/results/<br/>history.json · latest.json<br/>by-task/*/latest.json)]
```

## Component responsibilities

| Layer | Component | Source | Responsibility |
|---|---|---|---|
| Skill | `/qa-my-app:init` | [skills/init/SKILL.md](../plugin/skills/init/SKILL.md) | First-time bootstrap orchestrator; runs in the user's main session, fans work to subagents in phases. |
| Skill | `/qa-my-app:sync` | [skills/sync/SKILL.md](../plugin/skills/sync/SKILL.md) | Incremental reconciler — only re-analyses routes whose source fingerprint changed. |
| Skill | `/qa-my-app:status` | [skills/status/SKILL.md](../plugin/skills/status/SKILL.md) | Read-only health + inventory snapshot: browser-agent install state, catalog framework/route/task counts, configured issue trackers, drift vs. source, and the last run's pass/fail/blocked totals. |
| Skill | `/qa-my-app:scan` | [skills/scan/SKILL.md](../plugin/skills/scan/SKILL.md) | Force full rescan (backs up `tasks/` first). |
| Skill | `/qa-my-app:run` | [skills/run/SKILL.md](../plugin/skills/run/SKILL.md) | Execute a single task end-to-end. |
| Skill | `/qa-my-app:run-all` | [skills/run-all/SKILL.md](../plugin/skills/run-all/SKILL.md) | Execute many tasks in parallel, supervisor loop with verification + retry. |
| Skill | `/qa-my-app:verify` | [skills/verify/SKILL.md](../plugin/skills/verify/SKILL.md) | Change/ticket-scoped inner loop: resolves scope from the conversation + uncommitted diff (default), a branch/PR range, a route, or a connected tracker's acceptance criteria; re-authors the affected tasks and runs them, reporting pass/fail per acceptance criterion. |
| Subagent (plugin) | `qa-my-app:route-discoverer` | [agents/route-discoverer.md](../plugin/agents/route-discoverer.md) | Walks the source tree, returns rich JSON per route. |
| Subagent (plugin) | `qa-my-app:test-author` | [agents/test-author.md](../plugin/agents/test-author.md) | Converts each Page Analysis JSON into one or more `T*.md` task files. |
| Subagent (plugin) | `qa-my-app:catalog-reconciler` | [agents/catalog-reconciler.md](../plugin/agents/catalog-reconciler.md) | Pure planner — turns a drift report into an add/update/delete plan. |
| Subagent (**project**) | `qa-page-analyzer` | [agents/qa-page-analyzer.md](../plugin/agents/qa-page-analyzer.md) | Drives one route in an isolated Playwright process. Installed to `.claude/agents/` by `init` Phase 0 because plugin-shipped agents can't declare inline `mcpServers`. |
| Subagent (**project**) | `qa-test-runner` | [agents/qa-test-runner.md](../plugin/agents/qa-test-runner.md) | Executes one task end-to-end → `result.md` + screenshots. Same project-scope reasoning as the analyzer. |
| Script | `detect-framework.mjs` | [scripts/detect-framework.mjs](../plugin/scripts/detect-framework.mjs) | Detects framework, languages, package manager, build tool, UI libs, validators, etc. |
| Script | `catalog-diff.mjs` | [scripts/catalog-diff.mjs](../plugin/scripts/catalog-diff.mjs) | Drift detector. Modes: `--json`, `--silent`, `--notify`, `--precommit` (for a user-installed git hook). |
| Script | `change-scope.mjs` | [scripts/change-scope.mjs](../plugin/scripts/change-scope.mjs) | Maps changed source files (working tree default; `--staged`, `--branch [base]`, `--files`) onto `catalog.routes[].sourceFile`/`layoutChain` → the routes + tasks `/qa-my-app:verify` should re-author and run. |
| Script | `fingerprint.mjs` | [scripts/fingerprint.mjs](../plugin/scripts/fingerprint.mjs) | SHA-256 each cataloged source file → `.qa-catalog/fingerprints.json`. |
| Script | `verify-result.mjs` | [scripts/verify-result.mjs](../plugin/scripts/verify-result.mjs) | Schema gate on `result.md` before the runner's output enters the run. |
| Script | `results-index.mjs` | [scripts/results-index.mjs](../plugin/scripts/results-index.mjs) | Maintains `history.json`, `latest.json`, and per-task `by-task/*/latest.json` pointers. |
| Script | `status.mjs` | [scripts/status.mjs](../plugin/scripts/status.mjs) | Read-only inventory aggregator for `/qa-my-app:status`: browser-agent install state, route/task counts, integrations, last-run totals, and warnings (v1 agent files, agents without a saved login, a leftover Browserbase block, an invalid login map). Supports `--json`. |
| Script | `auth-resolve.mjs` | [scripts/auth-resolve.mjs](../plugin/scripts/auth-resolve.mjs) | Read-only checker for the per-role login map. Reads the gitignored `QA-tests/.qa-catalog/auth.local.json`, reports per role whether its saved Playwright storage-state file exists and which browser-agent slug serves it (`--json`, `--role`, `--status`). Handles no secrets and never reads a saved login. |
| Script | `render-report.mjs` | [scripts/render-report.mjs](../plugin/scripts/render-report.mjs) | Renders the self-contained `report.html` dashboard from the live `task-queue.json`. |
| MCP | `playwright` | agent frontmatter | Declared **inline** on the project-scope browser agents (stdio, `npx @playwright/mcp@0.0.78`) so each parallel spawn gets its own dedicated process. The plugin ships no `.mcp.json`: a session-level server would load the browser tool descriptions into every main conversation for no benefit, since all browser work happens inside subagents. |

## Catalog model

QA My App separates **understanding the app** from **running the tests** via a persistent, in-repo `QA-tests/` directory:

- `catalog.json` — single source of truth. Includes `stack` (framework + libs descriptor) + `integrations` (which issue tracker is wired) + per-route metadata.
- `catalog.md` — human-readable mirror sorted by route.
- `routes/<route-slug>.md` — raw Page Analysis JSON per route (element inventory).
- `tasks/T<NN>-<route-slug>-<flow-slug>.md` — one task per significant user flow, enforced template.
- `.qa-catalog/fingerprints.json` — SHA-256 per cataloged source file. Drives drift detection.

Because tasks are uniform in shape, the orchestrator can fan them out across N runners with zero coordination overhead. Same input → same plan → same outputs → diff across commits.

## Drift detection (no hooks)

v2 ships no hooks. `catalog-diff.mjs` runs on demand: `/qa-my-app:status` reports drift, `/qa-my-app:sync` re-analyses only the routes that drifted, and `run-all`'s `changed` filter uses it. You can optionally add your own Git `pre-commit` hook that calls `catalog-diff.mjs --precommit`; the README has a copy-paste snippet.

## Why two project-scope agents

Plugin-shipped subagents **cannot** declare inline `mcpServers` — the field is silently ignored ([docs](https://code.claude.com/docs/en/sub-agents#scope-mcp-servers-to-a-subagent)). To give each parallel spawn its own dedicated Playwright process (true OS-level isolation, no shared cookies/localStorage/auth state between runs), the two browser-driving agents must live at **project scope**. `/qa-my-app:init` Phase 0 copies them from the plugin into the project's `.claude/agents/` directory. Commit them so the whole team shares the same browser-agent versions.

Because `qa-page-analyzer.md` and `qa-test-runner.md` physically sit in the plugin's `plugin/agents/` directory (so `init` can read them via `${CLAUDE_PLUGIN_ROOT}`; for `per-role` logins `init` also writes `qa-page-analyzer-<slug>` / `qa-test-runner-<slug>` copies whose Playwright process loads that role's saved `--storage-state` file), they would otherwise be auto-discovered and registered as plugin agents `qa-my-app:qa-page-analyzer` / `qa-my-app:qa-test-runner` — with `mcpServers` stripped, i.e. no browser, plus duplicate always-on context cost. To prevent that, `plugin.json` declares an explicit `agents` allowlist containing **only** the four true plugin subagents. The default `agents/` scan is then skipped; the two browser files are treated purely as copy-templates. Pointing the allowlist into the default folder raises no `/doctor` warning ([path-behavior rules](https://code.claude.com/docs/en/plugins-reference#path-behavior-rules)).

## Why two parallelism knobs (not one)

- `parallel_agents` — analyzer concurrency during `init`/`scan`/`sync`. Each agent spawns a real browser; the practical ceiling is whatever the dev server can serve concurrently.
- `parallel_test_authors` — pure markdown generation, no browser. Safe to keep high.
- `parallel_test_runners` — runner concurrency during `run-all`. Same browser-process cost as analyzers; the dev server's request capacity is the practical ceiling.

## Why the supervisor lives in the skill layer

Subagents cannot spawn other subagents (per Claude docs). The `run-all` parallel orchestrator therefore lives in the **skill** (main session), which fans work out to N `qa-test-runner` subagents in batches, awaits each batch, verifies each `result.md` against the schema **and against its screenshot evidence (the vision spot-check)**, retries failed verifications once, and then writes the cross-task `summary.md`.
