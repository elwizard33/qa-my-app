# Check a test result

Checks one `result.md` written by a test runner against the canonical schema, so the supervisor knows the task was really completed before it records it. It has blocking `issues` (the result is invalid) and non-blocking `warnings` (they tell the vision spot-check which results to look at first). Do not re-validate the schema any other way: the verdict below is the authority.

## Inputs

- `runDir` — the task's result folder, `<runRoot>/<taskId>`. `taskId` is its last path segment. If the caller gives no folder, the output is `{"valid":false,"issues":["missing target dir argument"]}`; stop.
- The file `<runDir>/result.md`.

## Steps

1. Start with `issues = []`, `warnings = []` and `parsed` as described in step 2 (counts `0`, `defects` `[]`, `kind` `"task"`, the rest `null`).
2. Glob `<runDir>/result.md`. If it does not exist, the output is `{"taskId":"<taskId>","valid":false,"issues":["result.md missing"],"parsed":<parsed>}`; stop. In that output `parsed` has `result`, `taskFile`, `route`, `date`, `runId`, `durationSec`, `consoleErrors`, `networkFailures` and `browserEngine` all `null`; `tcCount`, `passCount`, `failCount`, `blockedCount`, `screenshotsClaimed`, `screenshotsOnDisk` and `leftovers` all `0`; `defects` `[]`; `kind` `"task"`. (There is no `warnings` key in this output.) Otherwise Read it.
3. **Header table.** The header is a Markdown table of `| Label | Value |` rows. Each of these labels must have a row with a non-empty value; for each one that does not, add the issue `header field missing: <label>`: `Result`, `Task file`, `Route`, `Date (UTC)`, `Run id`, `Duration (s)`, `Screenshots`, `Console errors`, `Network failures`.
4. Fill `parsed` from the rows: `result`, `taskFile`, `route`, `date`, `runId` are the values as text (null when the row is missing). `durationSec`, `screenshotsClaimed`, `consoleErrors`, `networkFailures` are the values read as numbers (`0` when missing or not a number). `browserEngine` is the value of an optional `Browser engine` row (trimmed), else `null`. `kind` is `"journey"` when a `Kind` row has the value `journey`, else `"task"`. `leftovers` is the number of bullet lines (`-` or `*`) under an optional `## Leftover data` heading, up to the next `##` heading, whose text is not `none`.
5. **Verdict.** Let `verdict` be the `Result` value in upper case. If it is not `PASS`, `FAIL` or `BLOCKED`, add the issue `top-level Result is "<Result value>" (expected PASS|FAIL|BLOCKED)`; when the `Result` row is missing, `<Result value>` prints as `null`. Set `parsed.result` to `verdict` when it is not empty.
6. **Test cases.** Every heading of the form `### TC-<number> … — <verdict>` that ends with ` — PASS`, ` — FAIL` or ` — BLOCKED` (an em dash) is a test case. Set `tcCount` to how many there are and `passCount`, `failCount`, `blockedCount` to how many have each verdict. If `tcCount` is `0`, add the issue ``no `### TC-NN ... — PASS|FAIL|BLOCKED` headers found``.
7. **Consistency.** If `failCount` is above `0` and `parsed.result` is `PASS`, add `top-level Result is PASS but <failCount> TC(s) failed`. If `tcCount` is above `0`, `passCount` equals `tcCount` and `parsed.result` is not `PASS`, add `all <tcCount> TCs passed but top-level Result is <parsed.result>`.
8. **Screenshots.** Find every embedded image `![alt](path)` whose path ends in png, jpg, jpeg or webp (any case); these are the references, `refs`. Strip a leading `./` from each reference before matching it. Glob each one, resolved from `<runDir>` (the folder holding `result.md`); extensions compare case-insensitively, so when a reference ends in upper-case letters (for example the PNG form) Glob it exactly as written, and when Glob finds nothing for a lower-case one, also try its upper-case extension. The ones Glob does not find are missing; if any, add `screenshot file(s) missing on disk: <the paths, comma-separated>`. Then Glob the image files directly inside `<runDir>` (this folder only, not subfolders) with the patterns star-dot-png, star-dot-jpg, star-dot-jpeg and star-dot-webp, each in lower case and in upper case, and set `screenshotsOnDisk` to how many files that finds; call it `onDisk`. Then:
   - `screenshotsClaimed` above `0` and no references → `Screenshots header claims <screenshotsClaimed> but result.md has no ![](...) references`.
   - Otherwise, at least one reference but fewer than `screenshotsClaimed` → `Screenshots header claims <screenshotsClaimed> but result.md embeds only <number of references>`.
   - `screenshotsClaimed` above `0` and `onDisk` below it → `Screenshots header claims <screenshotsClaimed> but only <onDisk> image file(s) exist on disk`.
9. **Defects.** Take the text under the `## Defects Found` heading (to the end of the file). Every distinct token of the form `DEF-…` or `ERR-…` (letters, digits, `.`, `_`, `-` after the prefix) goes into `parsed.defects`, in order of first appearance. If `parsed.result` is `FAIL`, `defects` is empty and that text has no bullet line `- none` (a line starting `-` then `none`, any case), add `Result is FAIL but Defects Found section has no DEF-/ERR- ids and is not explicitly 'None'`.
10. **Warnings** (these never change `valid`). Let `engineCaptures` be true when `parsed.browserEngine` contains `playwright` or `chrome-devtools` (any case).
    - Journey results (`kind` is `journey`): for each `### TC-NN` section whose verdict is BLOCKED and whose own text before its first `##` sub-heading matches `depends on TC-<number>` (any case), add `TC-NN blocked by a dependency — review the stage it depends on first`. Also, when the file has a `## Carried values` heading but no `### TC-<number>: Cleanup` heading and no `## Leftover data` heading, add `journey created data but has no Cleanup stage and no Leftover data section`.
    - `verdict` is PASS and `consoleErrors` is above `0` → `top-level PASS with <consoleErrors> console error(s) — prioritize in the vision spot-check`.
    - `engineCaptures`, `verdict` PASS, `screenshotsClaimed` `0` and `onDisk` `0` → `PASS with zero screenshots on the <browserEngine> engine — no visual evidence to confirm`.
    - `engineCaptures`, `verdict` FAIL and `onDisk` `0` → `FAIL with no screenshot evidence on the <browserEngine> engine — vision spot-check cannot confirm`.
11. `valid` is true exactly when `issues` is empty. Report the JSON below. Trust `valid` and `issues`; keep `warnings` for the vision spot-check, which sets how many images to read (see the Spot-check contract in `agents/result-reviewer.md`).

## Output

One line of JSON:

```json
{"taskId":"T03-customers-create","valid":true,"issues":[],"warnings":[],"parsed":{"result":"PASS","taskFile":"QA-tests/tasks/T03-customers-create.md","route":"/customers","date":"2026-12-16T10:00:00Z","runId":"2026-12-16T10-00-00Z","durationSec":42,"tcCount":3,"passCount":3,"failCount":0,"blockedCount":0,"screenshotsClaimed":3,"screenshotsOnDisk":3,"consoleErrors":0,"networkFailures":0,"defects":[],"browserEngine":"playwright","kind":"task","leftovers":0}}
```

`valid` is `false` when `issues` is not empty. The `issues` and `warnings` arrays hold the exact strings given in the steps above. When the check stops early (no folder, or `result.md` missing) the shapes are the ones in steps 1 and 2.

Two script checks are not reproduced because Glob and Read cannot measure bytes: the "suspiciously small screenshot (under 1 KiB)" warning and the "all embedded screenshots are byte-identical" warning. The vision spot-check, which reads the images, covers blank and stale captures instead.
