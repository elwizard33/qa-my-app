---
description: Force a full re-scan of every route and rewrite every task, regardless of the recorded baseline. Use when the catalog drifted too far or when you change the test-author template or task depth. Destructive — overwrites QA-tests/tasks/ after backing them up.
disable-model-invocation: true
allowed-tools: Read, Grep, Glob, Write, Edit, AskUserQuestion, Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" *), Bash(git rev-parse *), Bash(git status *), Bash(mkdir -p *), Agent(qa-my-app:route-discoverer), Agent(qa-page-analyzer), Agent(qa-my-app:test-author), Agent(qa-my-app:journey-author)
---

# /qa-my-app:scan — Full rescan

## Gather context first
1. **Framework** — Read `${CLAUDE_PLUGIN_ROOT}/skills/init/detect-stack.md` and follow it; keep the JSON descriptor it outputs.
2. **Existing catalog** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.

## Runtime settings
Identical to `/qa-my-app:init`. Honors `${user_config.parallel_agents}`, `${user_config.parallel_test_authors}`, `${user_config.browser_channel}`, `${user_config.browser_headless}`, `${user_config.settle_ms}`, `${user_config.auth_mode}`, `${user_config.task_depth}`, `${user_config.max_tasks_per_route}`, and `${user_config.max_journeys}`.

## Instructions

**Browser-agent pre-check.** Always run this pre-check first, even when every route is about to be rescanned anyway — it is how this skill repairs missing or deleted browser agents. Each step only creates what is missing — never overwrite an existing file:
1. If `.claude/agents/qa-page-analyzer.md` or `.claude/agents/qa-test-runner.md` is missing, run `mkdir -p .claude/agents`, Read `${CLAUDE_PLUGIN_ROOT}/skills/init/browser-agents.md`; for each missing file take the content inside the matching section's code block (without the fence lines) as the template and write it to that section's "Write to" path. To each file you just created, apply `/qa-my-app:init` Phase 0's `${user_config.browser_engine}` `mcpServers` block and, if `${user_config.auth_mode}` is `storage-state`, its **Saved login for `storage-state` mode** paragraph.
2. If `${user_config.auth_mode}` is `per-role`, run `/qa-my-app:init` Phase 0.5 steps 1–5, whether or not the base files existed: they create the login map and the gitignore lines only if missing, then write every missing `qa-page-analyzer-<slug>` / `qa-test-runner-<slug>` pair with its `--storage-state` args.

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

When spawning route-discoverer and test-author, use the **plugin-namespaced names** (`qa-my-app:route-discoverer`, `qa-my-app:test-author`). When spawning browser agents, use the name the dispatch block picks (`qa-page-analyzer` or `qa-page-analyzer-<slug>`); spawning a subagent needs no pre-approval.

This skill behaves like `/qa-my-app:init` except:

1. It **does not** stop if `QA-tests/` already exists. Instead, back up the current `QA-tests/tasks/` folder to `QA-tests/.qa-catalog/backup-<timestamp>/` before overwriting. Back up `QA-tests/journeys/` to the same backup folder too, then move every `QA-tests/journeys/*.md` into that backup folder so `QA-tests/journeys/` is empty before journeys are authored (journey numbering restarts at J01). If moving them is not permitted or fails, tell the user and continue: the old files stay, numbering continues after the highest existing number, and they are harmless because only journeys listed in the catalog are ever run. When `${user_config.max_journeys}` is `0`, still move them and remove the `journeys` array from `QA-tests/catalog.json` (journeys are off).
2. Re-run every route through the browser agent the dispatch block picks and `test-author`, ignoring the recorded baseline.
3. Preserve `QA-tests/.qa-catalog/backup-*/` so the user can diff manually if a regeneration produced worse tasks.
4. After tasks are rewritten, run `/qa-my-app:init` Phase 4.5 in full (propose, ask once, write, record), passing an empty `existingJourneys` — every journey is rewritten from the fresh analyses. Entries with a `skipped` reason are not stored in the catalog — tell the user each one with its reason.

Use `$ARGUMENTS` as the dev URL override if provided; otherwise resolve as `/qa-my-app:init` does.

After the rescan, run "Record the baseline" (Read `${CLAUDE_PLUGIN_ROOT}/skills/sync/drift.md` and follow that section) over every analyzed source file, then print the same summary as `/qa-my-app:init` plus the backup location.
