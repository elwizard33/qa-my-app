---
description: Run end-to-end tests for some or all pages and user journeys in this app. Asks the user which routes/tasks to cover (or accepts a filter argument), builds a persistent task-queue index for the run, dispatches batches of test-runner subagents in parallel, verifies each returned result.md against the schema and its screenshots against their claims (vision spot-check), retries verification failures once, then writes a final cross-task report. Use after a sprint, after a dependency bump, or before a release.
argument-hint: [task-filter]
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, Write, Edit, AskUserQuestion, Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" *), Bash(git diff *), Bash(git status *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/run-tag.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/render-report.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/results-index.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/verify-result.mjs" *), Bash(mkdir -p *), Bash(start *report.html*), Bash(xdg-open *report.html*), Bash(open *report.html*), Agent(qa-test-runner), Agent(qa-my-app:result-reviewer)
---

# /qa-my-app:run-all — Full-platform parallel test run

## Gather context first
1. **Catalog present** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.
2. **Task count** — Glob `QA-tests/tasks/T*.md` and count the matches.
3. **Recent runs** — Glob `QA-tests/results/runs/*/run.json`; the parent folder names are run ids that sort by time. Keep the three newest.
4. **Filter argument** — `$ARGUMENTS`.

## Runtime settings
| Setting | Value |
|---|---|
| Dev URL | `${user_config.dev_url}` |
| Parallel test runners | `${user_config.parallel_test_runners}` |
| Browser channel | `${user_config.browser_channel}` |
| Headless | `${user_config.browser_headless}` |
| Settle ms | `${user_config.settle_ms}` |
| Auth mode | `${user_config.auth_mode}` |
| Max user journeys | `${user_config.max_journeys}` |

---

## Instructions

If `Catalog present` is `NO`, stop and tell the user to run `/qa-my-app:init` first.

This skill is the **supervisor**. It owns the task queue, hands work off to `qa-test-runner` / `qa-test-runner-<slug>` (project-level, installed by `/qa-my-app:init`) subagents, verifies each returned result, and re-dispatches until the queue is empty. Subagents are stateless workers — they get a task, they execute, they write `result.md` + screenshots, they return one JSON line, they're gone. The supervisor is the only thing that knows the run as a whole.

### Phase 0 — Pick which routes / tasks to test

Read `QA-tests/catalog.json` and `QA-tests/tasks/T*.md` to build the full universe `[{taskId, taskFile, route, kind}]` — `"kind": "task"` for page tasks, `"kind": "journey"` for journeys. Journeys come from `catalog.journeys` only: one per entry, with its `id`, its `file` as `taskFile`, and its first route as `route`. A file in `QA-tests/journeys/J*.md` with no catalog entry is never run.

**Journeys off.** When `${user_config.max_journeys}` is `0`, journeys are off: the universe holds no journeys. If the filter names journeys (`journeys` or a `J…` id), tell the user journeys are off and that `/qa-my-app:run <id>` still runs one.

**If `$ARGUMENTS` is non-empty**, resolve it directly — no prompt:
- `T01,T03,J02` or `T01 T03 J02` → exactly those task and journey ids.
- `journeys` → every journey. `tasks` → every page task and no journeys.
- A route prefix (`/customers`) → every task whose catalog entry's route starts with it, and every journey whose `routes` include a route starting with it.
- `failed` → tasks and journeys whose most recent entry in `QA-tests/results/history.json` is FAIL or BLOCKED.
- `changed` → tasks whose route source is dirty per the "Drift report" in `${CLAUDE_PLUGIN_ROOT}/skills/sync/drift.md` (Read it and follow it; a route is dirty when its `sourceFile` is in `stale`; when `baseline` is `missing` or `no-git`, tell the user drift is unknown and that `changed` matches nothing), and journeys whose `routes` include such a route.

**If `$ARGUMENTS` is empty**, ask the user **one** `AskUserQuestion` with the catalog's routes as a multi-select:

> Which routes do you want to test? (uncheck any you want to skip)
>
> - [x] `/` — 2 tasks
> - [x] `/customers` — 4 tasks
> - [x] `/customers/:id` — 3 tasks
> - [x] `/orders` — 5 tasks
> - … (one row per route in catalog.json)
> - [x] Journeys — <N> user journeys   (only when the universe has journeys)
> - [ ] Re-run only failing tasks from last run
> - [ ] Re-run only tasks whose source changed

Default every route to **checked**. The Journeys row is checked by default too; unchecking it runs page tasks only. Omit the Journeys row when the universe has no journeys (none in the catalog, or journeys are off). Journeys are included whole when checked, whichever routes are selected. If the user picks one of the two bottom options, ignore the per-route selection and apply the corresponding filter instead.

Build the **work list** `tasks = [{ taskId, taskFile, route, kind, seq, status: "pending", attempt: 0, runTags: [] }]`, page tasks first and journeys after them; `seq` is the item's 1-based position in this list (it never changes during the run).

If the work list is empty, stop and tell the user nothing matched. If it has more than 999 items, stop and ask the user to narrow the filter (run tags support at most 999 items per run).

**Pick the browser agent for each spawn.** QA My App never logs in and never handles a password: a protected role's browser starts already signed in from a saved Playwright storage-state file. `<base>` is `qa-page-analyzer` for a route analysis and `qa-test-runner` for a task or journey. `<slug>` is the role's `slug` from `auth-resolve.mjs`; without one, the role name lowercased with every run of other characters than a–z and 0–9 replaced by `-`.
1. **Role.** For a task or journey: its `Required role` field (default `${user_config.default_role}`, then `anonymous`). For a route analysis: the first entry of the route's `rolesAllowed` if it is non-empty, `${user_config.default_role}` if it is `[]`, `anonymous` if it is `null` or absent.
2. **Anonymous role** → `<base>`, `loginState` `"none"`.
3. **`${user_config.browser_engine}` is `chrome-devtools`** (role not anonymous) → **Fallback** with note `logged-in testing needs browser_engine: playwright` and `DEF-needs-playwright-<slug>`.
4. **`${user_config.auth_mode}` is `per-role`.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" --json` once for this skill run and look the role up in its `roles`. No entry, or `authMode` `none` → `<base>`, `loginState` `"none"`. A `storage-state` entry:
   - `resolved: false` → **Fallback** with the entry's `reason` as the note and `DEF-no-login-state-<slug>`. Never spawn a per-role agent whose login file is missing or whose name collides.
   - `.claude/agents/<base>-<slug>.md` is missing, or its frontmatter `args:` line has no quoted `"--storage-state"` entry (Grep the agent file for `args:.*"--storage-state"` — a mention in the body prose does not count; never open the storage-state file) → **Fallback** with note `no browser agent for role <role> — run /qa-my-app:sync` and `DEF-missing-role-agent-<slug>`.
   - Otherwise → `<base>-<slug>`, `loginState` `"storage-state"`.
5. **`${user_config.auth_mode}` is `storage-state`.** Grep `.claude/agents/<base>.md` for `args:.*"--storage-state"` (the quoted entry on its frontmatter `args:` line, not a mention in the body prose). Found → `<base>`, `loginState` `"storage-state"`. Not found → **Fallback** with note `browser agent predates saved logins — delete .claude/agents/qa-page-analyzer.md and qa-test-runner.md, then run /qa-my-app:sync (and make sure auth_storage_state_path is set)` and `DEF-missing-role-agent-<slug>`.
6. **Any other `auth_mode`** (`none` or empty) → `<base>`, `loginState` `"none"`.

**Fallback.** Tell the user each distinct note once.
- Route analysis: spawn `<base>` with `loginState` `"none"` and `settings.authNote` set to the note.
- Task or journey: do not spawn a runner — it is BLOCKED. Write its `<runDir>/result.md` yourself (create the folder if needed), then run `node "${CLAUDE_PLUGIN_ROOT}/scripts/verify-result.mjs" "<runDir>"`; it must return `valid: true`. Record the task like any verified task, with no runner spawn, no retry and no vision check (it has no screenshots):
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
Run the dispatch block once here, before Phase 1, and keep the chosen agent and `loginState` per task — or, for a task the block BLOCKED, its note and DEF id. Write those tasks' `result.md` (the block's **Fallback**) once Phase 1 step 3 has created their folders, then put them into the queue as `status: "complete"` with the `parsed` fields from `verify-result.mjs` copied exactly as Phase 2 step 7 does for a verified task (`verdict: "BLOCKED"`, `attempt: 0`). They are never dispatched or retried.

### Phase 1 — Prepare run directory + task-queue index

1. `runId = <UTC ISO-8601 second precision, ':' replaced with '-'>` — e.g. `2026-05-28T14-22-11Z`.
2. `runRoot = QA-tests/results/runs/<runId>`.
3. Create `<runRoot>/` and one subfolder per task: `<runRoot>/<taskId>/`.
4. Write `<runRoot>/run.json` with run metadata (immutable for the rest of the run):
   ```json
   {
     "runId": "<runId>",
     "startedAt": "<ISO-8601>",
     "filter": "$ARGUMENTS or 'interactive'",
     "selectedRoutes": ["/customers", "/orders"],
     "settingsSnapshot": { /* the user_config values used */ },
     "taskCount": <N>
   }
   ```
5. Write `<runRoot>/task-queue.json` — **this is the persistent index that drives the loop**. Re-read and re-write it after every state transition so the run is resumable and auditable. After **every** save of `task-queue.json`, also run:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/render-report.mjs" "<runRoot>"
   ```
   This refreshes `<runRoot>/report.html` — a self-contained, auto-refreshing HTML dashboard the user can keep open in a browser tab to watch progress live (meta-refresh every 3s while the run is in flight; refresh disables itself once the run is complete).

   ```json
   {
     "runId": "<runId>",
     "updatedAt": "<ISO-8601>",
     "tasks": [
       {
         "taskId": "T01-customers-list",
         "taskFile": "QA-tests/tasks/T01-customers-list.md",
         "route": "/customers",
         "kind": "task",            // task | journey
         "seq": 1,
         "runTags": [],             // one run tag per attempt
         "status": "pending",        // pending | dispatched | verifying | complete | failed-verification
         "attempt": 0,
         "startedAt": null,
         "finishedAt": null,
         "verdict": null,            // PASS | FAIL | BLOCKED (after verification)
         "tcCount": null,
         "passCount": null,
         "failCount": null,
         "blockedCount": null,
         "screenshots": null,
         "consoleErrors": null,
         "networkFailures": null,
         "defects": [],
         "verificationIssues": []    // filled if verify-result.mjs rejected the runner's output
       }
     ]
   }
   ```
6. Render the initial dashboard so the user can open it before the first task lands:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/render-report.mjs" "<runRoot>"
   ```
   Print the absolute path to `<runRoot>/report.html` to the console so the user can open it. On Windows, you may additionally invoke `start "" "<runRoot>/report.html"` to auto-open it; on macOS, `open`; on Linux, `xdg-open`. Skip the auto-open if you're unsure of the platform.

### Phase 2 — Dispatch / verify / update loop

The loop runs in two waves, each until every item in it has `status` ∈ `{ complete, failed-verification }`:

- **Wave 1 — page tasks** (`kind: "task"`).
- **Wave 2 — journeys** (`kind: "journey"`), started only when Wave 1 is finished. A page task may click a delete button on any row; running journeys afterwards means that can never hit a record a journey is still using.

Within a wave, hold at most `${user_config.parallel_test_runners}` runners in flight. Journeys are safe alongside each other: each names its records with its own run tag and touches nothing else.

Repeat:

1. **Pick work.** Re-read `task-queue.json`. Collect the current wave's items with `status === "pending"`. If none of the current wave's items is pending and nothing is in flight: in Wave 1, move on to Wave 2 (an empty Wave 1 counts as finished); in Wave 2, exit the loop. Otherwise take up to `parallel_test_runners − inFlight` of them.

2. **Mark dispatched.** For each picked task:
   - Set `status = "dispatched"`, `attempt += 1`, `startedAt = <ISO-8601>`.
   - Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/run-tag.mjs" "<runId>" <seq> --attempt <attempt>`, append its `runTag` to the item's `runTags`.
   - Save `task-queue.json`.

3. **Hand off.** Spawn each picked item's chosen runner (`qa-test-runner` or `qa-test-runner-<slug>`), in parallel within the batch. Each spawn gets its own Playwright process — no context coordination needed. Payload:
   ```json
   {
     "taskId":    "<id>",
     "taskFile":  "<repo-relative path>",
     "runDir":    "<repo-relative runRoot>/<taskId>",
     "runId":     "<runId>",
     "devUrl":    "${user_config.dev_url}",
     "runTag":    "<this attempt's tag>",
     "runTagLower": "<this attempt's tag, lower-case>",
     "previousRunTags": [],
     "settings": {
       "browserChannel": "${user_config.browser_channel}",
       "headless":       ${user_config.browser_headless},
       "settleMs":       ${user_config.settle_ms},
       "authMode":       "${user_config.auth_mode}",
       "defaultRole":    "${user_config.default_role}",
       "role":           "<the task's Required role>",
       "loginState":     "<storage-state | none, from the dispatch block>"
     }
   }
   ```
   `previousRunTags` holds only real tags produced by `run-tag.mjs` for this item's earlier attempts (the item's `runTags` before this attempt's tag was appended). On a first attempt pass `[]` — never an empty string or a placeholder.

4. **Wait for the batch to report back.** Each runner returns one JSON line with `{ taskId, claimedResult, screenshotsClaimed }` and has written `result.md` + screenshots into `<runDir>/<taskId>/`.

5. **Verify mechanically.** For each returned task, run:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/scripts/verify-result.mjs" "<runRoot>/<taskId>"
   ```
   The script returns a single-line JSON `{ taskId, valid, issues, warnings, parsed }` (exit 0/1) and is the authority on schema validity (header fields, `PASS|FAIL|BLOCKED` verdicts, screenshot resolution, defect ids). Trust its `valid` flag and `issues` — do not re-validate `result.md` yourself. Keep `warnings` (e.g. `PASS with console errors`, identical/blank captures) — it sets the vision depth in the next step.

6. **Vision spot-check the batch.** Mechanical verification proves the files exist; it cannot prove the pixels agree with the verdict. Apply the **Spot-check contract** in [`agents/result-reviewer.md`](../../agents/result-reviewer.md):
   - Image set per verified task: every screenshot referenced by a FAIL/BLOCKED TC section; for a PASS task, its last embedded screenshot; for any task whose step-5 JSON carried `warnings`, also its first embedded screenshot. For a journey (`| Kind | journey |`), use the contract's journey image set: each FAIL stage's screenshots, each attempted stage that ended BLOCKED, the last attempted stage's, and the Cleanup stage's when the file has one and it was attempted — a stage BLOCKED but not attempted (`depends on TC-NN`, missing Run data, an unusable run tag) and a result BLOCKED before any stage need no image and are never a mismatch.
   - **≤ 12 images in the batch** → `Read` them yourself in the supervisor and compare each against the claim in `result.md` (toast text, new row, error banner, correct route — never a blank/loader/login-wall frame unless the task expects it).
   - **> 12 images** → fan out `Agent(qa-my-app:result-reviewer)` in batches up to `parallel_test_runners` with payload `{ "runRoot": "<runRoot>", "mode": "standard", "warningsByTask": {...from step 5...}, "tasks": [{ "taskId", "dir", "verdict" }] }`. Each returns one JSON line of `[{"taskId","verdict":"confirmed|mismatch","imagesReviewed":N,"mismatches":[...]}]`.
   - A `mismatch` is handled exactly like an invalid result in step 7 below — including its `vision: <file> — <note>` lines in `verificationIssues`.

7. **Update the queue:**
   - **If valid AND vision confirmed** → set `status = "complete"`, copy `parsed.{result → verdict, tcCount, passCount, failCount, blockedCount, screenshotsOnDisk → screenshots, consoleErrors, networkFailures, defects}` onto the task entry, `finishedAt = <ISO-8601>`.
   - **If invalid OR vision mismatch, AND `attempt < 2`** → set `status = "pending"`, record `verificationIssues = issues` plus any vision mismatch lines. The loop will pick it back up and re-dispatch it.
   - **If invalid OR vision mismatch, AND `attempt === 2`** → set `status = "failed-verification"`, `verdict = "BLOCKED"`, persist `verificationIssues` (mechanical + vision). The runner produced unparseable output or unconvincing evidence twice — that's a real defect and gets surfaced in the summary.
   - Save `task-queue.json` after every transition, **and immediately** re-run:
     ```bash
     node "${CLAUDE_PLUGIN_ROOT}/scripts/render-report.mjs" "<runRoot>"
     ```
     so the open browser tab picks up the new state on its next auto-refresh tick.

8. **Loop.**

### Phase 3 — Final report

Once the loop exits, derive the summary from `task-queue.json` only (single source of truth). Write `<runRoot>/summary.md` following the schema we agreed on for results — header table + per-task table + a verification-failures block:

```markdown
# QA My App run — <runId>

| Field | Value |
|---|---|
| Started (UTC) | <ISO-8601> |
| Finished (UTC) | <ISO-8601> |
| Duration | <hh:mm:ss> |
| Filter | <argument or "interactive: routes /customers,/orders"> |
| Tasks executed | <N> |
| Pass | <X> |
| Fail | <Y> |
| Blocked | <Z> |
| Failed verification | <V> |
| Total screenshots | <S> |
| Console errors | <C> |
| Network failures | <NF> |
| Parallel runners | <user_config.parallel_test_runners> |
| Browser | <channel> / headless=<bool> |

## Results
| Task | Kind | Route | Result | Attempts | Duration | Screenshots | Errors | Details |
|---|---|---|---|---|---|---|---|---|
| T01-customers-list | task | /customers | PASS    | 1 | 22s | 5 | 0 | [result](T01-customers-list/result.md) |
| T03-customers-edit | task | /customers/:id | FAIL | 1 | 41s | 8 | 1 | [result](T03-customers-edit/result.md) — DEF-bad-validation |
| T07-orders-bulk    | task | /orders        | BLOCKED (verification) | 2 | — | — | — | [result](T07-orders-bulk/result.md) — schema issues: missing TC-04 verdict |
| J01-customer-lifecycle | journey | /customers | PASS | 1 | 64s | 6 | 0 | [result](J01-customer-lifecycle/result.md) |

## Defects Found
- DEF-bad-validation — T03-customers-edit
- … (deduped across the run)

## Verification failures
- T07-orders-bulk (attempt 1): no `### TC-NN ... — PASS|FAIL|BLOCKED` headers found
- T07-orders-bulk (attempt 2): screenshot file(s) missing on disk: TC03-confirm.png
- T03-customers-edit (attempt 2): vision: TC02-submit.png shows an inline error banner but the result claims PASS

## Possible leftover data
- J02-order-refund — no valid result after 2 attempts; search the app for records containing QA-1216-142211-0041 or QA-1216-142211-0042
```

Write the **Possible leftover data** section only when a journey ended `failed-verification` or never returned a valid result: its cleanup may not have run, so list its `runTags`. Also list, per journey, anything its result reports under `## Leftover data`. Omit the section when there is nothing to list.

### Phase 4 — Append to history index + final dashboard render

Run, in order:
```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/results-index.mjs" append "<runRoot>"
node "${CLAUDE_PLUGIN_ROOT}/scripts/render-report.mjs"   "<runRoot>"
```
The first updates `QA-tests/results/history.json`, `QA-tests/results/latest.json`, and `QA-tests/results/by-task/<taskId>/latest.json`. The second writes a final, non-refreshing `<runRoot>/report.html` (with the "live" dot dimmed, auto-refresh disabled, and the total run duration in the header) so the dashboard becomes the canonical browse view for the run.

### Phase 5 — Print compact console summary

```
QA My App run-all  <runId>
  selection: <interactive routes | filter arg>
  tasks:    <N>   journeys: <J>   pass: <X>   fail: <Y>   blocked: <Z>   verif-failed: <V>
  results:  QA-tests/results/runs/<runId>/summary.md
  report:   QA-tests/results/runs/<runId>/report.html    ← open in a browser
  queue:    QA-tests/results/runs/<runId>/task-queue.json
  defects:  <list of DEF-* ids> (or "none")
```

---

## Style rules

- **The supervisor never executes a task itself.** All browser work goes through `qa-test-runner` subagents.
- **`task-queue.json` is the source of truth during the run.** Read it before every dispatch, write it after every state transition. The summary at the end is derived from it.
- **Always launch full-parallel batches up to `parallel_test_runners`.** Do NOT serialize unless the work list has exactly one task.
- **One retry on verification failure**, no retry on runner exception (that's `BLOCKED` immediately — the runner couldn't even start).
- A task is **not** "complete" until `verify-result.mjs` says so **and** the Phase 2 vision spot-check confirms the screenshots agree with the verdict. The runner's self-report is advisory, not authoritative.
- Never modify `QA-tests/tasks/*.md` or `QA-tests/journeys/*.md` during a run — those are the input contract.
- Never edit historical runs — `task-queue.json` belongs to its own run dir; `history.json` is append-only.
