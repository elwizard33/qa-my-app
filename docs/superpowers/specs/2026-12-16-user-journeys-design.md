# User journeys and run-tagged test data — qa-my-app v2.0.0

**Date:** 2026-12-16
**Status:** Draft for approval
**Ships in:** v2.0.0 (same release as the directory-policy remediation; not yet pushed)

## Intent

Make QA My App test the way a person uses an app: across pages, carrying what they just did forward. Today every test is page-scoped — the analyzer inventories one route, the author writes tasks for that route, and each runner executes one task in a fresh browser and exits. Nothing checks that the customer created on one page shows up in the list, opens in the detail page, can be edited, and can be used elsewhere. Those cross-page breaks are what real users hit and what page-scoped tests cannot see.

## Goals

1. **Journeys are a first-class test unit**: a multi-page flow, executed in one browser session, where each stage builds on the previous one.
2. **Journeys are discovered automatically** from what the plugin already knows (page analyses, links, forms, tables, API calls) and **confirmed by the user** before they are written.
3. **Every record a run creates is identifiable**: it carries a run tag, later stages assert on that exact record, and the journey removes it at the end.
4. Journeys reuse the existing result format, mechanical gate, vision spot-check, dashboard, history, role dispatch and change-scoping. No new slash command.
5. Everything stays inside the directory-policy rules already enforced by `tests/directory-policy.test.mjs`.

## Non-goals

- Exploratory (unscripted, goal-driven) testing — a later, separate command.
- Cross-role journeys (user submits → admin approves). One role per journey in this release.
- Journeys that sign up or log in. QA My App handles no passwords; a journey starts already signed in (saved login) or anonymous.
- Keyboard-only, back/refresh, double-submit, small-viewport behaviours as systematic coverage (later). Journeys do navigate by clicking, see Design §3.
- Cleanup for page-scoped tasks. They adopt the run tag but keep today's behaviour otherwise.
- API-level seeding or teardown. All setup and cleanup happen through the app's own UI.

## Anti-goals

- A journey editing or deleting data it did not create.
- Cleanup deleting anything whose visible identifier does not contain this run's exact tag.
- Journeys that are page tasks stapled together (same page checks, no carried state).
- Non-repeatable runs: a failed journey must be re-runnable with the same file and give the same steps.

## Constraints

- AGENTS.md rules: `model: inherit`; `effort` raised only with a reasoning justification; new plugin agents go in the `agents` allowlist and the color table; `${CLAUDE_PLUGIN_ROOT}` paths; no hooks, inline shell, `#!` files or credentials.
- The role-dispatch block is byte-identical in six skills (enforced by test); any wording change is applied to all six.
- `verify-result.mjs` is the authority on result validity; a journey result must pass it unchanged in shape.
- Never write to `QA-tests/tasks/*.md` during a run; the same applies to `QA-tests/journeys/*.md`.

## Approaches

- **A. Journeys as their own test files, authored by a new agent, executed by the existing runner — chosen (user).** Reuses the gate, vision check, dashboard and history. Cost: one new plugin agent, one new file type.
- B. Chain existing page tasks in one browser — rejected: page tasks were not written to pass data forward; chains would be fragile.
- C. Goal-driven exploration with no script — deferred: closest to a human, but not repeatable.

## Design

### 1. Artifacts

```
QA-tests/
├─ journeys/J<NN>-<slug>.md      new — one file per journey (input contract for the runner)
├─ catalog.json                  gains "journeys": [...]
├─ catalog.md                    gains a Journeys table
└─ results/runs/<runId>/J<NN>-<slug>/result.md   same shape as a task result
```

`catalog.json` gains an optional top-level array (catalog `version` stays 3; older catalogs without it are valid):

```json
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
```

### 2. Journey file template (enforced, like the task template)

```markdown
# J<NN>-<slug>: <Human title — the user's goal>

| Field | Value |
|---|---|
| Kind | journey |
| Routes | `<route>` → `<route>` → … |
| Sources | `<sourceFile>`, … |
| Requires auth | yes / no |
| Required role | <exact role name, or `anonymous`> |
| Creates data | yes / no |
| Destructive | yes (cleanup deletes its own records) / no |
| Stages | <N> |

## Preconditions
- App running at `<devUrl>`
- <role>
- <seed data the journey only reads, if any>

## Run data
Every record this journey creates is named with `{runTag}`:
- `customerName = "{runTag} Acme Ltd"`
- `customerEmail = "qa+{runTagLower}@example.test"`
- <other fields: fixed valid values>

## Stages

### TC-01: <stage goal, e.g. "Create the customer">
- Route: `<route>` — <how the user gets here: "open directly" for the first stage; "click **Customers** in the sidebar" afterwards>
- Depends on: none
1. <numbered steps with exact labels and Run data values>
2. Assert: <concrete observable outcome>
- Carry forward: `customerUrl` = the URL after redirect; `customerName`

### TC-02: <"Find it in the list">
- Route: `<route>` — <click path>
- Depends on: TC-01
1. …
2. Assert: a row containing `{runTag} Acme Ltd` is visible.

### TC-NN: Cleanup
- Depends on: none (always runs)
1. For each record this journey created (identified by `{runTag}`): delete it through `<exact UI path>`; confirm the dialog.
2. Assert: no row containing `{runTag}` remains in `<table>`.

## Assertions
- [ ] No console errors at any stage.
- [ ] No failed network requests except where a stage expects one.

## Screenshots required
- One per stage, after its last assertion.
```

Rules for the template:
- 3 to 8 stages plus Cleanup. Every stage after the first names the stage(s) it depends on.
- Only the first stage opens a URL directly. Later stages reach their page **the way a user would**: clicking the link, menu item, row or button the analysis recorded. If no click path exists between two pages, the journey says so in that stage ("no link from A to B — open directly") — that gap is itself a finding the runner records as a warning line in the stage.
- If the app has no delete for a created record, the Cleanup stage is replaced by a `## Leftover data` note listing what will remain, and `Destructive` is `no`.
- A journey never edits or deletes a record it did not create. A journey that only reads (search → open → navigate) has `Creates data: no` and no Cleanup.
- A field that cannot hold the tag (numeric, too short, strict pattern) keeps a fixed valid value; at least one human-visible identifying field per created record must carry it. If none can, the journey is not authored for that entity.

### 3. Authoring — new plugin agent `journey-author`

- Plugin scope (`qa-my-app:journey-author`), `model: inherit`, `effort: high` (it reasons across every page analysis to infer which pages form one user goal — the same class of inference as the analyzer), tools `Read, Write, Edit, Glob`, color `pink`. Added to the `agents` allowlist in `plugin.json` and to the AGENTS.md tables.
- Two modes, selected by `mode` in its payload:
  - **`propose`** — input: catalog routes, the list of `QA-tests/routes/*.md` analysis files, `settings.maxJourneys`, roles, existing journey ids/titles (so it never proposes a duplicate) and optional `userJourneys` (free-text journeys the user asked for). Output: JSON only — `[{ "slug", "title", "role", "routes": [...], "stages": ["Create the customer", …], "createsData", "why" }]`, most valuable first, at most `maxJourneys`.
  - **`write`** — input: the confirmed proposals (or, for updates, existing journey ids to rewrite), plus optional `acceptanceCriteria` and `changedSummary` from `/qa-my-app:verify`. When criteria are supplied, the journey file gets the same `## Acceptance criteria` table tasks use, listing only the criteria its stages prove; the runner reports them in the result as it does for tasks. Reads the analyses and the route source files, writes `QA-tests/journeys/J<NN>-<slug>.md` from the template, returns `[{ id, file, role, routes, sourceFiles, createsData }]` for the catalog.
- How it finds journeys (priority order): (1) **entity lifecycle** — a form that creates something + a table that lists it + a detail/edit route + a delete action, linked by shared API resource paths, `links`, `rowActions` and dynamic-param routes; (2) **multi-step processes** — wizards, checkout-like sequences, a form whose success redirects to another form; (3) **find-then-act** — search/filter on a list, open a result, act on it; (4) **navigation paths** across top-level sections for a role. It prefers fewer, longer journeys over many trivial ones and never proposes a journey confined to one route (that is a page task).
- Analyzer change (small): the page-analysis JSON gains two optional hints so journeys link reliably — `forms[].submit.onSuccess` (the route the app goes to after a successful submit, or `"stays"`, read from source; `null` if unknown) and `tables[].rowLink` (the route pattern a row opens, or `null`). The analyzer still never submits valid data.

### 4. Where journeys are created and kept current

- **`/qa-my-app:init`** — new phase after task authoring: spawn `journey-author` in `propose` mode; print the proposals as a numbered list (title, routes, stages); ask one `AskUserQuestion`: *Write all N proposed journeys* / *Let me change the list* (then the user says in their own words which to drop and what to add; re-propose once with `userJourneys`) / *Skip journeys*. Then spawn `write`, add `journeys` to the catalog and `catalog.md`, and count them in the receipt. `max_journeys = 0` skips the phase.
- **`/qa-my-app:scan`** — same as init, rewriting all journeys (backed up with tasks).
- **`/qa-my-app:sync`** — after routes are rescanned: every journey whose `routes` include a rescanned route is rewritten (`write` with its id); a journey whose route was removed is deleted and reported; if new routes were discovered, run `propose` for journeys touching them and ask the same question. (As shipped: sync also proposes once for a catalog with no `journeys` key — one written before journeys existed — and records `"journeys": []` if none are written.)
- **`/qa-my-app:verify`** — `change-scope.mjs` additionally returns `affectedJourneys` (journeys whose `sourceFiles` include a changed file, or whose `routes` include an affected route). After refreshing the affected page tasks, verify rewrites those journeys (`write` mode, passing any ticket criteria) and runs them after the tasks. Verify **never proposes new journeys** and never asks the journey question — it is the fast inner loop and can be invoked by Claude on its own; new journeys come from init, scan and sync only.
- New `userConfig`: `max_journeys` (number, default 8, min 0, max 30): "Upper bound on user journeys authored. 0 disables journeys."

### 5. Running journeys

- **Ids and selection.** Journey ids start with `J`. `/qa-my-app:run <id>` looks in `QA-tests/tasks/` then `QA-tests/journeys/`. `/qa-my-app:run-all` builds its universe from both; queue entries carry `"kind": "task" | "journey"`. Filters: `J01,J03`; `journeys` (all journeys); `tasks` (page tasks only); a route prefix matches journeys whose `routes` include it; `failed` and `changed` work for both kinds. The interactive question gains one row: "Journeys — N". (As shipped: `run` and `run-all` resolve journeys through the catalog's `journeys` entries — a journey file with no catalog entry is never run.)
- **Run tag.** New script `plugin/scripts/run-tag.mjs <runId> <seq> [--attempt N]` prints JSON `{ "runTag": "QA-1216-142211-0071", "runTagLower": "qa-1216-142211-0071" }`: `QA-` + month-day + `-` + hour-minute-second from the run id + `-` + `<seq>` zero-padded to three digits + the attempt digit (default 1). `<seq>` is the item's 1-based position in this run's work list (1–999), so two items in a run never share a tag even if their ids share a prefix; attempt is 1–9. Every tag has the same length, so no tag is a substring of another — "contains the exact run tag" is a safe match. The orchestrator computes it per dispatch, stores it on the queue entry (`runTags: [...]`, one per attempt) and passes `runTag` / `runTagLower` in the runner payload (page tasks and journeys alike). `run`, `run-all` and `verify` get the `Bash(node …/run-tag.mjs *)` grant.
- **Page tasks adopt the tag.** The task template's `Test data` rule changes from the informal `{runId}` example to: every created record's identifying field uses `{runTag}` / `{runTagLower}`. The runner substitutes both placeholders everywhere in a task or journey file before executing.
- **Runner — journey mode** (file has `| Kind | journey |`):
  - Stages run strictly in order in the one browser session; the runner never restarts the browser between stages.
  - It follows each stage's click path; it opens a URL directly only where the stage says so.
  - It records carried values as they are observed and uses them in later stages.
  - A stage whose `Depends on` includes a FAILED or BLOCKED stage is not attempted: it is marked BLOCKED with `depends on TC-NN`.
  - **Cleanup always runs**, whatever failed earlier, for records the journey did create. It deletes only records whose visible identifier contains the exact `runTag` — or one of `previousRunTags`, the tags of this item's earlier attempts in the same run, which the orchestrator passes on a retry so a second attempt also removes what the first left behind; this is the explicit authorization the runner's destructive-action rule requires. A cleanup that cannot remove a record is a FAIL of that stage with `DEF-cleanup-<slug>`.
  - `result.md` uses the existing schema — one `### TC-NN: … — PASS|FAIL|BLOCKED` per stage — plus a `| Kind | journey |` header row, a `## Carried values` table (name → value) and, when anything created remains, a `## Leftover data` list.
  - `maxTurns` for the runner rises from 80 to 120 (journeys are longer); `effort` stays `medium` — the journey file is as prescriptive as a task.
- **Scheduling.** `run-all` and `verify` run in two waves: all page tasks first, then all journeys. Within each wave items run in parallel under `parallel_test_runners`. Page tasks (which may exercise delete buttons on arbitrary rows) therefore never run while a journey is mid-flight; journeys are safe alongside each other because of unique tags and the "own records only" rule.
- **Attempts that never report.** If a journey attempt returns no valid `result.md` (turn limit, crash, stopped run), its Cleanup did not run. The orchestrator then (a) passes that attempt's tag in `previousRunTags` on the retry, and (b) if the final attempt also fails verification, adds a `## Possible leftover data` section to `summary.md` listing each such journey and the tags to search for. Nothing created is ever silently unaccounted for.
- **Roles.** A journey has one `Required role`; the dispatch block treats a journey exactly like a task (its wording changes from "For a task" to "For a task or journey", in all six copies). A journey whose role has no usable saved login gets the existing BLOCKED fallback.
- **Gate.** `verify-result.mjs` parses the optional `Kind` row (`parsed.kind`) and counts `## Leftover data` items (`parsed.leftovers`), and adds two non-blocking warnings for journey results: a journey with created data that has neither a `Cleanup` stage nor a `## Leftover data` section; and any stage marked BLOCKED for a dependency (so the vision check prioritises the stage that caused it). Blocking rules are unchanged.
- **Vision spot-check.** Unchanged contract; for a journey the image set is each FAIL/BLOCKED stage's screenshot plus the last stage's and the Cleanup's.
- **Dashboard and history.** `render-report.mjs` shows a "Journey" badge on rows whose queue entry has `kind: "journey"`; `results-index.mjs` already keys by folder id and needs only tests proving `J…` ids index correctly. `status.mjs` reports the journey count and how many touch protected routes.

### 6. Docs

- CHANGELOG `[2.0.0]` → Added: journeys, `journey-author`, run tags, `max_journeys`, journey filters.
- README, plugin README, site (new guide page "User journeys" + commands/settings/subagents/how-it-works updates), `docs/ARCHITECTURE.md`, AGENTS.md (component table, color table, allowlist note, "Where to look first": journey template lives in `journey-author.md`).

### 7. Verification

- New/extended tests: `run-tag.test.mjs` (format, attempt suffix, odd ids, bad run id → non-zero exit); `change-scope` returns `affectedJourneys`; `status` counts journeys; `verify-result` accepts a journey result, parses `kind`/`leftovers`, emits the two warnings; `results-index` and `render-report` handle `J…` ids and the badge; `directory-policy`: `journey-author` is in the allowlist, the dispatch block is still identical, and all existing guards pass.
- `claude plugin validate` (three forms) passes; the docs site builds.
- Manual (user): on a sample app, init proposes sensible journeys; one journey runs end to end, leaves no tagged records, and a deliberately broken middle stage yields FAIL + dependent BLOCKED + Cleanup still run.

## Left to the builder (plan author)

- Exact prose of `journey-author.md` beyond the rules above, and the proposal print format.
- Whether the dashboard badge is a column or an inline label.
- Exact wording of the two new verify-result warnings.
- How `sync` words the "journey removed because its route is gone" report line.

## Calls I made (flagged for review)

1. Scope is journeys + run-tagged data (the two items agreed). Exploratory testing, human-behaviour checks, cross-role journeys and journeys-from-docs stay out of v2.0.0.
2. Journeys never sign up or log in.
3. Cleanup is through the app's UI only and only for run-tagged records; no delete UI → leftovers are listed, not hidden.
4. Page tasks adopt the run tag but get no cleanup.
5. `max_journeys` default 8; 3–8 stages per journey.
6. Runner `maxTurns` 80 → 120; `journey-author` at `effort: high`.
7. Catalog `version` stays 3 (`journeys` is optional).
8. Two waves — page tasks, then journeys — instead of mixing them, so a page task's delete can't hit a journey's record. Costs some wall-clock time.
9. Run tags are fixed-length and built from the run id + the item's position in the run + the attempt, not from the task id.
10. A retry cleans up the previous attempt's records; journeys that never report are listed under "Possible leftover data" in the run summary.
11. `/qa-my-app:verify` rewrites and runs affected journeys but never proposes new ones.
