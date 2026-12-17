---
description: Bootstrap a fresh QA-tests/ folder in this project. Auto-detects the framework, discovers every route, loads each page in a real browser, inventories every form/button/modal/role guard, and writes deep test tasks. Use on a new project or to re-baseline the catalog. Optional argument is the dev server URL (defaults to the configured value, then to the framework-detected default).
argument-hint: "[dev-server-url]"
disable-model-invocation: true
allowed-tools: Read, Grep, Glob
---

# /qa-my-app:init — Bootstrap QA-tests/

## Gather context first
Before Phase 0, collect these three facts and keep them for the rest of this skill:
1. **Repo root** — run `git rev-parse --show-toplevel` with Bash. If it fails, use the current working directory.
2. **Framework detection** — Read `${CLAUDE_PLUGIN_ROOT}/skills/init/detect-stack.md` and follow it; keep the JSON descriptor it outputs.
3. **Existing QA-tests folder** — Glob `QA-tests/**`. Any match means `EXISTS`; no match means `MISSING`.

## Runtime settings (from `/plugin` user config)
| Setting | Value |
|---|---|
| Dev URL override | `${user_config.dev_url}` |
| Parallel page-analyzer agents | `${user_config.parallel_agents}` |
| Parallel test-author agents | `${user_config.parallel_test_authors}` |
| Browser engine | `${user_config.browser_engine}` |
| Browser channel | `${user_config.browser_channel}` |
| Headless | `${user_config.browser_headless}` |
| Settle ms | `${user_config.settle_ms}` |
| Auth mode | `${user_config.auth_mode}` |
| Saved login (storage-state mode) | `${user_config.auth_storage_state_path}` |
| Default role | `${user_config.default_role}` |
| Available roles | `${user_config.available_roles}` |
| Task depth | `${user_config.task_depth}` |
| Max tasks per route | `${user_config.max_tasks_per_route}` |
| Max user journeys | `${user_config.max_journeys}` |
| Excluded globs | `${user_config.exclude_globs}` |

If any value is empty, fall back to a sensible default.

## Instructions

When spawning subagents, use the **plugin-namespaced names** for the non-browser agents (`qa-my-app:route-discoverer`, `qa-my-app:test-author`, `qa-my-app:journey-author`) and the **project-level names** for the browser agents (`qa-page-analyzer`, or `qa-page-analyzer-<slug>` per role — installed in Phases 0 and 0.5 below). Claude Code may ask the user to approve each spawn.

If `Existing QA-tests folder` is `EXISTS`, **stop** and tell the user to run `/qa-my-app:sync` instead, or delete `QA-tests/` first.

Resolve the effective dev URL in this order: `$ARGUMENTS` → `${user_config.dev_url}` → framework-detected `devUrl`.

### Phase 0 — Install project-level browser agents

Before anything else, install the two browser-driving agents into `.claude/agents/` so every subsequent parallel spawn gets its own isolated browser process. These agents declare `mcpServers` inline — a capability that is blocked on plugin-shipped agents but fully supported in project-level agents.

The Write tool creates missing folders; do not run mkdir.

For each of the two browser agents, check whether the project-level copy already exists. If it does not, read the templates and write it to the project: Read `${CLAUDE_PLUGIN_ROOT}/skills/init/browser-agents.md`; for each of its two sections take the content inside the code block (without the fence lines) as the template and write it to the section's "Write to" path:

- `## qa-page-analyzer` → `.claude/agents/qa-page-analyzer.md`
- `## qa-test-runner` → `.claude/agents/qa-test-runner.md`

If either file already exists (e.g. the user has customised it), leave it unchanged.

**Apply the selected browser engine.** The templates ship with the Playwright `mcpServers` block. If `${user_config.browser_engine}` is **not** `playwright` (or empty), edit the freshly-written `.claude/agents/qa-page-analyzer.md` **and** `.claude/agents/qa-test-runner.md`, replacing the `mcpServers:` frontmatter block with the one matching the chosen engine. Do not touch a file you left unchanged because it already existed.

- `chrome-devtools`:
  ```yaml
  mcpServers:
    - chrome-devtools:
        type: stdio
        command: npx
        args: ["-y", "chrome-devtools-mcp@1.6.0", "--isolated", "--headless"]
  ```
  (Drop `--headless` if `${user_config.browser_headless}` is `false`. Chrome-only.)

**Saved login for `storage-state` mode.** If `${user_config.auth_mode}` is `storage-state` and the engine is `playwright` (or empty):
- If `${user_config.auth_storage_state_path}` is empty, do not add the flag. Warn the user instead: "auth_mode is storage-state but no saved-login file is set — protected pages will be reported BLOCKED. Set auth_storage_state_path via /plugin → qa-my-app → Configure (a project-relative path such as QA-tests/.qa-catalog/state/app.json), delete .claude/agents/qa-page-analyzer.md and qa-test-runner.md, then run /qa-my-app:sync."
- Otherwise, in both freshly written files replace the `args:` line with:
  ```yaml
        args: ["-y", "@playwright/mcp@0.0.78", "--isolated", "--storage-state", "${user_config.auth_storage_state_path}"]
  ```
  Prefer a project-relative path (for example `QA-tests/.qa-catalog/state/app.json`): the agent files are committed, and the browser process resolves it from the project root. If the path is inside the project, append it to the project's root `.gitignore` when that line is missing — the file is a live session.

Do not touch a file you left unchanged because it already existed.

The capability map for both engines is inlined in each browser agent template.

> Project-scope (not plugin-scope) because only `.claude/agents/` agents may declare inline `mcpServers` — that is what gives each parallel spawn its own isolated browser process.

---

### Phase 0.5 — Saved logins per role

Run this phase only when `${user_config.auth_mode}` is `per-role`. QA My App never handles passwords: each protected role uses a Playwright storage-state file (cookies + localStorage) that the user saves after logging in themselves, and that role's browser agents load it when their browser starts.

1. The folder `QA-tests/.qa-catalog/state` needs no separate step: the Write tool creates missing folders; do not run mkdir.
2. **Only if** `QA-tests/.qa-catalog/auth.local.json` does not exist, write a map built from `${user_config.available_roles}` plus `${user_config.default_role}` and `anonymous`. `anonymous` gets `{ "authMode": "none" }`; every other role gets a `storage-state` entry whose path is `QA-tests/.qa-catalog/state/<role>.json`:
   ```json
   {
     "version": 2,
     "defaultRole": "${user_config.default_role}",
     "roles": {
       "anonymous": { "authMode": "none" },
       "admin": { "authMode": "storage-state", "storageStatePath": "QA-tests/.qa-catalog/state/admin.json" }
     }
   }
   ```
3. **Gitignore the saved logins.** Ensure the project's root `.gitignore` contains both lines (append only if missing):
   ```
   QA-tests/.qa-catalog/auth.local.json
   QA-tests/.qa-catalog/state/
   ```
4. Read `${CLAUDE_PLUGIN_ROOT}/skills/init/login-map.md` and follow it; keep its JSON result.
5. **Write one browser-agent pair per saved-login role.** Only when `${user_config.browser_engine}` is `playwright` (or empty). For every role whose `authMode` is `storage-state`:
   - If `.claude/agents/qa-page-analyzer-<slug>.md` does not exist (`<slug>` is the role's `slug` from step 4), take the `## qa-page-analyzer` template from `${CLAUDE_PLUGIN_ROOT}/skills/init/browser-agents.md` (the content inside its code block) and write it there with exactly three changes: the `name:` line becomes `name: qa-page-analyzer-<slug>`; append ` Signed in as role <role> from a saved login.` to the end of the `description:` value; the `args:` line becomes `      args: ["-y", "@playwright/mcp@0.0.78", "--isolated", "--storage-state", "<storageStatePath>"]` with the role's `storageStatePath` exactly as written in the map.
   - Do the same for the `## qa-test-runner` template → `.claude/agents/qa-test-runner-<slug>.md`.
   - Leave existing files unchanged. Skip a role whose `reason` says its name gives the same agent name as another role.
   If the engine is `chrome-devtools`, write no per-role agents and tell the user once: "Logged-in testing needs the Playwright engine; protected pages will be reported BLOCKED on chrome-devtools."
6. Show the human-readable listing from `login-map.md` (its second output). For each `✗` role, tell the user to log in to the app as that role and save the browser's storage state to the listed path, following Playwright's authentication guide: https://playwright.dev/docs/auth. Never ask for a password. If the user pastes one, say it is not used and is not stored.
   If any role is `✗`, ask one `AskUserQuestion` and wait for the answer before Phase 1: "Capture the missing saved logins now (I'll wait), or continue — protected pages for those roles will be analyzed anonymously and their tasks reported BLOCKED?" If the user chooses to capture, wait until they confirm they are done, then follow `login-map.md` again and show its listing again.

---

### Phase 1 — Issue-tracker MCP setup (optional, one-time)

Before scanning, surface a one-time `AskUserQuestion` asking which issue-tracker integrations to wire up. These are not bundled — they're standard MCP servers the user grants tokens to so the runner can later file defects, link tasks to issues, and attach PR previews.

First, check what is already connected: run `claude mcp list` with Bash. If it fails, treat the list as empty.

Then ask the user (single multi-select question):

> Which issue trackers should the catalog link to? (you can re-run later via `claude mcp add`)
>
> - [ ] GitHub  — file defects as Issues, attach to PRs
> - [ ] Jira (Atlassian)  — file defects as tickets, link routes to epics
> - [ ] Azure DevOps  — file defects as Work Items, link to boards
> - [ ] Skip for now

For each selected integration, **print exact copy-paste commands** — do NOT run them yourself, since they require user credentials and OAuth in a browser:

- **GitHub** (HTTP MCP, PAT-based):
  ```
  claude mcp add --transport http --scope user github https://api.githubcopilot.com/mcp/ \
    --header "Authorization: Bearer <YOUR_GITHUB_PAT>"
  ```
  Generate a fine-grained PAT at https://github.com/settings/personal-access-tokens.

- **Jira** (Atlassian remote MCP, OAuth):
  ```
  claude mcp add --transport http --scope user atlassian https://mcp.atlassian.com/v2/mcp
  /mcp     # then complete OAuth in the browser
  ```

- **Azure DevOps** (Microsoft's MCP server, PAT-based): follow the install instructions at https://github.com/microsoft/azure-devops-mcp, then register the server with `claude mcp add --scope user ado …` as that page describes.

Record the user's selection in the catalog's `integrations` field (Phase 4) so future runs know which tracker IDs are link-able. Do not block init on this — if the user picks **Skip**, proceed immediately.

After the user runs the commands they chose, ask them to type `/mcp` to verify the new servers are connected, then continue.

### Phase 2 — Discover routes
Spawn the **`route-discoverer`** subagent (single instance) with the framework JSON plus the resolved settings:

```json
{
  "framework": "<detected>",
  "routeGlobs": [...],
  "devUrl": "<resolved>",
  "settings": {
    "availableRoles": [split user_config.available_roles by ","],
    "defaultRole": "${user_config.default_role}",
    "excludeGlobs": [split user_config.exclude_globs by ","]
  }
}
```

It returns a rich JSON array (path, sourceFile, requiresAuth, rolesAllowed, guards, httpMethods, dynamicParams, layoutChain, featureFlags).

### Phase 3 — Analyze pages (parallel, isolated browser processes)
Run **`qa-page-analyzer`** subagents in concurrent batches of `${user_config.parallel_agents}`. Each spawn starts its own Playwright process — no shared state, no coordination needed. Before the first analyzer spawn, Write `QA-tests/.qa-catalog/analyses/.gitkeep` (a single newline) so the screenshot folder exists; the Write tool creates missing folders, do not run mkdir.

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

Per-agent input:
```json
{
  "route": { ...route record... },
  "devUrl": "<resolved>",
  "settings": {
    "browserChannel": "${user_config.browser_channel}",
    "headless": ${user_config.browser_headless},
    "settleMs": ${user_config.settle_ms},
    "authMode": "${user_config.auth_mode}",
    "defaultRole": "${user_config.default_role}",
    "role": "<the route's analysis role>",
    "loginState": "<storage-state | none, from the dispatch block>",
    "authNote": "<the dispatch block's Fallback note; omit when there is none>"
  }
}
```

If a route requires authentication and no saved login applies, the analyzer records `authFailed: true` with an `authNote` — do not skip it.

### Phase 4 — Author tasks (parallel)
For each Page Analysis, spawn a **`test-author`** subagent. Run up to `${user_config.parallel_test_authors}` concurrently. Pass each agent:

```json
{
  "analysis": { ...page-analyzer output... },
  "settings": {
    "taskDepth": "${user_config.task_depth}",
    "maxTasksPerRoute": ${user_config.max_tasks_per_route},
    "defaultRole": "${user_config.default_role}"
  }
}
```

It writes `QA-tests/tasks/T<NN>-<slug>.md` files using the enforced deep-workflow template.

### Phase 4.5 — Author user journeys

Page tasks check each page alone. Journeys check what a person does across pages. This phase needs the catalog and the per-route analysis files.

Skip this phase when `${user_config.max_journeys}` is `0`. Otherwise, first write `QA-tests/catalog.json` and `QA-tests/routes/<slug>.md` as Phase 5 describes (the remaining Phase 5 outputs can follow), then:

1. **Propose.** Spawn **`qa-my-app:journey-author`** (single instance — it needs the whole picture) with:
   ```json
   {
     "mode": "propose",
     "catalog": "QA-tests/catalog.json",
     "analyses": ["<every QA-tests/routes/*.md file>"],
     "settings": {
       "maxJourneys": ${user_config.max_journeys},
       "defaultRole": "${user_config.default_role}",
       "availableRoles": [split user_config.available_roles by ","]
     },
     "existingJourneys": [<id + title of each journey already in the catalog, or empty>]
   }
   ```
   When `/qa-my-app:sync` runs this phase it sets `settings.maxJourneys` to the remaining cap and may add `"focusRoutes"`; use its values.
2. **Show the proposals** as a numbered list: title, role, routes in order, and the stage names. If it returns none, say "No multi-page journeys found" and go to step 5.
3. **Ask once** with `AskUserQuestion`: "Write these user journeys?" — options **Write all <N>**, **Let me change the list**, **Skip journeys**. Outcomes: **Skip journeys** goes straight to step 5 with nothing written. **Write all <N>** goes to step 4 with every proposal. **Let me change the list**: ask them in plain text which to drop and what to add, then spawn `propose` once more with their additions as `userJourneys` (omit `focusRoutes` from this call, even if step 1 had it), `existingJourneys` set to the step 1 `existingJourneys` plus the proposals they kept, and `settings.maxJourneys` set to the step 1 `maxJourneys` minus the number of kept proposals (if that is 0 or less, write only the kept proposals and tell the user the cap is reached). With `userJourneys` and `existingJourneys` together, `journey-author` proposes only for the user's additions. The final list is the proposals the user kept plus what that second call returns for their additions; show it. Proposals returned with empty `routes` ("not possible") are shown to the user with their reason and never written. Do not ask a second time.
4. **Write.** Spawn `qa-my-app:journey-author` with `"mode": "write"`, the same `catalog` and `analyses`, and `"journeys"` set to the confirmed proposals. It writes `QA-tests/journeys/J<NN>-<slug>.md` and returns the catalog entries.
5. **Record.** In init and scan, set the top-level `journeys` array of `QA-tests/catalog.json` to the returned entries; sync appends them to the existing array instead (see `/qa-my-app:sync` Phase 3.5). Add a **Journeys** table to `QA-tests/catalog.md` with the columns: Id • Title • Role • Routes • Creates data. Entries with a `skipped` reason are not stored in the catalog — tell the user each one with its reason. Whenever this phase runs and ends with no journey written (the user chose **Skip journeys**, nothing was proposed, or every entry came back skipped), record `"journeys": []` in init and scan (in sync, see its Phase 3.5), so the question is asked only once. Omit the key only when this phase is skipped because `${user_config.max_journeys}` is `0`.

### Phase 5 — Write catalog
After all tasks are authored, finalize (and overwrite) the catalog files. `catalog.json` keeps the `journeys` array recorded in Phase 4.5. For `generatedAt` (the current UTC time), run `date -u +%Y-%m-%dT%H:%M:%SZ` with Bash (on its own, nothing else on the line) and use its output; only if the command is refused or fails, say so and leave the previous value or ask the user, never invent a time. Write:

1. `QA-tests/catalog.json` — machine-readable index. Schema:
   ```json
   {
     "version": 3,
     "generatedAt": "<current UTC time>",
     "framework": "<from detection>",
     "devUrl": "<used>",
     "stack": {
       "languages": ["typescript", "javascript"],
       "runtime": "node",
       "packageManager": "pnpm",
       "buildTool": "vite",
       "repoType": "monorepo-turborepo",
       "uiLibraries": ["shadcn-ui", "radix"],
       "stateManagement": ["zustand"],
       "forms": ["react-hook-form"],
       "validation": ["zod"],
       "httpClient": ["tanstack-query"],
       "styling": ["tailwind"],
       "testFrameworks": ["vitest", "testing-library-react"],
       "e2eFrameworks": ["playwright"],
       "nodeVersion": ">=20"
     },
     "integrations": {
       "github":    { "enabled": true,  "mcpServer": "github"    },
       "jira":      { "enabled": false, "mcpServer": null         },
       "azureDevOps":{ "enabled": false, "mcpServer": null        }
     },
     "settingsSnapshot": { "...": "resolved settings" },
     "auth": {
       "mode": "per-role",
       "defaultRole": "anonymous",
       "loginMap": "QA-tests/.qa-catalog/auth.local.json",
       "rolesUsed": ["admin", "manager", "user"],
       "rolesConfigured": ["admin", "user"]
     },
     "routes": [
       {
         "path": "/customers",
         "sourceFile": "...",
         "requiresAuth": true,
         "rolesAllowed": ["admin"],
         "guards": ["withAuth"],
         "httpMethods": ["GET"],
         "tasks": ["T01-customers-list", "T02-customers-create"]
       }
     ],
     "journeys": [
       {
         "id": "J01-customer-lifecycle",
         "title": "Create, find, edit and remove a customer",
         "file": "QA-tests/journeys/J01-customer-lifecycle.md",
         "role": "admin",
         "routes": ["/customers", "/customers/:id"],
         "sourceFiles": ["app/customers/page.tsx", "app/customers/[id]/page.tsx"],
         "createsData": true
       }
     ]
   }
   ```
   The `stack` block is sourced verbatim from the `detect-stack.md` descriptor. The `integrations` block records the Phase 0 selection so the test-runner can later file defects against the chosen tracker via its MCP. The `auth` block holds **no secrets** — `rolesUsed` is the distinct set of `rolesAllowed` across all routes (plus `defaultRole`), and `rolesConfigured` is the `rolesResolved` list from the login map JSON. It lets `/qa-my-app:status` report which roles still need a saved login. The `journeys` array is optional — it holds exactly what `journey-author` returned in Phase 4.5, is `[]` when the phase ran but no journey was written, and is absent only when the phase was skipped because `max_journeys` is `0`.
2. `QA-tests/catalog.md` — human-readable table grouped by route, with columns: Path • Auth • Roles • Tasks. Followed by the Journeys table from Phase 4.5.
3. `QA-tests/routes/<slug>.md` — one file per route containing the raw Page Analysis (element inventory).
4. `QA-tests/.qa-catalog/baseline.json` — Read `${CLAUDE_PLUGIN_ROOT}/skills/sync/drift.md` and follow its "Record the baseline" section, passing the sorted, de-duplicated list of every `catalog.routes[].sourceFile`. Its result line goes into the Phase 6 receipt.

### Phase 6 — Summary
Print a **✓ checklist receipt** so the user can see exactly what was created, then the follow-up notes. Use the real numbers from this run (substitute the bracketed values):

```
  ✓ QA-tests/ initialized
  ✓ <2 + 2×R> browser agents installed to .claude/agents/ (engine: <browser_engine>; R = per-role pairs)
  ✓ Framework detected: <framework> @ <dev URL>
  ✓ <N> routes discovered (<M> protected, <K> role-restricted)
  ✓ <T> tasks authored (depth: <task_depth>, max <max_tasks_per_route>/route)
  ✓ <J> user journeys authored (max <max_journeys>)
  ✓ Saved logins: <X/Y roles ready | "single saved login" | "none">
  ✓ Catalog written: QA-tests/catalog.md + catalog.json (v3)
  ✓ baseline recorded at <short sha>   (or: ✓ baseline recorded (no git — drift detection off))
  ✓ Issue trackers: <list selected, or "none">

  You're ready. Run /qa-my-app:run-all to execute the suite,
  or /qa-my-app:status any time to check catalog health.
```

Then add these notes below the receipt:
- Effective parallelism used (page-analyzers / test-authors).
- Reminder: run `/qa-my-app:sync` after code changes; `/qa-my-app:status` reports drift on demand.
- Commit every `.claude/agents/qa-*.md` file (they hold only file paths, no secrets) so the whole team shares the same browser agents. Never commit `QA-tests/.qa-catalog/state/` — those files are live sessions.
