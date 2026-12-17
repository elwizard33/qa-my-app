---
description: Print a one-shot health + inventory snapshot of the QA catalog in this project — browser-agent install status, catalog framework/route/task counts, configured issue-tracker integrations, drift vs. source, and the most recent run's pass/fail/blocked totals. Read-only; never modifies the catalog. Use to verify an install or get your bearings before a run.
when_to_use: Use to confirm the plugin is wired up correctly, to see how many routes and tasks exist, to check whether the catalog has drifted from source, or to recall the last run's results without opening files. Trigger phrases include "qa status", "is qa set up", "catalog status", "show qa health", "how many tests", and "did the catalog drift".
allowed-tools: Read, Grep, Glob
---

# /qa-my-app:status — Catalog health & inventory

This skill is **read-only** — it never writes a file. The only commands it runs are the read-only git commands the drift procedure names. Do not spawn subagents and do not run a browser. Never open a saved-login (storage-state) file.

## Instructions

Collect the facts below in order, then print the status block and the next-step suggestion.

### 1. Browser agents

1. The two base agents are `qa-page-analyzer` and `qa-test-runner`. For each, Read `.claude/agents/<name>.md` with `limit: 1`; a "file does not exist" error means it is not installed. Never Glob a literal path.
2. Saved logins: Read `${CLAUDE_PLUGIN_ROOT}/skills/init/login-map.md` and follow it (all roles) to get the JSON summary and the human listing. Keep both. If the map is `present: true` with no `error`, then for every role whose `authMode` is `storage-state` add two more agents to the inventory, `qa-page-analyzer-<slug>` and `qa-test-runner-<slug>` (the role's `slug`), each checked like step 1, and remember their file names (`<agent>.md`) as the files that **must load a saved login**.
3. Glob `.claude/agents/qa-*.md` and go through the matches in name order. For each file `<name>.md` give at most one warning, the first rule that matches:
   1. Grep the file, ignoring case, for `browserbase`; found → `.claude/agents/<name>.md still has a Browserbase server block — delete the file, run /qa-my-app:sync, and rotate your Browserbase API key (v1.1.3 may have written it there)`.
   2. The name is `qa-page-analyzer.md`, `qa-test-runner.md` or one of those two followed by `-<anything>` before `.md`, and the file does not contain the text `loginState` (Grep it) → `.claude/agents/<name>.md is a v1 browser agent — delete it and run /qa-my-app:sync`.
   3. The name is in the must-load-a-saved-login set from step 2 and Grep for `args:.*"--storage-state"` finds nothing (a mention of the flag in the body prose does not count, only the quoted entry on the frontmatter `args:` line) → `.claude/agents/<name>.md does not load a saved login — delete it and run /qa-my-app:sync`.
4. If the login-map result has an `error`, add the warning `<error text> — fix the file; saved logins cannot be checked` **first** in the warning list, before the per-file warnings.

### 2. Catalog

Read `QA-tests/catalog.json`. A missing file, or one that does not parse, means there is no catalog. Otherwise take:

- `version`, `framework`, `devUrl`, `generatedAt` (each `null` when absent), and `integrations` (`{}` when absent).
- `routes` = the number of entries in `routes` (`0` when it is not an array).
- `protected` = routes whose `requiresAuth` is truthy.
- `roleRestricted` = routes whose `rolesAllowed` is a non-empty array holding at least one role that is not `anonymous` (compared ignoring case).
- `tasks` = the sum of the lengths of every route's `tasks` array.
- `journeys` = the entries of `journeys` that are objects; `journeysWithData` = those whose `createsData` is truthy (both `0` when `journeys` is not an array).

### 3. Drift

Read `${CLAUDE_PLUGIN_ROOT}/skills/sync/drift.md`, follow its "Drift report" section without `routeGlobs` (so new route files are not looked for), and keep its one-line notice text. Skip this step when there is no catalog.

### 4. Last run

Read `QA-tests/results/history.json` (shape in `${CLAUDE_PLUGIN_ROOT}/skills/run/run-records.md`). If it is missing or does not parse, or `runs` is empty, there is no last run. Otherwise the last entry of `runs` gives `runId`, `finishedAt` and `totals` (each `null` when absent; `totals` has `tasks`, `pass`, `fail`, `blocked`).

### 5. Print the status block

Print exactly this layout, one line per bullet below it (two leading spaces on every line except the title and underline). `✓` marks ok, `✗` marks missing or failed, `⚠` marks a warning, `-` marks neutral.

```
QA Catalog Status
=================

  Browser agents (.claude/agents/):
  ✓ qa-page-analyzer.md
  ✗ qa-test-runner.md  — run /qa-my-app:sync (or /qa-my-app:init in a project without QA-tests/ yet)

  ⚠ <warning>

  Catalog (v<version>):
  ✓ framework: <framework>
  ✓ dev URL: <devUrl>
  ✓ <routes> route(s) (<protected> protected, <roleRestricted> role-restricted)
  ✓ <tasks> task(s) authored
  ✓ <journeys> journey(s) (<journeysWithData> create data)
    generated: <generatedAt>

  Issue trackers:
  ✓ <name> (<mcpServer>)
  - <name> (disabled)

  Saved logins (QA-tests/.qa-catalog/auth.local.json):
  ✓ <role>: <authMode>
  ✗ <role>: <authMode> — <reason>

  Drift vs. source:
  [qa-my-app] up to date

  Last run:
  ✓ <runId> — <pass> pass / <fail> fail / <blocked> blocked (<tasks> tasks)
    finished: <finishedAt>
```

Rules for each part:

- **Browser agents:** one line per agent from step 1 (the two base agents first, then the per-role ones in the login-map's role order). Installed → `  ✓ <name>.md`; missing → `  ✗ <name>.md  — run /qa-my-app:sync (or /qa-my-app:init in a project without QA-tests/ yet)`. Then a blank line.
- **Warnings:** one line `  ⚠ <warning>` per warning, in order, then one blank line — print nothing at all when there are none.
- **Catalog:** with no catalog print `  Catalog:` then `  ✗ QA-tests/catalog.json missing — run /qa-my-app:init to bootstrap`. Otherwise print `  Catalog (v<version>):` (`v?` when `version` is null), `framework` (`unknown` when null), `dev URL` (`—` when null), the routes line, the tasks line, the journeys line **only when `journeys` is above 0**, and the `    generated:` line only when `generatedAt` is not null. Then a blank line.
- **Issue trackers:** only when `integrations` has at least one entry. One line per entry: enabled (its `enabled` is truthy) → `  ✓ <name> (<mcpServer, or "connected" when absent>)`; otherwise `  - <name> (disabled)`. Then a blank line.
- **Saved logins:** only when the login map is present with no error. Print the header line exactly as the status block shows it (`  Saved logins (QA-tests/.qa-catalog/auth.local.json):`, with its two-space indentation), then one role line per role in the form the login-map procedure's listing uses (`  ✓ <name>: <authMode>` resolved, `  ✗ <name>: <authMode> — <reason>` not) — not the listing's own header lines (`QA saved logins (per-role)`, `source:`, `default role:`). Then a blank line.
- **Drift vs. source:** only when there is a catalog. Print the header and then the notice text from step 3 on its own line, indented two spaces. Then a blank line.
- **Last run:** print `  Last run:`. None → `  - none yet — run /qa-my-app:run-all or /qa-my-app:run <task>`. Otherwise `  ✓ <runId, or ?> — <pass> pass / <fail> fail / <blocked> blocked (<tasks> tasks)` (a missing count is `0`), and `    finished: <finishedAt>` only when `finishedAt` is not null.

### 6. JSON on request

If the user asks for JSON (for example "status as json"), print this one object instead of the block, indented, with these field names. `agents` maps each agent name from step 1 to true or false. `catalog` is the step 2 figures (`version`, `framework`, `devUrl`, `generatedAt`, `routes`, `protected`, `roleRestricted`, `tasks`, `journeys`, `journeysWithData`, `integrations`), or `null` with no catalog. `savedLogins` is `null` unless the login map is present with no error; then it holds `present`, `source`, `defaultRole`, `rolesConfigured`, `rolesResolved` and `roles`, where each role keeps only `authMode`, `slug`, `resolved`, `reason`. `lastRun` is `{ "runId", "finishedAt", "totals" }` or `null`. `warnings` is the list of warning strings. `drift` is the drift report from step 3 (`null` with no catalog). `project` is the name of the project folder (the last part of the project root path).

### 7. Suggest the next step

After the block, suggest the single most relevant next command:

- If `QA-tests/catalog.json` is absent → recommend `/qa-my-app:init`.
- If the catalog is present but browser agents are missing → recommend `/qa-my-app:sync`; its pre-check installs the missing base and per-role agents.
- If drift was reported (`⚠ N route(s) drifted`), or the notice says `Drift unknown — no baseline recorded` → recommend `/qa-my-app:sync`.
- If the notice says `Drift detection off` (the project is not a git repository) → print that notice and recommend nothing for drift.
- If a saved login is unresolved (the block shows `✗ <role>: … <reason>`) → tell the user to log in as that role and save the browser's storage state to the listed path (Playwright's guide: https://playwright.dev/docs/auth), then run `/qa-my-app:sync` if that role's `qa-*-<slug>.md` agents are missing (or `/qa-my-app:init` in a project without QA-tests/ yet).
- If the block shows a `⚠` line in the warnings list (an agent or saved-login warning) → relay it verbatim; it is a security warning. The `⚠` in the drift notice is not a security warning; it is handled by the drift rule above.
- If the catalog is present and up to date but there's no last run → recommend `/qa-my-app:run-all` (or `/qa-my-app:run <task>` for a single task).
- If everything is current and a recent run exists → report the pass/fail/blocked totals and note the catalog is healthy; no action needed.

Keep the report to what the steps above found.
