---
title: Commands
description: The /qa-my-app slash commands.
---

| Command | What it does |
|---|---|
| `/qa-my-app:init` | First-time bootstrap. Detects the framework, discovers routes, analyzes every page in a browser, authors tasks, proposes multi-page [user journeys](/qa-my-app/guides/journeys/) (asking once) and writes the catalog. For `per-role` logins it writes a browser-agent pair per role and asks whether to capture missing saved logins before analysis. Ends with a ✓ checklist receipt. |
| `/qa-my-app:status` | Read-only health + inventory snapshot: browser-agent install state, catalog framework/route/task/journey counts, configured issue trackers, drift vs. source, and the last run's pass/fail/blocked totals. Also warns about v1 browser-agent files, browser agents that do not load a saved login, a leftover Browserbase block (rotate that key), and an invalid login map. |
| `/qa-my-app:sync` | Incremental reconciler — only re-analyses routes whose source changed since the recorded git baseline, and finds new route files. In a project without git, drift detection is off: use `/qa-my-app:scan` instead. Its pre-check also reinstalls any missing browser agents, including the per-role ones — it is the recovery command. Journeys on rescanned routes are rewritten, journeys whose route is gone are removed, and new routes can get new journeys within the remaining `max_journeys`. A catalog written before journeys existed gets one journey proposal. |
| `/qa-my-app:scan` | Force a full rescan (backs up `tasks/` and `journeys/` first; journey numbering restarts at J01). |
| `/qa-my-app:run <id>` | Execute a single task or journey (for example `J01`) end-to-end → `result.md` + screenshots. |
| `/qa-my-app:run-all [filter]` | Execute many tasks and journeys in parallel, with verification + retry. Page tasks run first, journeys second. |
| `/qa-my-app:verify [scope]` | Test only what changed (or what a ticket asks for). Re-authors the affected tasks, rewrites the journeys a change touches (it never proposes new ones), and runs them, reporting pass/fail **per acceptance criterion**. The fast inner-loop counterpart to `run-all`. |

## Who can invoke what

`status` and `verify` are **model-invocable**: you can type them, or just ask in plain language —
"is QA set up?", "verify what I changed", "does my change work?" — and Claude will reach for them.

The other five rewrite the catalog or spawn long browser runs, so they set
`disable-model-invocation: true` and only ever run when **you** type them. Claude will never decide
on its own to re-baseline your catalog or kick off a full regression.

## `/qa-my-app:run-all` filters

```text
/qa-my-app:run-all              # every task
/qa-my-app:run-all T01,T03,T07  # subset by task id
/qa-my-app:run-all T01,J02      # tasks and journeys mixed
/qa-my-app:run-all journeys     # every journey
/qa-my-app:run-all tasks        # every page task, no journeys
/qa-my-app:run-all /customers   # subset by route prefix (journeys that include the route too)
/qa-my-app:run-all failed       # only items whose last result was FAIL/BLOCKED
/qa-my-app:run-all changed      # only items whose route source is dirty
```

A run is limited to 999 items; narrow the filter if you have more. The run summary adds a **Possible leftover data** section when a journey's cleanup may not have run. See [User journeys](/qa-my-app/guides/journeys/).

## `/qa-my-app:verify` scope

```text
/qa-my-app:verify               # default: this conversation + the uncommitted git diff
/qa-my-app:verify PROJ-123      # a connected tracker's ticket — pulls its acceptance criteria
/qa-my-app:verify --branch      # everything different from main (verify the whole PR)
/qa-my-app:verify --branch dev  # everything different from <base>
/qa-my-app:verify --staged      # only staged changes
/qa-my-app:verify /customers    # one route
/qa-my-app:verify app/foo.tsx   # the route(s) a file backs
```

`verify` maps changed source files onto the catalog (the procedure in `skills/verify/change-scope.md`), re-authors only the affected tasks and journeys (`affectedJourneys`) so they reflect the current page, then runs them. When `max_journeys` is `0`, journeys are skipped. A change that touches only a journey's files still runs that journey. When a ticket is given and a Jira / GitHub / Azure DevOps MCP is connected, its acceptance criteria become checked assertions and the report says how many were verified.

Each `run`, `run-all`, and `verify` invocation writes a Markdown report at `QA-tests/results/runs/<runId>/report.md`. Open it while a run is in flight to watch the queue drain; `run-all` rewrites it after every state change.

## Why the supervisor lives in the skill layer

Subagents cannot spawn other subagents (per Claude docs). The `run-all` parallel orchestrator therefore lives in the **skill** (main session), which fans work out to N `qa-test-runner` subagents in batches, awaits each batch, verifies each `result.md` against the schema **and against its screenshot evidence (the vision spot-check)**, retries failed verifications once, and then writes the cross-task `summary.md`.
