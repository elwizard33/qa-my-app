---
description: Re-scan only the routes whose source files changed since the last catalog generation, then patch QA-tests/catalog.json with adds/updates/removes. Run after pulling changes, before committing, or when /qa-my-app:status reports drift. Idempotent. Honors plugin user-config for parallelism, auth, and task depth.
disable-model-invocation: true
allowed-tools: Read, Grep, Glob
---

# /qa-my-app:sync — Reconcile catalog with current code

## Gather context first
1. **Catalog present** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.
2. **Framework** — Read `${CLAUDE_PLUGIN_ROOT}/skills/init/detect-stack.md` and follow it; keep the JSON descriptor it outputs.
3. **Drift report** — Read `${CLAUDE_PLUGIN_ROOT}/skills/sync/drift.md` and follow its "Drift report" section, passing `routeGlobs` (the descriptor's `routeGlobs`) and `excludeGlobs` (`${user_config.exclude_globs}`); keep the JSON it outputs (it is `{"error":"no-catalog"}` when there is no catalog). Its `added` lists new route files.

## Runtime settings
| Setting | Value |
|---|---|
| Parallel page-analyzer agents | `${user_config.parallel_agents}` |
| Parallel test-author agents | `${user_config.parallel_test_authors}` |
| Browser engine | `${user_config.browser_engine}` |
| Browser channel / headless | `${user_config.browser_channel}` / `${user_config.browser_headless}` |
| Auth mode | `${user_config.auth_mode}` |
| Task depth | `${user_config.task_depth}` |
| Max user journeys | `${user_config.max_journeys}` |

## Instructions

If `Catalog present` is `NO`, **stop** and tell the user to run `/qa-my-app:init` first. Check this before the pre-check below, so a project without a catalog is left untouched for init.

**Browser-agent pre-check.** Always run this pre-check first, even when there is no drift — it is how this skill repairs missing or deleted browser agents. Each step only creates what is missing — never overwrite an existing file:
1. If `.claude/agents/qa-page-analyzer.md` or `.claude/agents/qa-test-runner.md` is missing, Read `${CLAUDE_PLUGIN_ROOT}/skills/init/browser-agents.md`; for each missing file take the content inside the matching section's code block (without the fence lines) as the template and write it to that section's "Write to" path. To each file you just created, apply `/qa-my-app:init` Phase 0's `${user_config.browser_engine}` `mcpServers` block and, if `${user_config.auth_mode}` is `storage-state`, its **Saved login for `storage-state` mode** paragraph.
2. If `${user_config.auth_mode}` is `per-role`, run `/qa-my-app:init` Phase 0.5 steps 1–5, whether or not the base files existed: they create the login map and the gitignore lines only if missing, then write every missing `qa-page-analyzer-<slug>` / `qa-test-runner-<slug>` pair with its `--storage-state` args.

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

When spawning catalog-reconciler, route-discoverer, and test-author, use the **plugin-namespaced names** (`qa-my-app:catalog-reconciler`, `qa-my-app:route-discoverer`, `qa-my-app:test-author`). When spawning browser agents, use the name the dispatch block picks (`qa-page-analyzer` or `qa-page-analyzer-<slug>`); the user is asked to approve each spawn.

The drift report JSON has this shape:
```json
{
  "baseline": "ok",
  "stale":   [{ "path": "/customers", "sourceFile": "..." }],
  "removed": [{ "path": "/legacy", "sourceFile": "..." }],
  "added":   ["app/reports/page.tsx", "..."]   // new route files; plain paths
}
```

### Phase 0.5 — No baseline
- `baseline` is `no-git`: tell the user drift detection is off because this project is not a git repository (run `/qa-my-app:scan` to refresh the catalog). Do not ask a question; continue with an empty drift report (`stale`, `removed` and `added` all empty). Phase 3.5 (journeys) still runs.
- `baseline` is `missing`: ask **one** `AskUserQuestion`: "I can't tell what changed since the catalog was built. Record the current code as the baseline (treat the catalog as current), or stop so you can run /qa-my-app:scan?" with the options "Record the baseline" and "Stop". On "Stop", stop. On "Record the baseline", Read `${CLAUDE_PLUGIN_ROOT}/skills/sync/drift.md`, follow its "Record the baseline" section with the sorted, de-duplicated `catalog.routes[].sourceFile` list, and continue with an empty drift report (`stale`, `removed` and `added` all empty).
- Any other `baseline`: skip this phase.

### Phase 1 — Reconcile
Spawn the **`catalog-reconciler`** subagent with the drift report. It returns a plan:
```json
{
  "rescan":  ["/customers"],
  "delete":  ["T07-legacy-export"],
  "discover": true
}
```

### Phase 2 — Execute plan
- If `plan.discover` (that is, `added` has files): spawn `route-discoverer` restricted to the `added` files; merge the routes it returns into the work list as new routes (they count as `+ M` routes added and as "new routes" for Phase 3.5). Files it finds no route in are ignored.
- Before the first analyzer spawn, Write `QA-tests/.qa-catalog/analyses/.gitkeep` (a single newline) so the screenshot folder exists; the Write tool creates missing folders, do not run mkdir.
- For each route in `plan.rescan` ∪ newly-discovered: spawn the browser agent the dispatch block picks, then `test-author` in parallel batches of `${user_config.parallel_agents}` and `${user_config.parallel_test_authors}` respectively, with the same settings payloads as `/qa-my-app:init`. Each `qa-page-analyzer` spawn gets its own browser process — no `contextId` needed for isolation.
- For each task in `plan.delete`: remove `QA-tests/tasks/<task>.md`. If a route is removed entirely, also remove its `QA-tests/routes/<slug>.md`.

### Phase 3 — Patch catalog
- Update `QA-tests/catalog.json` in place: bump `generatedAt` (the current UTC time: run `date -u +%Y-%m-%dT%H:%M:%SZ` with Bash, on its own, and use its output; if the command is refused or fails, keep the previous `generatedAt` rather than inventing a time), refresh `settingsSnapshot`, update `rolesAllowed`/`requiresAuth`/`guards`/`httpMethods` for rescanned items, add/remove route entries.
- Regenerate `QA-tests/catalog.md` from the JSON.
- Run "Record the baseline" (Read `${CLAUDE_PLUGIN_ROOT}/skills/sync/drift.md` and follow that section) with the sorted, de-duplicated list of every `catalog.routes[].sourceFile` after the patch.

### Phase 3.5 — Journeys
Run this after the routes and tasks part of the catalog, `QA-tests/routes/*.md` and the baseline are updated, because `journey-author` reads them. This phase runs even when the drift report is empty (a catalog with no `journeys` key still gets its one proposal). Write the top-level `journeys` array of `QA-tests/catalog.json` and the Journeys table of `catalog.md` last.
- **Delete** (when the catalog has `journeys`, whatever `${user_config.max_journeys}` is): a journey whose `routes` include a route that was removed entirely is deleted — remove its `QA-tests/journeys/<id>.md` file and its catalog entry, and report it. If the file cannot be deleted (not permitted, or the delete fails), say so; it is harmless, because only journeys listed in the catalog are ever run.
- **Rewrite** (when the catalog has `journeys` and `${user_config.max_journeys}` is greater than `0`; `0` means journeys are off, so nothing is rewritten): every other journey whose `routes` include a rescanned route is rewritten — spawn `qa-my-app:journey-author` once with `"mode": "write"`, the catalog, every `QA-tests/routes/*.md` analysis, an empty `"journeys"` list and `"rewrite"` set to those journey ids. Replace their catalog entries with what it returns. Entries with a `skipped` reason are not stored in the catalog — tell the user each one with its reason; a rewritten journey that comes back skipped is removed from the catalog and its file deleted (same rule as above if the delete fails), and reported under removed journeys.
- **Propose** (only when `${user_config.max_journeys}` is greater than `0`). Run `/qa-my-app:init` Phase 4.5 once (propose, ask once, write, record) in either of these cases:
  - **New routes were discovered** (whether or not the catalog already has journeys): pass the remaining journeys as `existingJourneys` and add `"focusRoutes": ["<new route paths>"]` to the propose payload, so only journeys that include a new route are proposed.
  - **The catalog has no `journeys` key at all** (it was written before journeys existed), even if no route changed: propose for the whole app, with no `focusRoutes` and an empty `existingJourneys`. When both cases apply, use this one.

  Pass `settings.maxJourneys` = `${user_config.max_journeys}` minus the number of journeys remaining after the delete and rewrite steps; if that is 0 or less, skip proposing. In sync, Phase 4.5's **Record** step **appends** the returned entries to the existing `journeys` array (and rows to the Journeys table) — it never replaces the journeys already there. After Propose ran, if the catalog's `journeys` key is still missing (the user chose **Skip journeys**, nothing was proposed, or every entry came back skipped), write `"journeys": []` so the question is not asked again on every sync. Existing journeys are never trimmed when the setting is lowered.

### Phase 4 — Summary
- `~ N` routes updated
- `+ M` routes added
- `- K` routes removed
- `~ X` tasks rewritten, `+ Y` new, `- Z` deleted
- `~ J` journey(s) rewritten, `+ A` new
- `- R` journey(s) removed (their route is gone)

If nothing changed (no route, task or journey change, and no journey question asked), print "Catalog is up to date." and exit.
