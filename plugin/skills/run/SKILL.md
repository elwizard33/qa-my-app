---
description: Execute a single QA task or user journey end-to-end via the qa-test-runner subagent (project-level, installed by /qa-my-app:init). Writes a date-stamped result.md with per-TC pass/fail, embedded screenshots, console errors, and network failures, verifies it mechanically (verify-result.mjs) and against its screenshot evidence (vision spot-check), then appends to QA-tests/results/history.json. Argument is the task or journey id (e.g. T03, T03-customers-create, or J01).
argument-hint: <task-or-journey-id>
disable-model-invocation: true
allowed-tools: Read, Grep, Glob, Write, Edit, Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/run-tag.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/render-report.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/results-index.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/verify-result.mjs" *), Bash(mkdir -p *), Bash(start *report.html*), Bash(xdg-open *report.html*), Bash(open *report.html*), Agent(qa-test-runner), Agent(qa-my-app:result-reviewer)
---

# /qa-my-app:run — Execute one task

## Gather context first
1. **Task id** — `$ARGUMENTS`.
2. **Task file** — Glob `QA-tests/tasks/$ARGUMENTS*.md` and take the first match in sorted order (kind `task`). If nothing matches, read `QA-tests/catalog.json` and resolve the id against `catalog.journeys`: the first entry, in id order, whose `id` starts with `$ARGUMENTS`; its `file` (under `QA-tests/journeys/`) is the journey file (kind `journey`). A journey file with no catalog entry is never run. No match means there is no file. An explicit journey id runs even when `${user_config.max_journeys}` is `0`.
3. **Catalog present** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.

## Runtime settings
| Setting | Value |
|---|---|
| Dev URL | `${user_config.dev_url}` |
| Browser channel | `${user_config.browser_channel}` |
| Headless | `${user_config.browser_headless}` |
| Settle ms | `${user_config.settle_ms}` |
| Auth mode | `${user_config.auth_mode}` |

## Instructions

Locate the task file matching `$ARGUMENTS`. If none found, list available task and journey ids and stop.

### Phase 1 — Prepare run directory
1. Generate `runId` as a UTC ISO-8601 timestamp with `:` replaced by `-` (example: `2026-05-28T14-22-11Z`).
2. Resolve `runDir = QA-tests/results/runs/<runId>/<taskId>` and create it (`mkdir -p`).
3. Write `QA-tests/results/runs/<runId>/run.json`:
   ```json
   {
     "runId": "<runId>",
     "startedAt": "<ISO-8601>",
     "filter": "$ARGUMENTS",
     "settingsSnapshot": { ...effective user_config values... },
     "tasks": [{ "taskId": "<id>", "taskFile": "<path>", "route": "<route>", "kind": "<task | journey>" }]
   }
   ```
   For a journey, `route` is its first route.

### Phase 2 — Dispatch the runner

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
If the dispatch block BLOCKED the task, it has already written and verified `<runDir>/result.md`: skip the spawn below and Phase 3, go straight to Phase 4, and lead Phase 5 with the note.

**Run tag.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/run-tag.mjs" "<runId>" 1` (add `--attempt 2` for the retry) and keep its `runTag` and `runTagLower`. On the first attempt pass `"previousRunTags": []`; on the retry, pass the first attempt's tag in `previousRunTags`. It only ever holds real tags produced by `run-tag.mjs` for earlier attempts of this item, never an empty string or placeholder.

Spawn the chosen project-level runner (`qa-test-runner` or `qa-test-runner-<slug>`) with this payload:

```json
{
  "taskId":   "<resolved id>",
  "taskFile": "<repo-relative task file>",
  "runDir":   "<runDir>",
  "runId":    "<runId>",
  "devUrl":   "${user_config.dev_url}",
  "runTag":   "<from run-tag.mjs>",
  "runTagLower": "<from run-tag.mjs>",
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

The runner writes `<runDir>/result.md` and embeds every screenshot inline.

### Phase 3 — Verify + vision spot-check

**Mechanical gate.** Run:
```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/verify-result.mjs" "<runDir>"
```
Trust its `valid` / `issues` — do not re-validate the schema yourself — and hold on to its `warnings` array; it decides how deep the vision review goes below.

**Vision spot-check.** Apply the **Spot-check contract** in [`agents/result-reviewer.md`](../../agents/result-reviewer.md): for this single task, `Read` every screenshot referenced by a FAIL/BLOCKED TC; for a PASS, its last embedded screenshot — plus the first one when the gate returned `warnings` — and check each image against the claim in `result.md` (toast text, new row, error banner, correct route — never a blank/loader/login-wall frame unless the task expects one). For a journey (`| Kind | journey |`), use the contract's journey image set: each FAIL stage's screenshots, each attempted stage that ended BLOCKED, the last attempted stage's, and the Cleanup stage's when the file has one and it was attempted — a stage BLOCKED but not attempted (`depends on TC-NN`, missing Run data, an unusable run tag) and a result BLOCKED before any stage need no image and are never a mismatch. A single-item image set is always small: review it directly here, do not spawn `qa-my-app:result-reviewer` for one task.

**One retry.** If the gate is invalid **or** the vision check reports a `mismatch`: re-dispatch the same runner once with the same payload except `runTag`/`runTagLower` (the attempt-2 tag from `run-tag.mjs`) and `previousRunTags` (the attempt-1 tag) (attempt 2), then re-run the gate and the spot-check. If it fails again, stop retrying — continue to Phase 4 so history and the dashboard still record what happened, and lead Phase 5's summary with the verification/vision failure instead of the runner's claimed verdict. If a journey ends `failed-verification` — both attempts without a valid result, or a vision mismatch on the retry — its Cleanup may not have run or may not be proven: tell the user that records tagged with those run tags may remain in the app, and list the tags (the same rule as `/qa-my-app:run-all`'s **Possible leftover data**).

### Phase 4 — Append to the run history + render dashboard
Run, in order:
```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/results-index.mjs" append "QA-tests/results/runs/<runId>"
node "${CLAUDE_PLUGIN_ROOT}/scripts/render-report.mjs"   "QA-tests/results/runs/<runId>"
```
The first updates `QA-tests/results/history.json`, `QA-tests/results/latest.json`, and `QA-tests/results/by-task/<taskId>/latest.json`. The second writes `QA-tests/results/runs/<runId>/report.html` — a self-contained HTML dashboard for the run (single-task runs render with auto-refresh off since the work is already done by the time we get here).

### Phase 5 — Print summary
Print the runner's single-line JSON summary plus the absolute paths to both `result.md` and `report.html`.

## Result schema (enforced by the runner)
See the `## qa-test-runner` template in [`browser-agents.md`](../init/browser-agents.md) for the full result.md template. Highlights:
- `| Result | PASS / FAIL |` machine-parseable header table.
- One `### TC-NN:` section per test case from the task file.
- Screenshots embedded inline with Markdown image syntax, one per step, named `TCNN-step` with the png file extension — never a table.
- Trailing `## Defects Found` section using `DEF-<slug>` ids.
