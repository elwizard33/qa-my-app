---
description: Force a full re-scan of every route and rewrite every task, regardless of fingerprints. Use when the catalog drifted too far or when you change the test-author template or task depth. Destructive — overwrites QA-tests/tasks/ after backing them up.
disable-model-invocation: true
allowed-tools: Read, Grep, Glob, Write, Edit, Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/detect-framework.mjs" *), Bash(mkdir -p *), Agent(qa-my-app:route-discoverer), Agent(qa-page-analyzer), Agent(qa-my-app:test-author)
---

# /qa-my-app:scan — Full rescan

## Gather context first
1. **Framework** — run `node "${CLAUDE_PLUGIN_ROOT}/scripts/detect-framework.mjs"` with Bash and keep its JSON output.
2. **Existing catalog** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.

## Runtime settings
Identical to `/qa-my-app:init`. Honors `${user_config.parallel_agents}`, `${user_config.parallel_test_authors}`, `${user_config.browser_channel}`, `${user_config.browser_headless}`, `${user_config.settle_ms}`, `${user_config.auth_mode}`, `${user_config.task_depth}`, and `${user_config.max_tasks_per_route}`.

## Instructions

**Browser-agent pre-check.** Before spawning any page-analyzer agents, verify `.claude/agents/qa-page-analyzer.md` exists. If not:
```bash
mkdir -p .claude/agents
```
Then read `${CLAUDE_PLUGIN_ROOT}/agents/qa-page-analyzer.md` and write to `.claude/agents/qa-page-analyzer.md`. Do the same for `qa-test-runner.md`. If the files already exist, leave them unchanged. When `${user_config.auth_mode}` is `per-role`, also install any missing per-role agent pairs exactly as `/qa-my-app:init` Phase 0.5 step 5 documents. If `${user_config.auth_mode}` is `storage-state`, apply `/qa-my-app:init` Phase 0's **Saved login for `storage-state` mode** paragraph to any base agent file you just created.

**Pick the browser agent for each spawn.** QA My App never logs in and never handles a password: a protected role's browser starts already signed in from a saved Playwright storage-state file.
1. Find the spawn's role. For a task: its `Required role` field (default `${user_config.default_role}`, then `anonymous`). For a route analysis: the first entry of the route's `rolesAllowed` if it is non-empty, `${user_config.default_role}` if it is `[]`, `anonymous` if it is `null` or absent.
2. If `${user_config.auth_mode}` is `per-role`, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" --json` once for this skill run. If the role has an entry whose `authMode` is `storage-state`, use agent `<base>-<slug>` (`<base>` is `qa-page-analyzer` or `qa-test-runner`; `<slug>` is that entry's `slug`) with `settings.loginState` = `"storage-state"`. If that entry has `resolved: false`, tell the user its `reason` once and still spawn the agent. If `.claude/agents/<base>-<slug>.md` does not exist: for an analyzer, spawn `<base>` with `loginState` `"none"`; for a runner, do not spawn — record the task as BLOCKED with the note `no browser agent for role <role> — re-run /qa-my-app:init`.
3. Else, if `${user_config.auth_mode}` is `storage-state` and `${user_config.browser_engine}` is `playwright` or empty, use `<base>` with `loginState` `"storage-state"`.
4. Otherwise use `<base>` with `loginState` `"none"`.
Never read a storage-state file, never print one, and never put a username or password in a payload.

When spawning route-discoverer and test-author, use the **plugin-namespaced names** (`qa-my-app:route-discoverer`, `qa-my-app:test-author`). When spawning browser agents, use the name the dispatch block picks (`qa-page-analyzer` or `qa-page-analyzer-<slug>`); spawning a subagent needs no pre-approval.

This skill behaves like `/qa-my-app:init` except:

1. It **does not** stop if `QA-tests/` already exists. Instead, back up the current `QA-tests/tasks/` folder to `QA-tests/.qa-catalog/backup-<timestamp>/` before overwriting.
2. Re-run every route through the browser agent the dispatch block picks and `test-author`, ignoring fingerprints.
3. Preserve `QA-tests/.qa-catalog/backup-*/` so the user can diff manually if a regeneration produced worse tasks.

Use `$ARGUMENTS` as the dev URL override if provided; otherwise resolve as `/qa-my-app:init` does.

After the rescan, print the same summary as `/qa-my-app:init` plus the backup location.
