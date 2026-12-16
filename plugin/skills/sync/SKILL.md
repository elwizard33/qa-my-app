---
description: Re-scan only the routes whose source files changed since the last catalog generation, then patch QA-tests/catalog.json with adds/updates/removes. Run after pulling changes, before committing, or when /qa-my-app:status reports drift. Idempotent. Honors plugin user-config for parallelism, auth, and task depth.
disable-model-invocation: true
allowed-tools: Read, Grep, Glob, Write, Edit, Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/catalog-diff.mjs" *), Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/detect-framework.mjs" *), Bash(git diff *), Bash(mkdir -p *), Agent(qa-my-app:route-discoverer), Agent(qa-page-analyzer), Agent(qa-my-app:test-author), Agent(qa-my-app:catalog-reconciler)
---

# /qa-my-app:sync — Reconcile catalog with current code

## Gather context first
1. **Catalog present** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.
2. **Drift report** — run `node "${CLAUDE_PLUGIN_ROOT}/scripts/catalog-diff.mjs" --json` with Bash. If it fails, use `{"error":"no-catalog"}`.
3. **Framework** — run `node "${CLAUDE_PLUGIN_ROOT}/scripts/detect-framework.mjs"` with Bash.
4. **Recent changes** — run `git diff --name-only HEAD~5..HEAD` with Bash and keep at most the first 100 lines. If it fails (a young repo), use an empty list.

## Runtime settings
| Setting | Value |
|---|---|
| Parallel page-analyzer agents | `${user_config.parallel_agents}` |
| Parallel test-author agents | `${user_config.parallel_test_authors}` |
| Browser engine | `${user_config.browser_engine}` |
| Browser channel / headless | `${user_config.browser_channel}` / `${user_config.browser_headless}` |
| Auth mode | `${user_config.auth_mode}` |
| Task depth | `${user_config.task_depth}` |

## Instructions

**Browser-agent pre-check.** Before spawning any page-analyzer agents, verify `.claude/agents/qa-page-analyzer.md` exists. If not:
```bash
mkdir -p .claude/agents
```
Then read `${CLAUDE_PLUGIN_ROOT}/agents/qa-page-analyzer.md` and write to `.claude/agents/qa-page-analyzer.md`. Do the same for `qa-test-runner.md`. If the files already exist, leave them unchanged. For any file you **just created**, if `${user_config.browser_engine}` is not `playwright` (or empty), replace its `mcpServers:` frontmatter block with the one for the selected engine exactly as documented in `/qa-my-app:init` Phase 0. When `${user_config.auth_mode}` is `per-role`, also install any missing per-role agent pairs exactly as `/qa-my-app:init` Phase 0.5 step 5 documents. If `${user_config.auth_mode}` is `storage-state`, apply `/qa-my-app:init` Phase 0's **Saved login for `storage-state` mode** paragraph to any base agent file you just created.

**Pick the browser agent for each spawn.** QA My App never logs in and never handles a password: a protected role's browser starts already signed in from a saved Playwright storage-state file.
1. Find the spawn's role. For a task: its `Required role` field (default `${user_config.default_role}`, then `anonymous`). For a route analysis: the first entry of the route's `rolesAllowed` if it is non-empty, `${user_config.default_role}` if it is `[]`, `anonymous` if it is `null` or absent.
2. If `${user_config.auth_mode}` is `per-role`, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" --json` once for this skill run. If the role has an entry whose `authMode` is `storage-state`, use agent `<base>-<slug>` (`<base>` is `qa-page-analyzer` or `qa-test-runner`; `<slug>` is that entry's `slug`) with `settings.loginState` = `"storage-state"`. If that entry has `resolved: false`, tell the user its `reason` once and still spawn the agent. If `.claude/agents/<base>-<slug>.md` does not exist: for an analyzer, spawn `<base>` with `loginState` `"none"`; for a runner, do not spawn — record the task as BLOCKED with the note `no browser agent for role <role> — re-run /qa-my-app:init`.
3. Else, if `${user_config.auth_mode}` is `storage-state` and `${user_config.browser_engine}` is `playwright` or empty, use `<base>` with `loginState` `"storage-state"`.
4. Otherwise use `<base>` with `loginState` `"none"`.
Never read a storage-state file, never print one, and never put a username or password in a payload.

When spawning catalog-reconciler, route-discoverer, and test-author, use the **plugin-namespaced names** (`qa-my-app:catalog-reconciler`, `qa-my-app:route-discoverer`, `qa-my-app:test-author`). When spawning browser agents, use the name the dispatch block picks (`qa-page-analyzer` or `qa-page-analyzer-<slug>`); spawning a subagent needs no pre-approval.

If `Catalog present` is `NO`, **stop** and tell the user to run `/qa-my-app:init` first.

The drift report JSON has this shape:
```json
{
  "stale":   [{ "path": "/customers", "sourceFile": "...", "oldFingerprint": "...", "newFingerprint": "..." }],
  "removed": [{ "path": "/legacy", "sourceFile": "..." }],
  "added":   ["app/reports/page.tsx", "..."]
}
```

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
- If `plan.discover`: spawn `route-discoverer` restricted to the `added` files; merge new routes into the work list.
- For each route in `plan.rescan` ∪ newly-discovered: spawn the browser agent the dispatch block picks, then `test-author` in parallel batches of `${user_config.parallel_agents}` and `${user_config.parallel_test_authors}` respectively, with the same settings payloads as `/qa-my-app:init`. Each `qa-page-analyzer` spawn gets its own browser process — no `contextId` needed for isolation.
- For each task in `plan.delete`: remove `QA-tests/tasks/<task>.md`. If a route is removed entirely, also remove its `QA-tests/routes/<slug>.md`.

### Phase 3 — Patch catalog
- Update `QA-tests/catalog.json` in place: bump `generatedAt`, refresh `settingsSnapshot`, update `routes[].fingerprint` and `rolesAllowed`/`requiresAuth`/`guards`/`httpMethods` for rescanned items, add/remove route entries.
- Regenerate `QA-tests/catalog.md` from the JSON.
- Update `QA-tests/.qa-catalog/fingerprints.json`.

### Phase 4 — Summary
- `~ N` routes updated
- `+ M` routes added
- `- K` routes removed
- `~ X` tasks rewritten, `+ Y` new, `- Z` deleted

If nothing changed, print "Catalog is up to date." and exit.
