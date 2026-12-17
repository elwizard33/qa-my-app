# QA My App

<p align="center">
  <img src="assets/banner.png" alt="QA My App — persistent, change-aware QA for your codebase" width="100%" />
</p>

[![Validate plugin](https://github.com/elwizard33/qa-my-app/actions/workflows/validate.yml/badge.svg)](https://github.com/elwizard33/qa-my-app/actions/workflows/validate.yml)
[![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-Plugin-blueviolet)](https://code.claude.com/docs/en/plugins)
[![plugin validate --strict](https://img.shields.io/badge/plugin%20validate-strict-success)](https://code.claude.com/docs/en/plugins-reference)
[![tests](https://img.shields.io/badge/tests-85%20passing-success)](tests/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-3.0.0-blue)](CHANGELOG.md)

> ### Your code changes. Your QA follows.
>
> Most AI testing starts from zero every time: inspect the app, decide what should
> be tested, generate a plan, run it — then do it all again tomorrow.
>
> **QA My App works differently.**
>
> It understands your application **once** and writes a persistent, version-controlled
> QA catalog that lives beside your code. From then on, you and your agents select
> what to test instead of re-explaining the same flows over and over.
>
> When the application changes, QA My App detects which parts of the catalog are
> affected — so your QA evolves with the product instead of quietly going stale.

```text
/plugin marketplace add elwizard33/qa-my-app
/plugin install qa-my-app@qa-my-app
```

> 📖 **Full documentation:** [elwizard33.github.io/qa-my-app](https://elwizard33.github.io/qa-my-app/) — install guide, quickstart, command reference, authentication, browser engines, and architecture.

---

## Why QA My App is different

<table>
<tr><th width="50%">Traditional AI QA</th><th width="50%">QA My App</th></tr>
<tr valign="top"><td>

```text
Change code
   ↓
Explain what to test
   ↓
Agent explores the app
   ↓
Agent invents tests
   ↓
Run
   ↓
Throw it all away
   ↓
Repeat tomorrow
```

</td><td>

```text
Understand the app once
   ↓
Build a QA catalog
   ↓
Change code
   ↓
Detect affected features
   ↓
Reuse / update that QA
   ↓
Run exactly what matters
   ↓
Catalog persists
```

</td></tr>
</table>

The difference isn't how well the agent drives a browser. It's that **the knowledge
of what your app should do survives the session.**

---

## 🧠 The game changer: QA that remembers your application

AI agents are good at testing applications. The wasteful part is making them work
out **what should be tested** every single time.

QA My App separates those two jobs.

### 1. Understand once

It explores your application, reads the source, and discovers routes, roles, forms,
validation rules, dialogs, interactions, and the flows that matter.

### 2. Turn that understanding into a catalog

Instead of discarding that knowledge when the session ends, it's written to
`QA-tests/` — a persistent, reviewable map of how your application is supposed to
behave. It's committed with your code, so it diffs in PRs like anything else.

### 3. Reuse it

Next time you need QA, you don't write another wall of prompt:

> *"Log in as admin, open customers, create one, check the validation, edit it,
> make sure the modal closes properly…"*

Those flows already exist. Run one task, several, a whole route, everything that
failed last time, or everything your current changes touched.

```text
"What QA do we have for /customers?"

T12  Customer list
T13  Customer creation
T14  Customer validation
T15  Customer editing
T16  Customer deletion
T17  Customer permissions

"Run T13, T14 and T17"
```

### 4. Keep it synchronized with the product

The catalog remembers the git commit it was built at. When the source files it
describes change after that, QA My App flags which parts of the catalog may no longer match reality —
so your test knowledge evolves with the app instead of rotting in place.

---

## Stop rewriting QA prompts

Your QA instructions shouldn't live in your head, in Slack messages, in tickets, or
in yesterday's Claude conversation.

QA My App turns them into **reusable assets**. Once a flow is in the catalog, any
developer or agent can find it, run it, update it, and compare its results across
changes.

---

## ✨ Latest update — QA that follows your changes

QA My App is moving beyond generating and running tests. It now understands **what
changed**.

### 🔎 Change-scoped verification

```text
/qa-my-app:verify
```

Looks at your current Git changes, maps them back to the affected routes and their
existing QA tasks, and runs only the relevant QA instead of blindly executing the
whole suite. You can scope it to the working tree, staged changes, a whole
branch/PR, a single route, or the acceptance criteria of a connected issue.

### 🧠 Persistent QA catalog

QA knowledge lives under `QA-tests/` instead of being recreated for every AI
session. Your team builds the catalog once and selects from it whenever QA is
needed.

### 🛡️ QA drift detection

The catalog remembers the git commit it was built at. When application code
changes after that, `/qa-my-app:status` and `/qa-my-app:sync` report the drift on demand.

### ⚡ Test only what changed

Changed files are mapped back to their affected routes and tasks. Instead of
*change one screen → rerun the entire application*, you get *change one screen →
identify its QA → verify that scope*.

### 🤖 Coming next: self-updating QA coverage

> **Not yet implemented — this is the roadmap for the next release.**
> Today, drift detection tells you a cataloged route's source *changed*; it does not
> judge whether the change matters, and new routes are only discovered when you run
> `/qa-my-app:sync`.

The next step is for QA My App to weigh whether a change is behaviourally
significant, compare it against existing coverage, and author new catalog tasks for
behaviours nothing tests yet.

**Change the app → QA understands the change → the catalog evolves with it.**

#### Also available

85 automated tests for QA My App itself · change-scoped `/verify` ·
per-role authentication · real form submissions with observable-result assertions ·
GitHub / Jira / Azure DevOps acceptance-criteria verification · isolated browser
agents · reduced Claude context overhead · pinned browser MCP versions for
reproducible execution.

---

## How it works

```text
Understand  →  Catalog  →  Change  →  Scope  →  Test  →  Learn
     │            │           │         │         │        │
  read the    QA-tests/    you edit  map diff  run only  results +
  source +    committed    the app   → routes  what's    history
  the browser  to git                → tasks   affected  in-repo
```

1. **Detect the framework** — Next.js, Remix, SvelteKit, Angular, Vue, Vite+React, Blazor, Flutter web, plain HTML.
2. **Discover every route** statically from the source tree, with auth/role/guard/HTTP-method metadata.
3. **Open each page** in a real browser and inventory every form field, validator, button, modal, dialog, tab, and table.
4. **Author deep test tasks** into `QA-tests/tasks/` using an enforced template — happy path + validation matrix + modal coverage + button coverage + edge cases.
5. **Track drift** against a git baseline recorded when the catalog is written. `/qa-my-app:status` and `/qa-my-app:sync` report on demand which routes changed since then (the plugin ships no hooks).
6. **Run one task, a subset, or everything in parallel.** Each spawn writes a date-stamped `result.md` with embedded screenshots, plus a run summary and an append-only history index.

This plugin is project-agnostic — no app-specific assumptions.

## Contents

- [Install](#install) · [Quickstart](#quickstart) · [What it can test](#what-it-can-test) · [When to use it](#when-to-use-qa-my-app)
- [What `/qa-my-app:init` does](#what-happens-during-qa-my-appinit) · [Issue trackers](#connecting-issue-trackers-github--jira--azure-devops)
- [User journeys](#user-journeys) · [Generated layout](#generated-layout-in-the-target-project) · [Architecture](#architecture) · [Subagents](#subagents) · [Frameworks](#supported-frameworks)
- [Settings](#settings-userconfig) · [Auth](#authenticating-protected-routes) · [Browser engines](#browser-engines) · [Customization](#customization) · [Compliance](#claude-code-compliance-notes)
- [Status](#status) · [Changelog](CHANGELOG.md) · [Audit log](docs/AUDIT.md) · [Architecture deep-dive](docs/ARCHITECTURE.md)

---

## Install

Inside Claude Code in any project:

```text
/plugin marketplace add elwizard33/qa-my-app
/plugin install qa-my-app@qa-my-app
/reload-plugins
```

That's it — the plugin is installed at **user scope** (available in every repo) and active in your current session.

> **Upgrading from 0.1.0?** The plugin was renamed `qa-catalog` → `qa-my-app` in v1.0.0, so this is a reinstall rather than an update:
> ```text
> /plugin uninstall qa-catalog@qa-my-app
> /plugin install qa-my-app@qa-my-app
> ```
> Every command moves from `/qa-catalog:*` to `/qa-my-app:*`. Your generated `QA-tests/` directory is **untouched** — the catalog, results history, and `auth.local.json` all keep working, so you don't need to re-run `init`.

<details>
<summary><b>What the three commands do, and project-scope install</b></summary>

1. `/plugin marketplace add <owner/repo>` registers this repo's `marketplace.json` with your Claude Code install. No plugins installed yet — Claude Code just knows the catalog exists. ([docs](https://code.claude.com/docs/en/discover-plugins#add-marketplaces))
2. `/plugin install qa-my-app@qa-my-app` installs the `qa-my-app` plugin from the `qa-my-app` marketplace at **user scope** by default. To install at project scope so teammates pick it up automatically, run `/plugin` instead and press Enter on **qa-my-app** in the Discover tab — you'll get scope options. ([docs](https://code.claude.com/docs/en/discover-plugins#install-plugins))
3. `/reload-plugins` activates the new plugin without restarting Claude Code.

Verify it loaded by opening the plugin manager with `/plugin` and looking at the **Installed** tab — you should see **QA My App** with skills `init`, `scan`, `sync`, `status`, `run`, `run-all`, `verify`. Errors (if any) show up under the **Errors** tab.

</details>

<details>
<summary><b>Local development / contributing</b></summary>

If you've cloned this repo and want to test changes without publishing, launch Claude Code with the `--plugin-dir` flag instead:

```bash
claude --plugin-dir /path/to/qa-my-app/plugin
```

The local copy takes precedence over any installed marketplace version for that session ([docs](https://code.claude.com/docs/en/plugins#test-your-plugins-locally)).

</details>

> **Browser engine.** This plugin is browser-engine agnostic. It ships **no session-level MCP server** — the project-level browser agents (`qa-page-analyzer`, `qa-test-runner`) each declare their **own** inline `mcpServers` block, so every parallel spawn gets a dedicated browser process and the main conversation never pays for the browser tool descriptions. That's why `/qa-my-app:init` Phase 0 copies those agents into `.claude/agents/` (plugin-scoped agents ignore `mcpServers` for security reasons; project-scoped ones honor it). Set `browser_engine` to `playwright` (default) or `chrome-devtools` and init writes the matching block. See [docs/browsers/](docs/browsers/README.md).

> Slash commands are exposed under the `qa-my-app:` namespace (that's the plugin's internal id) — e.g. `/qa-my-app:run-all`. The brand is QA My App; the namespace is a Claude Code plumbing detail.

> **Token efficiency (by design).** Heavy work is isolated so it never floods the main conversation: each browser agent runs in its own context window and returns only a one-line JSON summary, result and drift checks are short written procedures kept in separate files that are read only when needed, and the deterministic `qa-test-runner` uses `effort: medium` so extended-thinking tokens aren't spent re-deriving a pre-authored task — multiplied across every parallel runner. Reasoning-heavy analysis (`qa-page-analyzer`) keeps `effort: high`. The five skills that overwrite the catalog or spawn browser runs set `disable-model-invocation: true`, which keeps their descriptions out of context entirely until you invoke them; only the two cheap entry points (`status`, `verify`) stay listed so Claude can reach them. The plugin also ships **no session-level MCP server**, so no browser tool descriptions load into your main conversation. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Quickstart

```text
/qa-my-app:init                 # First-time bootstrap; builds QA-tests/
/qa-my-app:status               # Health + inventory snapshot (read-only)
/qa-my-app:sync                 # After code changes, reconcile catalog
/qa-my-app:scan                 # Force full rescan (backs up tasks first)
/qa-my-app:run T03              # Execute one task end-to-end
/qa-my-app:run-all              # Execute every task — parallel runners
/qa-my-app:run-all T01,T03,T07  # Subset by task id
/qa-my-app:run-all /customers   # Subset by route prefix
/qa-my-app:run-all failed       # Re-run only tasks whose last result was FAIL/BLOCKED
/qa-my-app:run-all changed      # Re-run only tasks whose route source is dirty

/qa-my-app:verify               # Test just what changed (this conversation + uncommitted diff)
/qa-my-app:verify PROJ-123      # Test against a Jira/issue ticket's acceptance criteria
/qa-my-app:verify --branch      # Verify the whole PR (everything different from main)
/qa-my-app:verify /customers    # Verify one route right now
```

Every `/qa-my-app:run`, `/qa-my-app:run-all`, or `/qa-my-app:verify` invocation writes a Markdown report at `QA-tests/results/runs/<runId>/report.md`. Open it while the run is in flight — `run-all` rewrites it after every state change, so it shows the queue draining (pending → dispatched → complete, with per-task verdicts, defects, and links to `result.md`). Once the run finishes, the same file is the canonical browse view for that run.

---

## What it can test

- **Auto-discovers your stack and routes.** Next.js, Remix, SvelteKit, Angular, Vue, Vite+React, Blazor, Flutter web, plain HTML — if it serves HTTP it's testable. Languages, package manager, build tool, UI libs, state stores, validators and existing test frameworks are detected too.
- **Drives every page in a real browser.** A dedicated browser MCP per agent, isolated contexts, every form field probed for validation, every modal opened, every destructive button rehearsed. Browser-engine agnostic — Playwright by default, with Chrome DevTools as a drop-in alternative (see [docs/browsers/](docs/browsers/README.md)).
- **Actually submits.** Happy-path tasks fill every field with real data and submit for real, then assert the observable result — the success toast, the new row, the error banner. Only destructive actions (delete/purge) are gated behind explicit authorization; their cancel path is always exercised.
- **Runs end-to-end at platform scale.** Parallel browser agents fan out across the whole app. A 30-route SPA full regression goes from ~40 minutes serial to ~7 minutes at `parallel_test_runners: 6`.
- **Handles authentication.** Anonymous, a saved Playwright login, or a different saved login per role — so a viewer's inability to reach an admin route is itself testable. See [Authenticating protected routes](#authenticating-protected-routes).
- **Files real defects.** Hook up GitHub, Jira, or Azure DevOps via MCP and the runner files failures directly as issues / tickets / work items with screenshots and reproduction steps attached.
- **Reviewable, replayable runs.** Every run lands in `QA-tests/results/runs/<UTC-timestamp>/` with a schema-rigid `result.md` per task, embedded screenshots, and an append-only `history.json`. Diff runs, find regressions by task id, ship a PR with the failing screenshots embedded.
- **A Markdown run report, zero setup.** Every run also writes `report.md`: totals, a per-item table with verdicts and links to each `result.md`, defects, verification failures and possible leftover data. It is rewritten as the run progresses, and it opens in any editor or on GitHub.

**At a glance:** 7 slash commands · 7 subagents · pluggable browser engine (Playwright default · Chrome DevTools) · 9 supported frameworks · 3 issue-tracker integrations · 85 automated tests for the plugin · strict-validated by CI on every push · zero test code to write.

### When to use QA My App

| Use it when… | Use something else when… |
|---|---|
| You want broad test coverage with zero test code | You need component-level unit tests — use Jest / Vitest |
| Your app is web-based and serves HTTP | You're testing a native binary, a CLI, or a mobile app |
| You want PR-reviewable regression diffs (same input → same plan → same outputs) | You need one-shot smoke checks with no persistence — use a Playwright recorder directly |
| You want a deterministic catalog committed to your repo | You want fully model-derived ad-hoc test plans on every run |
| You want every failure filed automatically as a GitHub / Jira / ADO defect | You don't have an issue tracker connected and don't want one |

---

## What happens during `/qa-my-app:init`

The init skill is the orchestrator. It runs in your main Claude Code session and fans work out to specialised subagents per the canonical Claude Code pattern ([sub-agents docs](https://code.claude.com/docs/en/sub-agents) — parallel research with focused workers reporting back). Phases are sequenced because each one depends on the previous, but the page-analysis and task-author phases parallelize internally.

| Phase | Who | What | Typical scale |
|---|---|---|---|
| **_pre-amble_** Stack & framework detection | the written procedure `plugin/skills/init/detect-stack.md` (followed in the skill's *Gather context first* step) | Detects framework, languages, runtime, package manager, build tool, monorepo flavor, UI libraries, state management, forms, validation libs, HTTP layer, styling, existing test/E2E frameworks. The full descriptor is persisted into `catalog.json.stack` at Phase 5. | seconds |
| **0. Install project-level browser agents** | main session | Writes `qa-page-analyzer.md` and `qa-test-runner.md` into the project's `.claude/agents/` directory from the templates in `plugin/skills/init/browser-agents.md` (left untouched if the user has customised them), and writes the `mcpServers` block for the selected `browser_engine`. These two agents declare inline `mcpServers` — a capability silently ignored on plugin-shipped agents per the [docs](https://code.claude.com/docs/en/sub-agents#scope-mcp-servers-to-a-subagent), so they must live at project scope for every parallel spawn to get its own browser process. Commit them so the whole team shares the same browser-agent versions. | seconds |
| **0.5. Saved logins per role** | main session | Only with `auth_mode = per-role`. Scaffolds `QA-tests/.qa-catalog/auth.local.json`, gitignores `QA-tests/.qa-catalog/state/`, and writes a `qa-page-analyzer-<slug>` / `qa-test-runner-<slug>` pair per role whose Playwright process loads that role's saved storage-state file. If any role has no saved file yet, asks (`AskUserQuestion`) whether to capture the logins now or continue with those roles analyzed anonymously and their tasks reported BLOCKED. | seconds |
| **1. Issue-tracker MCPs** | main session + `AskUserQuestion` | Detects existing MCP connections via `claude mcp list`, then asks (multi-select) whether to wire up **GitHub**, **Jira (Atlassian)**, or **Azure DevOps**. Prints the exact `claude mcp add` commands for the ones you pick — OAuth/PATs happen in your browser, never in the transcript. Skippable. | seconds |
| **2. Route discovery** | `qa-my-app:route-discoverer` (1×) | Walks the source tree, returns rich JSON per route: path, source file, requiresAuth, rolesAllowed, guards, httpMethods, dynamicParams, layoutChain, featureFlags. | tens of seconds |
| **3. Per-page deep analysis** | `qa-page-analyzer` (× `parallel_agents`, project-level) | Each instance starts its own dedicated browser process (engine per `browser_engine`) — true isolation, no shared cookies / localStorage. Navigates one route, reads the source for validation rules, drives every form/modal/button/dialog/tab/table read-only, captures console + network. Returns a deep element-inventory JSON. | minutes — dominant cost |
| **4. Task authoring** | `qa-my-app:test-author` (× `parallel_test_authors`) | Pure markdown. Converts each Page Analysis into one or more `QA-tests/tasks/T*.md` files using the enforced template (happy path + validation matrix + modal + button + edge cases). | tens of seconds |
| **4.5. User journeys** | `qa-my-app:journey-author` (1×) + `AskUserQuestion` | Proposes multi-page journeys from all page analyses, asks once, writes `QA-tests/journeys/J*.md`. | about a minute |
| **5. Catalog write** | main session | Writes `catalog.json` (with `stack`, `integrations` and `journeys` blocks), `catalog.md`, `routes/*.md`, and the drift baseline `.qa-catalog/baseline.json`. | seconds |
| **6. Summary receipt** | main session | Prints a **✓ checklist receipt** of everything created — framework + dev URL, routes discovered (protected / role-restricted), tasks authored, browser engine, catalog files, baseline recorded, issue trackers, saved logins — then points you at `/qa-my-app:run-all` and `/qa-my-app:status`. | seconds |

> ⚠️ **The first run takes longer.** Phase 3 opens every discovered route in a real browser, one batch at a time (`parallel_agents` wide). For a typical 30-route SPA, expect **5–20 minutes** on first run depending on dev-server warm-up, network latency, auth-wall handling, and how much validation probing each page needs. **Subsequent runs are incremental:** `/qa-my-app:sync` only re-analyses routes whose source changed since the recorded baseline.

Don't kill the session mid-init — the test-author phase writes files as analyses complete, so a partial init still produces partially-usable tasks, but the catalog won't be finalised until Phase 5.

---

## Connecting issue trackers (GitHub / Jira / Azure DevOps)

The plugin doesn't bundle the GitHub/Jira/ADO MCP servers because they each need user-specific tokens. The init skill walks you through `claude mcp add` for the ones you want at **user scope** (so the same connection works in every repo on your machine). Once connected, the `qa-test-runner` agent can:

- file defects directly as GitHub Issues / Jira tickets / ADO Work Items when a TC fails;
- link each task in `catalog.json` to the issue/epic that requested it;
- attach the run's `summary.md` and per-TC screenshots to a PR comment.

You can also wire them up later — the init Phase 1 question is just a convenience. To add them manually any time:

```bash
# GitHub (HTTP MCP, PAT-based)
claude mcp add --transport http --scope user github \
  https://api.githubcopilot.com/mcp/ \
  --header "Authorization: Bearer <YOUR_GITHUB_PAT>"

# Jira / Atlassian (HTTP MCP, OAuth in browser via /mcp)
claude mcp add --transport http --scope user atlassian https://mcp.atlassian.com/v2/mcp

# Azure DevOps (stdio MCP, PAT-based)
claude mcp add --transport stdio --scope user ado \
  --env ADO_PAT=<YOUR_ADO_PAT> --env ADO_ORG=<your-org> \
  -- npx -y @azure-devops/mcp-server
```

Verify with `/mcp`. The catalog's `integrations` block records which trackers are wired so the runner knows where to file defects.

---

## User journeys

Page tasks check each page on its own. A **journey** checks a goal that crosses pages: create a customer, find it in the list, open it, edit it, remove it. All stages run in **one browser session**, so each stage builds on the one before it, and a later stage reaches its page by clicking the way a user would. If the link between two pages is missing, the journey reports that as a defect instead of typing the URL.

**How they are found.** At `/qa-my-app:init` (Phase 4.5) the `journey-author` agent reads every page analysis and proposes journeys, most valuable first, up to `max_journeys`. You are asked once: write all, change the list, or skip journeys. `/qa-my-app:scan` repeats this from scratch (old journeys go to the backup folder and numbering restarts at J01); `/qa-my-app:sync` rewrites journeys on rescanned routes, removes those whose route is gone, and proposes new ones only for new routes. To get user journeys in an existing project, run `/qa-my-app:sync` — it proposes them once.

**The file.** `QA-tests/journeys/J01-customer-lifecycle.md` has a header table (with `Kind | journey`), a **Run data** section with a fixed value for every field, and `### TC-NN` stages. Each stage names its route, what it **Depends on**, and optionally a **Carry forward** value (a URL, an id) that a later stage uses. A final **Cleanup** stage deletes what the journey created.

**Run tags and cleanup.** Every record a run creates is named with a fixed-length run tag such as `QA-1216-142211-0071` (built by the rule in `plugin/skills/run/run-tag.md`), so later stages assert on that exact record. Cleanup always runs, even after a failure, and deletes only records carrying the tag, through the app's own delete. A journey never edits or deletes a record it did not create. When the app has no delete, the result lists the records under **Leftover data**; when a journey never reports back, the run summary lists it under **Possible leftover data** so you know where to look.

**Running them.** `/qa-my-app:run J01` runs one. `/qa-my-app:run-all` runs in two waves: page tasks first, then journeys, so a page task can never delete a record a journey is using. Filters: `journeys`, `tasks`, or ids such as `T01,J02`. `/qa-my-app:verify` rewrites and runs the journeys a change touches. Report rows carry a **Journey** badge.

**Limits.** One role per journey. Journeys never sign up, log in or type a password: they start already signed in from a saved login, or anonymous, and logged-in journeys need the Playwright engine. A run holds at most 999 items. Only journeys listed in `catalog.json` run. `max_journeys` caps how many are written; `0` turns journeys off: none are proposed, rewritten or run by `run-all` and `verify`; `/qa-my-app:run J01` still runs one, and `sync` still removes journeys whose route is gone.

---

## Generated layout in the target project

<details>
<summary><b>Full <code>QA-tests/</code> tree</b> (click to expand)</summary>

```
QA-tests/
├── catalog.json                       # machine-readable index (source of truth)
├── catalog.md                         # human-readable table by route
├── routes/
│   └── customers.md                   # raw Page Analysis per route (element inventory)
├── tasks/
│   ├── T01-customers-list.md          # one task per significant flow
│   ├── T02-customers-create.md
│   └── ...
├── journeys/
│   └── J01-customer-lifecycle.md      # one multi-page user journey (catalog key: journeys)
├── results/
│   ├── history.json                   # append-only run index
│   ├── latest.json                    # pointer to most recent run
│   ├── by-task/
│   │   └── T03-customers-edit/
│   │       └── latest.json            # pointer to most recent run that included this task
│   └── runs/
│       └── 2026-05-28T14-22-11Z/      # one folder per /qa-my-app:run[-all] invocation
│           ├── run.json               # run metadata + settings snapshot
│           ├── task-queue.json        # live task index (run-all only — source of truth during the run)
│           ├── report.md              # run report, rewritten as the run progresses
│           ├── summary.md             # cross-task summary table (written at end of run)
│           ├── J01-customer-lifecycle/    # journeys get a result folder like tasks
│           │   └── result.md
│           ├── T01-customers-list/
│           │   ├── result.md          # per-task result with embedded screenshots
│           │   ├── TC01-load.png
│           │   ├── TC02-name-empty.png
│           │   └── ...
│           └── T03-customers-edit/
│               └── ...
└── .qa-catalog/
    ├── baseline.json                  # git commit + source files the catalog was built from (drift baseline)
    └── backup-20251108-1530/          # created by /qa-my-app:scan before overwrite
```

</details>

### Task file template
Every task file is identical in shape (see [agents/test-author.md](plugin/agents/test-author.md)):

- Preconditions + required role
- Test data with concrete values
- `### TC-01` Happy path with numbered steps + assertions
- `### TC-02` Form validation matrix (one row per field × empty / pattern / max-length)
- `### TC-03` Modal coverage (cancel + confirm paths)
- `### TC-04` Button coverage (including destructive confirm + cancel)
- `### TC-05` Edge & negative cases
- Console + network expectations

### Result file schema
Every `result.md` is identical in shape (see [skills/init/browser-agents.md](plugin/skills/init/browser-agents.md)) and is checked by the supervisor against the written rules in [skills/run/result-check.md](plugin/skills/run/result-check.md) before the runner's output is accepted into the run. Excerpt:

```markdown
# T03-customers-edit: Edit customer — Result

| Field | Value |
|---|---|
| Result | PASS / FAIL |
| Task file | QA-tests/tasks/T03-customers-edit.md |
| Route | /customers/:id |
| Date (UTC) | 2026-05-28T14:23:02Z |
| Run id | 2026-05-28T14-22-11Z |
| Duration (s) | 41 |
| Role | admin |
| Browser channel | chromium |
| Headless | true |
| Screenshots | 8 |
| Console errors | 0 |
| Network failures | 0 |

## Test Case Results

### TC-01: Happy path — PASS
- Step 1: navigate to /customers/42 — page title is "Edit customer"
- Step 2: change email — toast "Saved"

### TC-02: Form validation — customer-form — PASS
| Field | Case | Expected | Actual | Result |
|---|---|---|---|---|
| email | pattern | "Invalid email" | "Invalid email" | ✓ |

## Screenshots
### TC-01
![Edit page loaded](TC01-load.png)
![After save](TC01-saved.png)

## Defects Found
- None
```

The supervisor reads it, following [skills/run/run-records.md](plugin/skills/run/run-records.md), to maintain `history.json` and the per-task `latest.json` pointers.

---

## Architecture

```mermaid
flowchart TD
    Init["/qa-my-app:init"] --> RD[route-discoverer<br/>AST / grep]
    RD --> PA[page-analyzer ×N<br/>Playwright MCP<br/>isolated browser]
    PA --> TA[test-author ×M<br/>enforced template]
    TA --> Catalog[(QA-tests/<br/>catalog.json + tasks/T*.md<br/>+ .qa-catalog/baseline.json)]
    Catalog --> Run["/qa-my-app:run-all"]
    Run --> Runners[test-runner ×N<br/>parallel, isolated browser each]
    Runners --> Results[(QA-tests/results/runs/&lt;runId&gt;/<br/>run.json · task-queue.json<br/>report.md · summary.md<br/>&lt;taskId&gt;/result.md + screenshots)]
    Results --> History[(history.json · latest.json<br/>by-task/*/latest.json)]
```

For the full component breakdown (every procedure, every agent, why each runs where it does), see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Drift detection (no hooks)

The plugin ships no hooks. Drift is reported on demand, by comparing the working tree with the git commit recorded in `QA-tests/.qa-catalog/baseline.json`:

| Command | What it does |
|---|---|
| `/qa-my-app:status` | Read-only snapshot: lists the cataloged source files that changed or were removed since the baseline. With no git, or no baseline (a catalog from 2.0.0), it says drift is unknown. Also warns about v1 browser-agent files, browser agents that do not load a saved login, a leftover Browserbase block (rotate that key), and an invalid login map. |
| `/qa-my-app:sync` | Re-analyses only the routes whose source changed since the baseline (and offers to record a baseline when there is none). Its pre-check also reinstalls any missing browser agents, including the per-role ones — it is the recovery command. |

---

## Subagents

| Agent | Scope | Purpose | Tools |
|---|---|---|---|
| `qa-my-app:route-discoverer` | plugin | Static route discovery + rich metadata (auth, roles, guards, HTTP methods, dynamic params, layout chain, feature flags). | `Read, Grep, Glob, Bash` |
| `qa-page-analyzer` | **project** (installed by `/qa-my-app:init`) | Browser-driving deep element inventory per route. Each spawn starts its own `npx @playwright/mcp@0.0.78` process — true process isolation, no shared state between parallel runs. | inherits all except `Write`, `Edit`, `MultiEdit`, and destructive Bash patterns (`rm -rf *`, `git push *`, `git reset --hard *`, `npm publish *`) |
| `qa-my-app:test-author` | plugin | Pure markdown — converts page analysis into task files using the enforced template. | `Read, Write, Edit, Glob` |
| `qa-test-runner` | **project** (installed by `/qa-my-app:init`) | Browser-driving execution of one task → date-stamped `result.md` with embedded screenshots. Designed for parallel fan-out, one isolated browser per runner. | inherits all except destructive Bash patterns (`rm -rf *`, `git push *`, `git reset --hard *`, `git commit *`, `npm publish *`) |
| `qa-my-app:journey-author` | plugin (effort high, pink) | Reads every page analysis, proposes multi-page user journeys and writes the confirmed ones to `QA-tests/journeys/J*.md`. Owns the journey template. Never drives a browser. | `Read, Write, Edit, Glob` |
| `qa-my-app:catalog-reconciler` | plugin | Plans add/update/delete for `catalog.json` from the drift report. | `Read, Grep, Glob` |
| `qa-my-app:result-reviewer` | plugin | Vision adjudicator — reads `result.md` claims and views the referenced screenshots, returning a per-task `confirmed`/`mismatch` verdict. Owns the canonical **Spot-check contract**; spawned by `run`/`run-all`/`verify` when a batch's spot-check image set exceeds 12 images. | `Read, Glob` |

> The two browser-driving agents live at project scope because plugin-shipped subagents cannot declare inline `mcpServers` (silently ignored per the [docs](https://code.claude.com/docs/en/sub-agents#scope-mcp-servers-to-a-subagent)). `/qa-my-app:init` Phase 0 copies them into `.claude/agents/` so every parallel spawn gets its own dedicated Playwright process. Commit them so the whole team shares the same browser-agent versions.

No agent sets `model` — they all use whatever model your session is on.

---

## Supported frameworks

| Framework | Route discovery strategy | Status |
|---|---|---|
| Next.js app dir | `app/**/page.{ts,tsx,js,jsx}` | ✅ |
| Next.js pages | `pages/**/*.{ts,tsx,js,jsx}` (excludes `_app`/`_document`/`_error`/`api`) | ✅ |
| Remix | `app/routes/**/*.{ts,tsx,js,jsx}` | ✅ |
| SvelteKit | `src/routes/**/+page.svelte` | ✅ |
| Angular | `*-routing.module.ts` + `provideRouter([{ path }])` | ✅ |
| Vue + Vue Router | `routes: [{ path }]` in `router/` | ✅ |
| Vite + React Router | `<Route path="…">` + `createBrowserRouter` | ✅ |
| Blazor (.NET) | every `*.razor` with `@page "…"` | ✅ |
| Flutter web | best-effort grep on `lib/**/*.dart` | ⚠ experimental |
| Plain HTML | every `**/*.html` outside `node_modules`/`dist`/`build` | ✅ |

Custom frameworks: add a rule to [skills/init/detect-stack.md](plugin/skills/init/detect-stack.md) and a strategy block to [agents/route-discoverer.md](plugin/agents/route-discoverer.md).

---

## Settings (`userConfig`)

All runtime knobs live in `plugin/.claude-plugin/plugin.json` and are editable via `/plugin`. None of them is a secret: the plugin stores no passwords or API keys. Logged-in testing uses saved Playwright login files (see [Authenticating protected routes](#authenticating-protected-routes)).

| Setting | Default | Purpose |
|---|---|---|
| `dev_url` | _empty_ | Override framework-detected dev URL. |
| `parallel_agents` | `3` | Concurrent `page-analyzer` agents during init/scan/sync (1–12). |
| `parallel_test_authors` | `4` | Concurrent `test-author` agents during init/scan/sync (1–16). |
| `parallel_test_runners` | `3` | Concurrent `test-runner` agents during `/qa-my-app:run-all` (1–12). |
| `browser_engine` | `playwright` | Browser-automation engine the browser agents drive: `playwright` (default, all browsers, full fidelity, the only engine that supports logged-in testing) or `chrome-devtools` (Chrome-only, perf + Lighthouse; protected pages report BLOCKED). See [docs/browsers/](docs/browsers/README.md). |
| `browser_channel` | `chromium` | `chromium`, `chrome`, `msedge`, `firefox`, `webkit` (`chrome-devtools` supports Chrome only). |
| `browser_headless` | `true` | Set false to watch agents work. |
| `settle_ms` | `5000` | Wait after navigation before snapshot (0–60000). |
| `auth_mode` | `none` | `none` / `storage-state` / `per-role`. See [Authenticating protected routes](#authenticating-protected-routes). |
| `auth_storage_state_path` | _empty_ | Playwright storage-state JSON file you saved after logging in yourself; used when `auth_mode = storage-state`. Loaded by the browser process; never read by Claude. Keep it gitignored. |
| `default_role` | `anonymous` | Assumed role when guards don't restrict. |
| `available_roles` | _empty_ | Multi-value list (`multiple: true`) of roles the app supports — cross-referenced against route guards. |
| `task_depth` | `deep` | `deep` / `standard` / `smoke`. |
| `max_tasks_per_route` | `6` | Upper bound the test-author enforces (1–20). |
| `max_journeys` | `8` | Upper bound on multi-page user journeys the `journey-author` writes (0–30). `0` turns journeys off: none are proposed, rewritten or run by `run-all` and `verify`; `/qa-my-app:run J01` still runs one, and `sync` still removes journeys whose route is gone. |
| `exclude_globs` | _empty_ | Multi-value list (`multiple: true`) of globs to skip during route discovery (e.g. `**/storybook/**`, `**/__tests__/**`). |

---

## Authenticating protected routes

QA My App never asks for or handles passwords. You log in to your app yourself, save the browser's storage state (cookies + localStorage) to a file, and the Playwright browser process loads that file when it starts. Claude never reads the file. Because the session is loaded by the browser, httpOnly session cookies work.

There are three `auth_mode` values:

| `auth_mode` | Behaviour |
|---|---|
| `none` | Every route is tested anonymously. Protected pages report BLOCKED. |
| `storage-state` | One saved login (`auth_storage_state_path`) is used for every protected route: init and sync write `--isolated --storage-state <path>` into the base `qa-page-analyzer` / `qa-test-runner` agents. If the path is empty, init warns and protected pages report BLOCKED. |
| `per-role` | A saved login per role, listed in `QA-tests/.qa-catalog/auth.local.json`. `/qa-my-app:init` (Phase 0.5) writes a `qa-page-analyzer-<slug>` / `qa-test-runner-<slug>` agent pair per role (`<slug>` is the role name lowercased, other characters replaced by `-`) whose Playwright process starts with `--storage-state <that role's file>`. |

To capture a storage state, follow [Playwright's authentication guide](https://playwright.dev/docs/auth): log in once per role and save the state to `QA-tests/.qa-catalog/state/<role>.json`. Never commit a saved login. In `per-role` mode `/qa-my-app:init` adds `QA-tests/.qa-catalog/state/` to `.gitignore`; in `storage-state` mode, add your own storage-state file to `.gitignore`. If you change `auth_mode` or `auth_storage_state_path` later, delete the browser agent files in `.claude/agents/` (`qa-page-analyzer*.md`, `qa-test-runner*.md`) and run `/qa-my-app:sync` (or `/qa-my-app:init` in a project without `QA-tests/` yet).

`auth.local.json` (version 2) maps roles to saved logins:

```json
{
  "version": 2,
  "defaultRole": "anonymous",
  "roles": {
    "anonymous": { "authMode": "none" },
    "admin": { "authMode": "storage-state", "storageStatePath": "QA-tests/.qa-catalog/state/admin.json" }
  }
}
```

Paths resolve from the project root. Check what resolves with `/qa-my-app:status`.

Limits and fallbacks:

- **Playwright only.** On `chrome-devtools`, every non-anonymous task is reported BLOCKED with `DEF-needs-playwright-<slug>` (and its route is analyzed anonymously); switch `browser_engine` to `playwright` for logged-in testing.
- **No browser is spawned for a login that cannot be used.** Before each spawn the skill checks the role: a missing or colliding saved-login file gives `DEF-no-login-state-<slug>`, and a missing or outdated browser agent (one whose frontmatter `args:` does not load `--storage-state`) gives `DEF-missing-role-agent-<slug>`. The task is BLOCKED — the skill writes a verified `result.md` itself — and a route analysis falls back to an anonymous analyzer. Nothing is ever logged in as the wrong role.
- **Expired sessions.** When a saved session has expired, the runner reports the task BLOCKED with `DEF-session-expired-<role>` until you save a fresh state.
- **Recovery.** Delete the outdated `.claude/agents/qa-page-analyzer*.md` / `qa-test-runner*.md` files and run `/qa-my-app:sync` (its pre-check always reinstalls the missing base and per-role agents). Use `/qa-my-app:init` only in a project without `QA-tests/` yet. `/qa-my-app:status` warns about v1 agent files, agents that do not load a saved login, and an invalid login map.
- Login-page "valid credentials" cases report BLOCKED, because there is no password to type.

---

## Browser engines

QA My App is **browser-engine agnostic**. The two browser-driving agents talk to a browser through an MCP server declared inline in their frontmatter, so swapping that one block swaps the engine. Pick one with the `browser_engine` setting; `/qa-my-app:init` (and `/qa-my-app:sync`) writes the matching `mcpServers` block into `.claude/agents/`.

| Engine (`browser_engine`) | MCP server | Browsers | Runs where | Best for |
|---|---|---|---|---|
| `playwright` *(default)* | `@playwright/mcp` | Chromium, Chrome, Edge, Firefox, WebKit | Local process per spawn | **Default.** Full screenshot / console / network fidelity, cross-browser, isolated local processes. |
| `chrome-devtools` | `chrome-devtools-mcp` | Chrome / Chrome for Testing only | Local process per spawn | DevTools-grade performance traces, Lighthouse audits, deep network + console. |

**To switch engines:** set `browser_engine` in `/plugin`, then delete the browser agent files in `.claude/agents/` and run `/qa-my-app:sync` (or `/qa-my-app:init` in a project without `QA-tests/` yet) (or edit the `mcpServers:` block in those files and commit). Full per-engine setup, requirements, and caveats live in **[docs/browsers/](docs/browsers/README.md)**:

- [Playwright (default)](docs/browsers/playwright.md)
- [Chrome DevTools](docs/browsers/chrome-devtools.md)

> Both engines expose the screenshot, console and network primitives the `result.md` schema needs. Choose `playwright` for logged-in testing.

---

## Fewer permission prompts (optional)

Because the plugin itself pre-approves nothing beyond reading files, Claude Code asks before it writes under `QA-tests/` or `.claude/agents/`, or runs a git or date command. To approve the routine ones once, add this to your project's own `.claude/settings.json`:

```json
{
  "permissions": {
    "allow": [
      "Edit(QA-tests/**)",
      "Edit(.claude/agents/qa-*.md)",
      "Bash(date -u *)",
      "Bash(git status --porcelain*)",
      "Bash(git rev-parse *)",
      "Bash(git diff --name-only *)",
      "Bash(git diff --cached --name-only)",
      "Bash(git merge-base *)",
      "Bash(git symbolic-ref *)"
    ]
  }
}
```

The Edit rules also cover writing new files in those places. Tracker setup commands (`claude mcp …`) are still asked each time, on purpose.

The plugin itself pre-approves nothing beyond reading files, because the plugin directory requires that of organizations that aren't Verified.

---

## Customization

| Want to… | Edit |
|---|---|
| Change task markdown template | [agents/test-author.md](plugin/agents/test-author.md) |
| Change result.md schema | [skills/init/browser-agents.md](plugin/skills/init/browser-agents.md) (update [skills/run/result-check.md](plugin/skills/run/result-check.md) and [skills/run/run-records.md](plugin/skills/run/run-records.md) to match) |
| Add a framework | [skills/init/detect-stack.md](plugin/skills/init/detect-stack.md) + [agents/route-discoverer.md](plugin/agents/route-discoverer.md) |
| Change what a journey looks like or how one is found | [agents/journey-author.md](plugin/agents/journey-author.md); how the runner executes one is **Journey mode** in [skills/init/browser-agents.md](plugin/skills/init/browser-agents.md); run tags come from [skills/run/run-tag.md](plugin/skills/run/run-tag.md) |
| Change validation-probing depth | the `qa-page-analyzer` block in [skills/init/browser-agents.md](plugin/skills/init/browser-agents.md) |
| Change the run report layout | the *Write the run report* procedure in [skills/run/run-records.md](plugin/skills/run/run-records.md) |
| Change parallel batch sizes | `/plugin` → `parallel_agents` / `parallel_test_authors` / `parallel_test_runners` |
| Switch task depth | `/plugin` → `task_depth` |

---

## Claude Code compliance notes

The plugin is validated against the published Claude Code contract (manifest, skill, sub-agent references) and by the directory profile. Verified properties:

- Validation passes in both modes CI runs: `claude plugin validate .` checks `marketplace.json` (schema, duplicate names, source-path traversal, version match), and `claude plugin validate ./plugin/.claude-plugin/plugin.json` checks the plugin manifest, and `claude plugin validate ./plugin --profile directory` runs the local subset of the plugin directory's rules. The first two run with `--strict` in CI (or equivalently via `npx -y @anthropic-ai/claude-code plugin validate …` from a clean shell without a global `claude` install).
- Self-marketplace: `.claude-plugin/marketplace.json` (its entry points at `./plugin`) follows the documented [marketplace schema](https://code.claude.com/docs/en/plugin-marketplaces) so the same repo is both the plugin source and a one-plugin catalog. Users install via `/plugin marketplace add elwizard33/qa-my-app` + `/plugin install qa-my-app@qa-my-app` — the canonical flow ([docs](https://code.claude.com/docs/en/discover-plugins)).
- **Orchestration follows the canonical "parallel research" pattern** from the [sub-agents docs](https://code.claude.com/docs/en/sub-agents): main session = supervisor, focused subagents run in parallel and report results back. Agent teams ([docs](https://code.claude.com/docs/en/agent-teams)) were considered and rejected — they're flagged experimental, require an env-flag opt-in, and the split-pane mode needs tmux or iTerm2 ("isn’t supported in VS Code’s integrated terminal, Windows Terminal, or Ghostty"). For uniform, non-conversational work like "drive each route and write a result.md" the subagent fan-out gives the same parallelism at a fraction of the token cost and zero environmental dependencies.
- No subagent sets `model` (inheriting is the default) — the user's session model is honored, never hardcoded.
- Plugin-shipped subagents omit the banned frontmatter fields (`hooks`, `mcpServers`, `permissionMode`). The two browser-driving agents (`qa-page-analyzer`, `qa-test-runner`) declare inline `mcpServers` — a capability silently ignored on plugin agents per the [docs](https://code.claude.com/docs/en/sub-agents#scope-mcp-servers-to-a-subagent) — so they run at **project scope**. To stop them from *also* loading as broken plugin-namespaced duplicates (`qa-my-app:qa-page-analyzer` with no browser, wasting session context), `plugin.json` declares an explicit `agents` allowlist of only the five true plugin subagents (`route-discoverer`, `test-author`, `journey-author`, `catalog-reconciler`, `result-reviewer`). The two browser agents' templates live in `plugin/skills/init/browser-agents.md`, and `/qa-my-app:init` Phase 0 writes them into `.claude/agents/`. Pointing the `agents` allowlist into the default `agents/` folder raises no `/doctor` warning per the [reference](https://code.claude.com/docs/en/plugins-reference#path-behavior-rules).
- Invocation control is scoped to risk. The five skills that overwrite the catalog or spawn browser runs (`init`, `scan`, `sync`, `run`, `run-all`) set `disable-model-invocation: true` so Claude can't auto-trigger a destructive or costly operation; the read-only `status` and the change-scoped `verify` omit it so Claude can reach them from natural phrasing. Per the [skills docs](https://code.claude.com/docs/en/skills#control-who-invokes-a-skill), that flag also removes a skill's description from context entirely — which is why the five manual-only skills carry **no** `when_to_use` block at all (trigger phrases there could never fire); only the two model-invocable skills (`status`, `verify`) declare one.
- Every skill's `allowed-tools` is exactly `Read, Grep, Glob`: the plugin pre-approves nothing beyond reading files, because the plugin directory requires that of organizations that aren't Verified. Anything else (writing under `QA-tests/`, the read-only git commands) asks for your approval; see [Fewer permission prompts](#fewer-permission-prompts-optional).
- **Every verdict is checked twice.** By the written checks in [skills/run/result-check.md](plugin/skills/run/result-check.md) (schema, verdict consistency, screenshot count cross-checks — blocking `issues`; suspicious-verdict signals like `PASS with console errors` — non-blocking `warnings`), then visually: the runner inspects each screenshot as it captures it, and the skills' **vision spot-check** (canonical contract in [agents/result-reviewer.md](plugin/agents/result-reviewer.md)) compares the images to the claims in `result.md` — in-conversation for small batches, fanned out to `qa-my-app:result-reviewer` above 12 images. A mismatch flows through the same one-retry path as a schema failure.
- The plugin ships only Markdown, JSON and PNG files — no scripts, no hooks, no inline shell, no `#!` or `.sh` files, no remote MCP server and no credential handling; `tests/directory-policy.test.mjs` enforces this over `plugin/`.
- Every reference to a procedure file uses `${CLAUDE_PLUGIN_ROOT}` so the plugin works regardless of install location.
- Subagents cannot spawn other subagents (per Claude docs). The parallel run-all orchestrator therefore lives in the **skill** layer (main session), which fans work out to N `qa-test-runner` subagents in batches.
- The repo's guard tests — the directory-policy rules over `plugin/`, the layout and release documents, and the dev tools — are **85 tests** under [`tests/`](tests/), run in CI on every push. Built on the stdlib [`node:test`](https://nodejs.org/api/test.html) runner, so the repo keeps its zero-dependency posture: `npm test` needs no install. The checks the plugin performs at run time are written procedures that Claude follows, so they are not covered by unit tests; the guard tests check their structure instead.
- Issue-tracker MCPs (GitHub/Jira/ADO) are configured by the user at user-scope via `claude mcp add`, per [MCP docs](https://code.claude.com/docs/en/mcp). The plugin only prompts and prints the commands — it never stores credentials in the manifest.

---

## License

MIT

---

## Status

- **Version:** [3.0.0](CHANGELOG.md) — pinned, bumped on every release.
- **CI:** strict-validated on every push and PR (see the [Validate plugin](https://github.com/elwizard33/qa-my-app/actions/workflows/validate.yml) workflow).
- **Audits:** 11 enterprise-hardening passes against the Claude Code docs + most-installed community plugins. See [docs/AUDIT.md](docs/AUDIT.md) for the running log — every finding has a stable `F-NNN` id.
- **Roadmap:** track new findings + deferred work in the [audit log](docs/AUDIT.md) (deferred items carry the ⚠️ Open status).
- **Contributing:** see [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [AGENTS.md](AGENTS.md).

## Star history

[![Star History Chart](https://api.star-history.com/svg?repos=elwizard33/qa-my-app&type=Date)](https://www.star-history.com/#elwizard33/qa-my-app&Date)
