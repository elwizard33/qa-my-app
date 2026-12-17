# Record a run: results index and run report

Two procedures for the records a run leaves behind. **Append the run to the index** updates the history under `QA-tests/results/`. **Write the run report** writes `<runRoot>/report.md`, a Markdown view of the run that is rewritten after every queue change while the run is live and once more at the end. Neither one changes `QA-tests/tasks/*.md` or `QA-tests/journeys/*.md`.

Both use the current UTC time: Run `date -u +%Y-%m-%dT%H:%M:%SZ` with Bash (on its own, nothing else on the line) and use its output. Only if the command is refused or fails, derive the time from the run id (`YYYY-MM-DDTHH-MM-SSZ` becomes `YYYY-MM-DDTHH:MM:SSZ`) or the latest item time in the queue and write that same value — never invent a time. Write times as UTC ISO-8601 to the second, ending in `Z`.

## Inputs

- `runRoot` — the run's folder, `QA-tests/results/runs/<runId>` (relative to the project root). `runId` is its last path segment. If the folder does not exist (Glob `<runRoot>/*` finds nothing and Reading `<runRoot>/run.json` with `limit: 1` gives a "file does not exist" error), stop with `runRoot not found: <runRoot>`.
- Files in `runRoot`, read only: `run.json`, `task-queue.json`, `summary.md`, and `<taskId>/result.md` for each item.

## Append the run to the index

Appends one entry for the run to the history and moves the pointers. Every write is an append or a pointer update — never destructive. Appending the same run twice must not add a second history entry.

### Steps

1. Read `<runRoot>/run.json` (a missing file or one that does not parse counts as `{"runId":"<runId>","tasks":[]}`). Keep its `startedAt`, `filter` and `settingsSnapshot` (each `null` when absent).
2. Glob `<runRoot>/*/result.md`. Each match is one item; its `taskId` is the name of the folder that holds it. Go through them in name order.
3. Read each `result.md` and take these values from its header table rows (`| Label | Value |`; labels are matched ignoring case):
   - `result` — the `Result` value in upper case when it is `PASS`, `FAIL` or `BLOCKED`, otherwise `UNKNOWN`.
   - `screenshots`, `consoleErrors`, `networkFailures`, `duration` — the numbers in the `Screenshots`, `Console errors`, `Network failures` and `Duration (s)` rows; `0` when the row is missing or not a number.
   - `route` — the `Route` value, trimmed; `""` when missing.
4. Build one task record per item: `taskId`, `runId`, `runDir` (`<runRoot>/<taskId>`), `resultMd` (`<runRoot>/<taskId>/result.md`), `summaryMd` (`<runRoot>/summary.md` when that file exists — Read it with `limit: 1`, and a "file does not exist" error means it is missing — otherwise `null`), then the values from step 3. Paths are relative to the project root with `/` separators.
5. Build the run summary (the **entry**): `runId`; `startedAt` and `filter` and `settingsSnapshot` from step 1; `finishedAt` = the current UTC time (the clock command above), otherwise (only if it failed) the latest item `finishedAt` in `<runRoot>/task-queue.json`, otherwise the run's start derived from the run id; `totals` — `tasks` (number of records), `pass`, `fail`, `blocked` (records with that `result`; `UNKNOWN` counts in none of them), and `screenshots`, `consoleErrors`, `networkFailures` (sums over the records); and `tasks` = the records.
6. History. Read `QA-tests/results/history.json`. If it is missing or does not parse, start from `{"version":1,"runs":[]}`. If `runs` already has an entry whose `runId` is this run's, replace that entry with the new one in the same position; otherwise add the new entry at the end. Write the file back as indented JSON. (The Write tool creates missing folders.)
7. Latest pointer. Write `QA-tests/results/latest.json` as `{"runId":"<runId>","summaryMd":<the first record's summaryMd, or null when there are no records>}`.
8. Per-item pointers. For each record write `QA-tests/results/by-task/<taskId>/latest.json` with `taskId`, `runId`, `result`, `resultMd`, `screenshots`, `consoleErrors`, `networkFailures`, `duration`, `route`.
9. Tell the user: `[qa-my-app] indexed run <runId>: <pass> pass / <fail> fail / <blocked> blocked (<tasks> tasks)`.

### Output

The three kinds of file written, with the entry shape (indented JSON):

```json
{
  "version": 1,
  "runs": [
    {
      "runId": "2026-12-16T14-22-11Z",
      "startedAt": "2026-12-16T14:22:11Z",
      "finishedAt": "2026-12-16T14:31:40Z",
      "filter": "interactive",
      "settingsSnapshot": null,
      "totals": { "tasks": 1, "pass": 1, "fail": 0, "blocked": 0, "screenshots": 5, "consoleErrors": 0, "networkFailures": 0 },
      "tasks": [
        {
          "taskId": "T01-customers-list",
          "runId": "2026-12-16T14-22-11Z",
          "runDir": "QA-tests/results/runs/2026-12-16T14-22-11Z/T01-customers-list",
          "resultMd": "QA-tests/results/runs/2026-12-16T14-22-11Z/T01-customers-list/result.md",
          "summaryMd": "QA-tests/results/runs/2026-12-16T14-22-11Z/summary.md",
          "result": "PASS",
          "screenshots": 5,
          "consoleErrors": 0,
          "networkFailures": 0,
          "duration": 22,
          "route": "/customers"
        }
      ]
    }
  ]
}
```

`QA-tests/results/latest.json` is `{"runId":"…","summaryMd":"…" or null}`. `QA-tests/results/by-task/<taskId>/latest.json` is `{"taskId","runId","result","resultMd","screenshots","consoleErrors","networkFailures","duration","route"}`.

## Write the run report

Writes `<runRoot>/report.md` from the run's own files. It can be written at any moment — after every queue change while the run is live, at the end, and again on an old run — and always gives the same file for the same inputs apart from the `Updated` time.

### Steps

1. Get the items. If Reading `<runRoot>/task-queue.json` succeeds (a "file does not exist" error means it is missing) and it parses and has a `tasks` list, use that list (each item has `taskId`, `kind`, `route`, `status`, `attempt`, `startedAt`, `finishedAt`, `verdict`, `tcCount`, `passCount`, `failCount`, `blockedCount`, `screenshots`, `consoleErrors`, `networkFailures`, `defects`, `verificationIssues`, `runTags`) and its `runId` and `updatedAt`. Otherwise read `<runRoot>/run.json`; if it has no `tasks` list either, stop with `no task-queue.json or run.json found in <runRoot>`. When falling back to `run.json`, `runId` = `run.runId`, or the run folder's name when absent, and `Updated` = the clock command's output, else (only if it failed) `run.startedAt`. From `run.json` build one item per entry of its `tasks`: `taskId`; `kind` from the entry, else `journey` when the id matches `J` followed by a digit, else `task`; `route` from the `Route` row of its `result.md` (else the entry's `route`, else empty); read `<runRoot>/<taskId>/result.md` if it exists (use the result-file Glob from step 6): when it has a `Result` of `PASS`, `FAIL` or `BLOCKED` the item has `status` `complete`, `attempt` `1`, that `verdict`, `finishedAt` = `run.json`'s `finishedAt`, and the counts below; otherwise `status` `pending`, `attempt` `0`, no verdict. `startedAt` = `run.json`'s `startedAt`. The counts come from the result: `tcCount`, `passCount`, `failCount`, `blockedCount` from its `### TC-<n> … — PASS|FAIL|BLOCKED` headings (an em dash; `tcCount` unknown when there are none), and `screenshots`, `consoleErrors`, `networkFailures` from the `Screenshots`, `Console errors`, `Network failures` header rows. `defects` and `verificationIssues` are empty.
2. Read `<runRoot>/run.json` (a "file does not exist" error means it is missing; for `startedAt` and `filter`; both unknown when absent).
3. Count the items. `Total` = number of items. `Pass` = items with `status` `complete` and `verdict` `PASS`. `Fail` = `complete` and `FAIL`. `Blocked` = `complete` and `BLOCKED`, plus items with `status` `failed-verification`. `Pending` = items with `status` `pending`. `In flight` = items with `status` `dispatched` or `verifying`.
4. `Status` is `finished` when `Total` is above 0 and `In flight` and `Pending` are both 0; otherwise `running`. `Updated` is the current UTC time (the clock command at the top of this file); Run time is `—` when neither the current time nor any item `finishedAt` is known; for a finished run it is instead the latest `finishedAt` among the items, or the queue's `updatedAt` when none has one.
5. Write `<runRoot>/report.md` with exactly the layout in Output. Write `n` as the real counts. When `Total` is 0, the Results table has the single row `| — | — | — | — | — | — |` and `Status` is `running`.
6. One Results row per item, in queue order. `Item` is the `taskId`. `Kind` is `journey` or `task`. `Route` is the route, or `—`. `Verdict` is the item's `verdict` when it has one, otherwise its `status` word (`pending`, `dispatched`, `verifying`). `Attempts` is `attempt` (0 when missing). `Result` is a link `[result.md](<taskId>/result.md)` when `<runRoot>/<taskId>/result.md` is among the results of one Glob with the pattern `<runRoot>/*/result.md` (run it once for the whole report and match items against its results; never Glob a literal path), otherwise `—`.
7. `## Defects found`: every distinct defect id over all items' `defects` (use the entry's `id`, else its `title`, else its text), one bullet each as `- <id> — <taskId of the first item that listed it>`. Write `None.` when there are none.
8. `## Verification failures`: for each item whose `verificationIssues` is not empty, a bullet `- <taskId> (attempt <attempt>):` followed by one indented bullet per issue. Write `None.` when there are none.
9. `## Possible leftover data`: for each item of `kind` `journey` whose `status` is `failed-verification`, or whose `status` is not `complete` while the report's `Status` is `finished`, a bullet `- <taskId> — no valid result after <attempt> attempt(s); search the app for records containing <its runTags, joined with " or ">`. Omit the `; search the app for records containing …` clause when its `runTags` list is empty. Never list pending or in-flight journeys of a running run. Also add, for any journey whose `result.md` has a `## Leftover data` heading, one bullet per non-`none` line under it. Write `None.` when there are none.
10. `## Per-item figures`: one row per item with `Item`, `Status` (the item's `status`), `TCs (P / F / B)` (`<passCount> / <failCount> / <blockedCount>` when `tcCount` is known, else `—`), `Console / Net` (`<consoleErrors> / <networkFailures>` when either is known, else `—`), `Duration` (from `startedAt` to `finishedAt` as `Ns`, `Nm Ns` or `Nh Nm Ns`; `—` when either is missing or the order is wrong) and `Defects` (its defect ids, comma-separated, or `—`).
11. `## Screenshots`: for each item whose `result.md` embeds images (`![alt](path)` ending in png, jpg, jpeg or webp), a bullet `- <taskId> — <count> screenshot(s): ` then the paths that exist on disk written as plain relative text `<taskId>/<path>` — no backticks and no Markdown image syntax. To find which exist, per item run pattern Globs over that item's folder `<runRoot>/<taskId>` for image files (the extensions png, jpg, jpeg and webp, each in lower case and in upper case) and intersect the results with the embedded paths (strip a leading `./`); never Glob a literal path and never Read an image. When an item embeds images and none of them is found, write `- <taskId> — referenced screenshots missing on disk` instead. Write `None.` when no item has any.
12. Do not open anything; the report is a file the user reads.

### Output

`<runRoot>/report.md`:

```markdown
# QA My App run — <runId>

Status: <running | finished> · Updated: <UTC ISO time>

Started: <run.json startedAt or —> · Filter: <run.json filter or —> · In flight: <n> · Run time: <start to Updated, as Ns / Nm Ns / Nh Nm Ns, or —>

| Total | Pass | Fail | Blocked | Pending |
|---|---|---|---|---|
| n | n | n | n | n |

## Results

| Item | Kind | Route | Verdict | Attempts | Result |
|---|---|---|---|---|---|
| T01-customers-list | task | /customers | PASS | 1 | [result.md](T01-customers-list/result.md) |

## Defects found

None.

## Verification failures

None.

## Possible leftover data

None.

## Per-item figures

| Item | Status | TCs (P / F / B) | Console / Net | Duration | Defects |
|---|---|---|---|---|---|
| T01-customers-list | complete | 3 / 0 / 0 | 0 / 0 | 22s | — |

## Screenshots

None.
```
