---
description: Verify the work in flight — test only what changed. Resolves scope from this conversation + uncommitted git diff (default), a branch/PR range, an explicit path/route, or a connected issue tracker's acceptance criteria (e.g. /qa-my-app:verify PROJ-123). Re-authors the affected tasks so their happy paths fill forms with real data and submit, runs them in a real browser, and reports pass/fail per acceptance criterion. The fast inner-loop counterpart to the full-suite /qa-my-app:run-all.
when_to_use: Use right after making a change to confirm it works, to test a specific page or ticket end-to-end, or to verify a PR before pushing. Trigger phrases include "verify this", "test what I changed", "does my change work", "verify the ticket", "test this page now", "check my PR", "verify PROJ-123", and "test the form I just built".
argument-hint: "[ticket-id | route | path | --branch [base] | --staged]"
allowed-tools: Read, Grep, Glob
---

# /qa-my-app:verify — Test what changed (or what a ticket asks for)

## Gather context first
1. **Catalog present** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.
2. **Change scope** — if the catalog is present, Read `${CLAUDE_PLUGIN_ROOT}/skills/verify/change-scope.md` and follow it with the **default** source (everything dirty against `HEAD`); keep its JSON as `Change scope`. If the catalog is absent, use `{"error":"no-catalog"}`.
3. **Current branch** — run `git rev-parse --abbrev-ref HEAD` with Bash.
4. **Connected MCP servers** — run `claude mcp list` with Bash. If it fails, treat the list as empty.
5. **Filter argument** — `$ARGUMENTS`.

## Runtime settings
| Setting | Value |
|---|---|
| Dev URL | `${user_config.dev_url}` |
| Parallel test runners | `${user_config.parallel_test_runners}` |
| Browser engine | `${user_config.browser_engine}` |
| Browser channel / headless | `${user_config.browser_channel}` / `${user_config.browser_headless}` |
| Settle ms | `${user_config.settle_ms}` |
| Auth mode | `${user_config.auth_mode}` |
| Task depth | `${user_config.task_depth}` |
| Max user journeys | `${user_config.max_journeys}` |

---

## Instructions

If `Catalog present` is `NO`, stop and tell the user to run `/qa-my-app:init` first.

**Browser-agent pre-check.** Always run this pre-check first, even when the change scope is small or empty — it is how this skill repairs missing or deleted browser agents. Each step only creates what is missing — never overwrite an existing file:
1. If `.claude/agents/qa-page-analyzer.md` or `.claude/agents/qa-test-runner.md` is missing, Read `${CLAUDE_PLUGIN_ROOT}/skills/init/browser-agents.md`; for each missing file take the content inside the matching section's code block (without the fence lines) as the template and write it to that section's "Write to" path. To each file you just created, apply `/qa-my-app:init` Phase 0's `${user_config.browser_engine}` `mcpServers` block and, if `${user_config.auth_mode}` is `storage-state`, its **Saved login for `storage-state` mode** paragraph.
2. If `${user_config.auth_mode}` is `per-role`, run `/qa-my-app:init` Phase 0.5 steps 1–5, whether or not the base files existed: they create the login map and the gitignore lines only if missing, then write every missing `qa-page-analyzer-<slug>` / `qa-test-runner-<slug>` pair with its `--storage-state` args.

When spawning `test-author`, use the plugin-namespaced name (`qa-my-app:test-author`). Browser agents use the project-level names (`qa-page-analyzer`, `qa-test-runner`). Claude Code may ask the user to approve each spawn.

**Pick the browser agent for each spawn.** QA My App never logs in and never handles a password: a protected role's browser starts already signed in from a saved Playwright storage-state file. `<base>` is `qa-page-analyzer` for a route analysis and `qa-test-runner` for a task or journey. `<slug>` is the role's `slug` from the login map; without one, the role name lowercased with every run of other characters than a–z and 0–9 replaced by a single `-`, leading and trailing `-` stripped, and `role` when nothing is left.
1. **Role.** For a task or journey: its `Required role` field (default `${user_config.default_role}`, then `anonymous`). For a route analysis: the first entry of the route's `rolesAllowed` if it is non-empty, `${user_config.default_role}` if it is `[]`, `anonymous` if it is `null` or absent.
2. **Anonymous role** → `<base>`, `loginState` `"none"`.
3. **`${user_config.browser_engine}` is `chrome-devtools`** (role not anonymous) → **Fallback** with note `logged-in testing needs browser_engine: playwright` and `DEF-needs-playwright-<slug>`.
4. **`${user_config.auth_mode}` is `per-role`.** Read `${CLAUDE_PLUGIN_ROOT}/skills/init/login-map.md` and follow it once for this skill run; keep its JSON and look the role up in its `roles`. No entry, or `authMode` `none` → `<base>`, `loginState` `"none"`. A `storage-state` entry:
   - `resolved: false` → **Fallback** with the entry's `reason` as the note and `DEF-no-login-state-<slug>`. Never spawn a per-role agent whose login file is missing or whose name collides.
   - `.claude/agents/<base>-<slug>.md` is missing, or its frontmatter `args:` line has no quoted `"--storage-state"` entry (Grep the agent file for `args:.*"--storage-state"` — a mention in the body prose does not count; never open the storage-state file) → **Fallback** with note `no browser agent for role <role> — run /qa-my-app:sync` and `DEF-missing-role-agent-<slug>`.
   - Otherwise → `<base>-<slug>`, `loginState` `"storage-state"`.
5. **`${user_config.auth_mode}` is `storage-state`.** Grep `.claude/agents/<base>.md` for `args:.*"--storage-state"` (the quoted entry on its frontmatter `args:` line, not a mention in the body prose). Found → `<base>`, `loginState` `"storage-state"`. Not found → **Fallback** with note `browser agent predates saved logins — delete .claude/agents/qa-page-analyzer.md and qa-test-runner.md, then run /qa-my-app:sync (and make sure auth_storage_state_path is set)` and `DEF-missing-role-agent-<slug>`.
6. **Any other `auth_mode`** (`none` or empty) → `<base>`, `loginState` `"none"`.

**Fallback.** Tell the user each distinct note once.
- Route analysis: spawn `<base>` with `loginState` `"none"` and `settings.authNote` set to the note.
- Task or journey: do not spawn a runner — it is BLOCKED. Write its `<runDir>/result.md` yourself (create the folder if needed), then check it by following `${CLAUDE_PLUGIN_ROOT}/skills/run/result-check.md`; it must return `valid: true`. Record the task like any verified task, with no runner spawn, no retry and no vision check (it has no screenshots):
  ```markdown
  # <taskId>: not run — Result

  | Field | Value |
  |---|---|
  | Result | BLOCKED |
  | Task file | <taskFile> |
  | Route | <route> |
  | Date (UTC) | <ISO-8601> |
  | Run id | <runId> |
  | Duration (s) | 0 |
  | Role | <role> |
  | Screenshots | 0 |
  | Console errors | 0 |
  | Network failures | 0 |

  ## Summary
  Not run: <note>

  ## Test Case Results

  ### TC-01: not run — BLOCKED
  - <note>

  ## Defects Found
  - <DEF id>: <note>
  ```
Never read a storage-state file, never print one, and never put a username or password in a payload.

### Phase 0 — Resolve scope + acceptance criteria

Interpret `$ARGUMENTS`:

- **Empty (default)** → scope = **this conversation + uncommitted working tree**. Take the `affectedRoutes` from the `Change scope` context block above. ALSO scan the current conversation for routes/pages we just created or edited and union them in (match by route path or `sourceFile` against `catalog.json`). This is the "I just built this, check it" path.
- **An issue/ticket id** (matches `[A-Z]+-\d+` like `PROJ-123`, or a numeric `#123`) → treat as a ticket:
  1. If a Jira/GitHub/Azure DevOps MCP is connected (see `Connected MCP servers`), fetch the ticket and extract its **acceptance criteria** and any route/page names it references. Hold the criteria as `acceptanceCriteria` (a string list).
  2. Map referenced pages → catalog routes. If the ticket doesn't name pages, fall back to the working-tree change scope and attach the criteria to those routes.
  3. If no tracker MCP is connected, tell the user how to connect one (`/qa-my-app:init` Phase 1 prints the commands) and fall back to change-scope for this run.
- **`--branch [base]`** → follow `${CLAUDE_PLUGIN_ROOT}/skills/verify/change-scope.md` with the **branch** source and `<base>`; scope = everything different from `<base>` (default: repo main). The "verify my whole PR" path.
- **`--staged`** → follow the change-scope procedure with the **staged** source; only staged files.
- **A route path** (starts with `/`) → exactly that route's tasks.
- **A file path** → follow the change-scope procedure with the **files** source `<path>`; the routes that file backs.

If scope resolution yields **no routes**, say so plainly and stop (offer `/qa-my-app:run-all` for a full run) — unless `affectedJourneys` is non-empty and `${user_config.max_journeys}` is greater than `0` (a changed file that only a journey lists): then skip Phase 1 steps 1–2 and continue with just those journeys (rewrite them in Phase 1 step 3, then run them). If the change-scope result reports `unmatched` files that look like UI source, mention them — they may be new routes the catalog hasn't seen, in which case suggest `/qa-my-app:sync` first.

Print the resolved scope back to the user before doing work: the routes, their existing tasks, and (if any) the acceptance criteria. Also list the journeys in scope (when `${user_config.max_journeys}` is `0`, journeys are disabled: list none and collect only task ids): `affectedJourneys` from the change-scope result, plus any journey whose `routes` include a route you added from the conversation or the ticket.

### Phase 1 — Refresh the affected tasks

For each affected route, the underlying page may have changed, so re-derive its tasks rather than trusting stale ones:

1. Spawn `qa-page-analyzer` (one per route, batched up to `${user_config.parallel_agents}`) — or its per-role copy, per the dispatch block — with the standard analysis payload (same shape as `/qa-my-app:init` Phase 3).
2. Spawn `qa-my-app:test-author` for each analysis, passing the normal `settings` PLUS:
   ```json
   {
     "acceptanceCriteria": ["<criterion 1>", "<criterion 2>"],
     "changedSummary": "<one-line description of what changed, from the diff/conversation>"
   }
   ```
   Omit `acceptanceCriteria` when there's no ticket. The author overwrites the route's `QA-tests/tasks/T*.md` files with happy paths that **fill forms with the sample data and submit**, validation matrices, and (when criteria were supplied) an `## Acceptance criteria` block.

3. **Journeys in scope** (skip when there are none or `${user_config.max_journeys}` is `0`): spawn `qa-my-app:journey-author` once with `"mode": "write"`, the catalog, every `QA-tests/routes/*.md` analysis, an empty `"journeys"` list, `"rewrite"` set to the in-scope journey ids, and the same `acceptanceCriteria` / `changedSummary` you gave `test-author`. Update their catalog entries with what it returns. It may return `{ "slug", "skipped": "<reason>" }` for a journey: do not run that journey, tell the user the reason, and leave its catalog entry unchanged. Verify **never proposes new journeys** and never asks the journey question — new journeys come from `/qa-my-app:init`, `/qa-my-app:scan` and `/qa-my-app:sync`.

Collect the final list of task ids and journey ids to run (when `${user_config.max_journeys}` is `0`, only task ids: no journey rewrite, no journey run).

### Phase 2 — Run them

Reuse the `/qa-my-app:run-all` dispatch/verify loop, scoped to just the collected task and journey ids:

1. **Clock.** Run `date -u +%Y-%m-%dT%H:%M:%SZ` with Bash (on its own, nothing else on the line) and use its output as `startedAt`; `runId` is that value with the colons replaced by hyphens (shape `YYYY-MM-DDTHH-MM-SSZ`); `runRoot = QA-tests/results/runs/<runId>`. Wherever the run-all phases say "the current time", run the same command again. Only if the command is refused or fails, fall back as `run/run-records.md` describes; never invent a time.
2. **Work list.** Build `tasks = [{ taskId, taskFile, route, kind, seq, status, attempt, runTags: [] }]`: the page tasks first (`kind: "task"`), then the journeys (`kind: "journey"`, `taskFile` = the catalog entry's `file`, `route` = its first route). `seq` is the item's 1-based position in this list and never changes; `status` starts `"pending"` and `attempt` starts `0`. Never reuse a `seq` or a run tag across items. If the list has more than 999 items, stop and ask the user to narrow the scope. The run folder and each item's subfolder are created when their first file is written (the Write tool creates missing folders; do not run mkdir).
3. Write `<runRoot>/run.json` (include `"filter": "<resolved scope>"` and, if present, `"acceptanceCriteria": [...]`), and write `<runRoot>/task-queue.json` from the work list exactly as `/qa-my-app:run-all` Phase 1 does; keep it current after every state transition.
4. Dispatch runners exactly as `/qa-my-app:run-all` Phase 2 does — page tasks first, then journeys, in parallel batches of `${user_config.parallel_test_runners}` within each wave. For every dispatch, set `attempt += 1`, read `${CLAUDE_PLUGIN_ROOT}/skills/run/run-tag.md` and follow it with `runId` `<runId>`, the item's own `seq` and `attempt` `<attempt>`, append the tag to its `runTags`, and pass `"runTag"`, `"runTagLower"` and `previousRunTags` (`[]` on a first attempt, otherwise only the real tags from that item's earlier attempts). The browser agent and `loginState` are chosen per item by the dispatch block; an item the block BLOCKED gets the block's minimal `result.md` instead of a runner and skips steps 5–6. Each runner fills and submits the forms for real and writes `result.md` with embedded screenshots and — when the task carries acceptance criteria — the `## Acceptance criteria` results table.
5. Verify each result by following `${CLAUDE_PLUGIN_ROOT}/skills/run/result-check.md` for `<runRoot>/<taskId>` (trust its `valid`/`issues`; keep its `warnings` for step 6); one retry on verification failure.
6. **Vision spot-check** every verified result per the **Spot-check contract** in [`agents/result-reviewer.md`](../../agents/result-reviewer.md): `Read` the screenshots referenced by FAIL/BLOCKED TCs, plus the last embedded screenshot of each PASS task (and the first one when step 5 returned `warnings`), and compare each image to its claim in `result.md`. For a journey (`| Kind | journey |`), use the contract's journey image set: each FAIL stage's screenshots, each attempted stage that ended BLOCKED, the last attempted stage's, and the Cleanup stage's when the file has one and it was attempted — a stage BLOCKED but not attempted (`depends on TC-NN`, missing Run data, an unusable run tag) and a result BLOCKED before any stage need no image and are never a mismatch. Review directly when the batch's image set is ≤ 12 images; above that, fan out `Agent(qa-my-app:result-reviewer)` in batches of `${user_config.parallel_test_runners}`. A `mismatch` counts as a verification failure — the same one-retry path as step 5, then re-verify + re-check.
7. After every state transition, follow *Write the run report* in `${CLAUDE_PLUGIN_ROOT}/skills/run/run-records.md` so `report.md` shows the new state.

### Phase 3 — Report

Write `<runRoot>/summary.md` as `/qa-my-app:run-all` does (including its **Possible leftover data** section when it applies), then read `${CLAUDE_PLUGIN_ROOT}/skills/run/run-records.md` and follow, in order, *Append the run to the index* and *Write the run report* for `<runRoot>`.

Print a compact console summary led by the **verdict against the change/ticket**:

```
QA verify  <runId>
  scope:    <conversation+working tree | branch vs main | PROJ-123 | /route>
  routes:   <list>
  tasks:    <N>   journeys: <J>   pass: <X>   fail: <Y>   blocked: <Z>
  criteria: <P/Q acceptance criteria verified>   (omit if none)
  report:   QA-tests/results/runs/<runId>/report.md
  defects:  <DEF-* ids, or "none">
```

If any acceptance criterion is unverified or any task failed, list those first — that's the answer to "does my change work?".

## Style rules
- The skill never drives the browser itself — analysis and execution go through the subagents.
- Always re-author affected tasks before running; a change-scoped verify must reflect the current page, not a stale task.
- Never edit historical runs. `QA-tests/tasks/*.md` are rewritten only in Phase 1, never during the run.
- Never ask for, accept or print a password; logged-in testing uses saved logins only.
