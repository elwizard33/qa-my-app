---
title: Architecture
description: The full component breakdown — every procedure and agent, and why each runs where it does.
---

## High-level flow

```mermaid
flowchart TD
    Init["/qa-my-app:init"] --> RD[route-discoverer<br/>AST / grep]
    RD --> PA[page-analyzer ×N<br/>browser MCP<br/>isolated browser]
    PA --> TA[test-author ×M<br/>enforced template]
    TA --> Catalog[(QA-tests/<br/>catalog.json + tasks/T*.md<br/>+ baseline.json)]
    Catalog --> Run["/qa-my-app:run-all"]
    Run --> Runners[test-runner ×N<br/>parallel, isolated browser each]
    Runners --> Results[(results/runs/&lt;runId&gt;/<br/>run.json · report.md · summary.md<br/>&lt;taskId&gt;/result.md + screenshots)]
    Results --> History[(history.json · latest.json<br/>by-task/*/latest.json)]
```

## Component responsibilities

| Layer | Component | Responsibility |
|---|---|---|
| Skill | `/qa-my-app:init` | First-time bootstrap orchestrator; runs in the main session, fans work to subagents in phases. |
| Skill | `/qa-my-app:sync` | Incremental reconciler — only re-analyses routes whose source changed since the recorded git baseline. |
| Skill | `/qa-my-app:status` | Read-only health + inventory snapshot: browser-agent install state, catalog framework/route/task/journey counts, configured issue trackers, drift vs. source, and the last run's pass/fail/blocked totals. |
| Skill | `/qa-my-app:scan` | Force full rescan (backs up `tasks/` first). |
| Skill | `/qa-my-app:run` | Execute a single task end-to-end. |
| Skill | `/qa-my-app:run-all` | Execute many tasks in parallel, supervisor loop with verification + retry. |
| Skill | `/qa-my-app:verify` | Change/ticket-scoped inner loop: resolves scope from the conversation + uncommitted diff (default), a branch/PR range, a route, or a connected tracker's acceptance criteria; re-authors the affected tasks and runs them, reporting pass/fail per criterion. |
| Subagent (plugin) | `qa-my-app:route-discoverer` | Walks the source tree, returns rich JSON per route. |
| Subagent (plugin) | `qa-my-app:test-author` | Converts each Page Analysis JSON into one or more `T*.md` task files. |
| Subagent (plugin) | `qa-my-app:journey-author` | Reads every page analysis, proposes multi-page user journeys and writes the confirmed ones to `QA-tests/journeys/J*.md`. |
| Subagent (plugin) | `qa-my-app:catalog-reconciler` | Pure planner — turns a drift report into an add/update/delete plan. |
| Subagent (**project**) | `qa-page-analyzer` | Drives one route in an isolated browser process. Written to `.claude/agents/` by `init` Phase 0 because plugin-shipped agents can't declare inline `mcpServers`. |
| Subagent (**project**) | `qa-test-runner` | Executes one task end-to-end → `result.md` + screenshots. Same project-scope reasoning as the analyzer. |
| Procedure | Detect the stack (`skills/init/detect-stack.md`) | Detects framework, languages, package manager, build tool, UI libs, validators, etc. |
| Procedure | Resolve the login map (`skills/init/login-map.md`) | Read-only check of the per-role login map. Reads the gitignored `QA-tests/.qa-catalog/auth.local.json`, reports per role whether its saved Playwright storage-state file exists and which browser-agent slug serves it. Handles no secrets and never reads a saved login. |
| Procedure | Record the baseline and report drift (`skills/sync/drift.md`) | Records the git commit the catalog was built at in `.qa-catalog/baseline.json`; reports stale and removed routes, and (for `sync`) new route files, by comparing the working tree with it. |
| Procedure | Resolve what a change affects (`skills/verify/change-scope.md`) | Maps changed source files (working tree default; staged, branch, or an explicit list) onto `catalog.routes[].sourceFile`/`layoutChain` → the routes, tasks and journeys `/qa-my-app:verify` should re-author and run. |
| Procedure | Run tag (`skills/run/run-tag.md`) | Builds the fixed-length run tag (`QA-MMDD-HHMMSS-<seq3><attempt>`) for one dispatched item, so every record a run creates is findable and a journey's cleanup removes only its own. |
| Procedure | Check a result (`skills/run/result-check.md`) | Schema gate on `result.md` before the runner's output enters the run. |
| Procedure | Run records (`skills/run/run-records.md`) | Maintains `history.json`, `latest.json` and per-task pointers, and writes the Markdown `report.md`. |
| Skill body | `/qa-my-app:status` | The status skill itself gathers the inventory: browser-agent install state, route/task counts, integrations, last-run totals, and warnings (v1 agent files, agents without a saved login, a leftover Browserbase block, an invalid login map). Prints JSON on request. |
| MCP | `playwright` | Declared **inline** on the project-scope browser agents so each parallel spawn gets its own dedicated process. The plugin ships no `.mcp.json` — a session-level server would load browser tool descriptions into every main conversation for no benefit. |

## Why two project-scope agents

Plugin-shipped subagents **cannot** declare inline `mcpServers` — the field is silently ignored ([docs](https://code.claude.com/docs/en/sub-agents#scope-mcp-servers-to-a-subagent)). To give each parallel spawn its own dedicated browser process (true OS-level isolation, no shared cookies/localStorage/auth state), the two browser-driving agents must live at **project scope**. `/qa-my-app:init` Phase 0 (and `/qa-my-app:sync`) writes them into `.claude/agents/` from the templates in `skills/init/browser-agents.md`.

Because they physically sit in the plugin's `agents/` directory, they would otherwise be auto-registered as plugin agents with `mcpServers` stripped (no browser, plus duplicate context cost). To prevent that, `plugin.json` declares an explicit `agents` allowlist containing **only** the five true plugin subagents.

## Why the supervisor lives in the skill layer

Subagents cannot spawn other subagents (per Claude docs). The `run-all` orchestrator therefore lives in the **skill** (main session), which fans work out to N `qa-test-runner` subagents in batches, awaits each batch, verifies each `result.md`, retries failed verifications once, and writes the cross-task `summary.md`.
