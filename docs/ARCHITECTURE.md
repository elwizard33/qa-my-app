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
      JA[journey-author<br/>multi-page journeys]
      RD --> PA --> TA
      PA --> JA
    end

    bootstrap --> Catalog[(QA-tests/<br/>catalog.json + catalog.md<br/>routes/*.md<br/>tasks/T*.md<br/>journeys/J*.md<br/>.qa-catalog/baseline.json)]

    Catalog --> Execute["/qa-my-app:run-all  ·  execute"]

    Execute --> Runners[test-runner ×N<br/>parallel, isolated browser each<br/>writes result.md + screenshots]

    Runners --> Results[(QA-tests/results/runs/&lt;runId&gt;/<br/>run.json · task-queue.json<br/>report.md · summary.md<br/>&lt;taskId&gt;/result.md + screenshots)]

    Results --> History[(QA-tests/results/<br/>history.json · latest.json<br/>by-task/*/latest.json)]
```

## Component responsibilities

| Layer | Component | Source | Responsibility |
|---|---|---|---|
| Skill | `/qa-my-app:init` | [skills/init/SKILL.md](../plugin/skills/init/SKILL.md) | First-time bootstrap orchestrator; runs in the user's main session, fans work to subagents in phases. |
| Skill | `/qa-my-app:sync` | [skills/sync/SKILL.md](../plugin/skills/sync/SKILL.md) | Incremental reconciler — only re-analyses routes whose source changed since the recorded git baseline. |
| Skill | `/qa-my-app:status` | [skills/status/SKILL.md](../plugin/skills/status/SKILL.md) | Read-only health + inventory snapshot: browser-agent install state, catalog framework/route/task counts, configured issue trackers, drift vs. source, and the last run's pass/fail/blocked totals. |
| Skill | `/qa-my-app:scan` | [skills/scan/SKILL.md](../plugin/skills/scan/SKILL.md) | Force full rescan (backs up `tasks/` first). |
| Skill | `/qa-my-app:run` | [skills/run/SKILL.md](../plugin/skills/run/SKILL.md) | Execute a single task end-to-end. |
| Skill | `/qa-my-app:run-all` | [skills/run-all/SKILL.md](../plugin/skills/run-all/SKILL.md) | Execute many tasks in parallel, supervisor loop with verification + retry. |
| Skill | `/qa-my-app:verify` | [skills/verify/SKILL.md](../plugin/skills/verify/SKILL.md) | Change/ticket-scoped inner loop: resolves scope from the conversation + uncommitted diff (default), a branch/PR range, a route, or a connected tracker's acceptance criteria; re-authors the affected tasks and runs them, reporting pass/fail per acceptance criterion. |
| Subagent (plugin) | `qa-my-app:route-discoverer` | [agents/route-discoverer.md](../plugin/agents/route-discoverer.md) | Walks the source tree, returns rich JSON per route. |
| Subagent (plugin) | `qa-my-app:test-author` | [agents/test-author.md](../plugin/agents/test-author.md) | Converts each Page Analysis JSON into one or more `T*.md` task files. |
| Subagent (plugin) | `qa-my-app:journey-author` | [agents/journey-author.md](../plugin/agents/journey-author.md) | Reads every page analysis, proposes multi-page user journeys and writes the confirmed ones to `QA-tests/journeys/J*.md`. Owns the journey template; never drives a browser. |
| Subagent (plugin) | `qa-my-app:catalog-reconciler` | [agents/catalog-reconciler.md](../plugin/agents/catalog-reconciler.md) | Pure planner — turns a drift report into an add/update/delete plan. |
| Subagent (**project**) | `qa-page-analyzer` | template in [skills/init/browser-agents.md](../plugin/skills/init/browser-agents.md) | Drives one route in an isolated Playwright process. Written to `.claude/agents/` by `init` Phase 0 (and `sync`) because plugin-shipped agents can't declare inline `mcpServers`. |
| Subagent (**project**) | `qa-test-runner` | template in [skills/init/browser-agents.md](../plugin/skills/init/browser-agents.md) | Executes one task end-to-end → `result.md` + screenshots. Same project-scope reasoning as the analyzer. |
| Procedure | Detect the stack | [skills/init/detect-stack.md](../plugin/skills/init/detect-stack.md) | Detects framework, languages, package manager, build tool, UI libs, validators, etc. Read by `init`, `scan` and `sync`. |
| Procedure | Resolve the login map | [skills/init/login-map.md](../plugin/skills/init/login-map.md) | Read-only check of the per-role login map. Reads the gitignored `QA-tests/.qa-catalog/auth.local.json`, reports per role whether its saved Playwright storage-state file exists (with a file-name search) and which browser-agent slug serves it. Handles no secrets and never reads a saved login. Read by the shared dispatch block and `init`. |
| Procedure | Record the baseline and report drift | [skills/sync/drift.md](../plugin/skills/sync/drift.md) | Records the git commit the catalog was built at in `.qa-catalog/baseline.json`; reports stale, removed and added routes by comparing the working tree with it. The baseline lists exactly the catalog's route source files. Added routes are found only when `sync` passes the stack's route-file patterns. Read by `sync`, `status` and `run-all` (drift report); `init`, `scan` and `sync` record the baseline. |
| Procedure | Resolve what a change affects | [skills/verify/change-scope.md](../plugin/skills/verify/change-scope.md) | Maps changed source files (working tree default; staged, branch, or an explicit list) onto `catalog.routes[].sourceFile`/`layoutChain` → the routes, tasks and journeys `/qa-my-app:verify` should re-author and run. |
| Procedure | Run tag | [skills/run/run-tag.md](../plugin/skills/run/run-tag.md) | Builds the run tag (`QA-MMDD-HHMMSS-<seq3><attempt>`, fixed length) for one dispatched item from the run id, its position in the work list (1-999) and the attempt (1-9). |
| Procedure | Check a result | [skills/run/result-check.md](../plugin/skills/run/result-check.md) | Schema gate on `result.md` before the runner's output enters the run: blocking `issues` and non-blocking `warnings`. |
| Procedure | Run records | [skills/run/run-records.md](../plugin/skills/run/run-records.md) | Appends a run to `history.json`, `latest.json` and the per-task `by-task/*/latest.json` pointers, and writes the Markdown `report.md` for the run. |
| MCP | `playwright` | agent frontmatter | Declared **inline** on the project-scope browser agents (stdio, `npx @playwright/mcp@0.0.78`) so each parallel spawn gets its own dedicated process. The plugin ships no `.mcp.json`: a session-level server would load the browser tool descriptions into every main conversation for no benefit, since all browser work happens inside subagents. |

## Catalog model

QA My App separates **understanding the app** from **running the tests** via a persistent, in-repo `QA-tests/` directory:

- `catalog.json` — single source of truth. Includes `stack` (framework + libs descriptor) + `integrations` (which issue tracker is wired) + per-route metadata.
- `catalog.md` — human-readable mirror sorted by route.
- `routes/<route-slug>.md` — raw Page Analysis JSON per route (element inventory).
- `tasks/T<NN>-<route-slug>-<flow-slug>.md` — one task per significant user flow, enforced template.
- `journeys/J<NN>-<slug>.md` — one multi-page user journey per file; listed under the `journeys` key of `catalog.json`.
- `.qa-catalog/baseline.json` — the git commit the catalog was built at, plus the source files it covers. Drives drift detection.

Because tasks are uniform in shape, the orchestrator can fan them out across N runners with zero coordination overhead. Same input → same plan → same outputs → diff across commits.

## Journeys

A journey is a test unit that spans pages and runs in one browser session.

- **Authoring.** `/qa-my-app:init` Phase 4.5 spawns `journey-author` once in propose mode with every page analysis, shows the ranked proposals, asks once, then spawns it again in write mode for the confirmed ones. `scan` moves old journeys into its backup folder and starts again at J01; `sync` rewrites journeys on rescanned routes, deletes those whose route is gone, proposes new ones only for new routes within the remaining `max_journeys` (appending them to the catalog), and proposes once for a catalog with no `journeys` key; `verify` rewrites the journeys a change touches and never proposes.
- **Execution.** `run-all` works in two waves: page tasks first, then journeys, so a page task cannot delete a record a journey is using. The runner follows **Journey mode** in `qa-test-runner.md`: stages in order, no browser reset, a stage whose dependency failed is BLOCKED, later stages reach their page by clicking.
- **Vision spot-check.** The journey image set is defined in the Spot-check contract in `result-reviewer.md`: each FAIL stage, each attempted stage that ended BLOCKED, the last attempted stage and Cleanup when it was attempted. A stage BLOCKED without being attempted (a failed dependency, missing Run data, an unusable run tag) has no screenshot and is never a mismatch.
- **Run tags.** The orchestrator builds the tag by the rule in `run-tag.md` for each dispatched item (a fresh attempt gets a fresh tag; earlier tags go to the runner as `previousRunTags`) and every record the run creates carries the tag.
- **Cleanup and leftovers.** The final Cleanup stage always runs and deletes only records carrying the run tag, through the app's own delete. Records that remain are listed under `## Leftover data` in the result (the result check reads `kind` and `leftovers` from it); a journey that never returned a valid result is listed under **Possible leftover data** in `summary.md`.

## Drift detection (no hooks)

The plugin ships no hooks and no scripts. Drift is worked out on demand from a git baseline, by the procedure in `skills/sync/drift.md`: `/qa-my-app:status` reports drift, `/qa-my-app:sync` re-analyses only the routes that drifted, and `run-all`'s `changed` filter uses it. `sync` also looks for new route files that match the stack's route patterns. A catalog without a baseline reports drift as unknown and `sync` offers to record one; a project without git has drift detection off (use `/qa-my-app:scan` to refresh). Run ids and timestamps come from a `date -u` command the user approves.

## Why two project-scope agents

Plugin-shipped subagents **cannot** declare inline `mcpServers` — the field is silently ignored ([docs](https://code.claude.com/docs/en/sub-agents#scope-mcp-servers-to-a-subagent)). To give each parallel spawn its own dedicated Playwright process (true OS-level isolation, no shared cookies/localStorage/auth state between runs), the two browser-driving agents must live at **project scope**. `/qa-my-app:init` Phase 0 (and `/qa-my-app:sync`) writes them into the project's `.claude/agents/` directory from the templates in `skills/init/browser-agents.md`. Commit them so the whole team shares the same browser-agent versions.

The two templates are kept in `skills/init/browser-agents.md` (not in `plugin/agents/`), as code blocks, so they are never auto-discovered and registered as plugin agents `qa-my-app:qa-page-analyzer` / `qa-my-app:qa-test-runner` — with `mcpServers` stripped, i.e. no browser, plus duplicate always-on context cost. For `per-role` logins `init` also writes `qa-page-analyzer-<slug>` / `qa-test-runner-<slug>` copies whose Playwright process loads that role's saved `--storage-state` file. `plugin.json` additionally declares an explicit `agents` allowlist containing **only** the five true plugin subagents ([path-behavior rules](https://code.claude.com/docs/en/plugins-reference#path-behavior-rules)).

## Why two parallelism knobs (not one)

- `parallel_agents` — analyzer concurrency during `init`/`scan`/`sync`. Each agent spawns a real browser; the practical ceiling is whatever the dev server can serve concurrently.
- `parallel_test_authors` — pure markdown generation, no browser. Safe to keep high.
- `parallel_test_runners` — runner concurrency during `run-all`. Same browser-process cost as analyzers; the dev server's request capacity is the practical ceiling.

## Why the supervisor lives in the skill layer

Subagents cannot spawn other subagents (per Claude docs). The `run-all` parallel orchestrator therefore lives in the **skill** (main session), which fans work out to N `qa-test-runner` subagents in batches, awaits each batch, verifies each `result.md` against the schema **and against its screenshot evidence (the vision spot-check)**, retries failed verifications once, and then writes the cross-task `summary.md`.
