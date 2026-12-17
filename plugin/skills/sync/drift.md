# Record the baseline and report drift

Drift means "source files the catalog was built from have changed since". The catalog remembers the git commit it was built at (the baseline) and compares the working tree against it. Nothing is hashed.

This file holds two procedures: **Record the baseline** (run at the end of init, scan and sync) and **Drift report** (run by sync, status and run-all). Every path is the repo-root-relative, forward-slash form git prints. Run each git command as its own Bash call, with nothing else on the line, and only these exact commands.

## Record the baseline

### Inputs

- `files` — the list of analyzed source files: every route's `sourceFile`, plus the layout and shared source files the catalog or the route analyses list. The caller passes it.

### Steps

1. Sort `files` and remove duplicates.
2. Run `git rev-parse HEAD` with Bash. Keep the printed sha as `commit`. If the command fails (not a git repository, or no commit yet), set `commit` to `null`, set `dirtyAtBaseline` to `[]` and skip step 3.
3. Run `git status --porcelain` with Bash. Each line is a two-character status, a space, then a path (for a rename `old -> new`, use both paths). `dirtyAtBaseline` is the entries of `files` that appear in that output, sorted. They were already modified when the baseline was taken, so they count as stale until the baseline is re-recorded. If the command fails, set `commit` to `null` and `dirtyAtBaseline` to `[]`.
4. Create `QA-tests/.qa-catalog/` if needed and Write `QA-tests/.qa-catalog/baseline.json` (replace any existing file).
5. Tell the caller the result: `✓ baseline recorded at <first 7 characters of commit>`, or `✓ baseline recorded (no git — drift detection off)` when `commit` is `null`.

### Output

A file listed in `dirtyAtBaseline` stays stale until the baseline is recorded again (sync does this at its end).

The file `QA-tests/.qa-catalog/baseline.json`:

```json
{
  "version": 3,
  "commit": "<sha>",
  "dirtyAtBaseline": ["<files from the list that git status reports>"],
  "files": ["<every analyzed source file, sorted>"]
}
```

With no git: `"commit": null` and `"dirtyAtBaseline": []`.

## Drift report

### Inputs

- `QA-tests/catalog.json` and `QA-tests/.qa-catalog/baseline.json`.
- Paths are relative to the git repository root. If the project root is a subdirectory of the repository, git paths carry a prefix: a git path matches a baseline file when it equals it or ends with `/` + the baseline file.
- Optional: the notice flag. When the caller asks for the one-line notice (status, run-all), also produce the notice text.

### Steps

1. Read `QA-tests/catalog.json` with `limit: 1`. If the Read fails with a "file does not exist" error, the report is `{"error":"no-catalog"}`; stop.
2. Read `QA-tests/.qa-catalog/baseline.json` with `limit: 1`. If it does not exist (a catalog written before v3 has none), the report is `"baseline": "missing"` with empty `stale`, `removed` and `added`; skip to step 7.
3. Read both files. If `baseline.json` cannot be parsed, treat it as missing (step 2). If its `commit` is `null`, the report is `"baseline": "no-git"` with empty lists; skip to step 7.
4. Run `git diff --name-only <commit>` with Bash. Then run `git status --porcelain` with Bash (for a rename `old -> new`, use both paths). Paths in `git status --porcelain` output wrapped in double quotes are unquoted, and their backslash escapes resolved, before comparing; for a rename line `R  old -> new` both names count as changed. If either command fails (for example the commit no longer exists after a history rewrite), treat the baseline as `"no-git"` and skip to step 7.
5. **Stale** — the entries of the baseline `files` that appear in either command's output or in `dirtyAtBaseline`. For each catalog route that has that `sourceFile`, report `{ "path": "<route path>", "sourceFile": "<file>" }` — one entry per route, so several routes sharing a `sourceFile` each get an entry. A stale file that is no route's `sourceFile` (a layout or shared file) produces no entry.
6. **Removed** — the entries of the baseline `files` (only those are checked) that no longer exist. To test one, Read the file with `limit: 1`; a "file does not exist" error means it was removed. Never Glob a literal path: route files contain `[id]`, `[...slug]`, `(group)` and `{}`, which Glob treats as pattern syntax. Report them like stale entries (one entry per catalog route with that `sourceFile`; a removed file that is no route's `sourceFile` produces no entry). A file that is removed is never also stale.
7. **Added** — always `[]` here. This procedure only detects drift in files that are already cataloged. The authoritative list of added routes is produced by the `route-discoverer` subagent during `/qa-my-app:sync`.
8. Set `"baseline"` to `"ok"` (or to `"missing"` / `"no-git"` as decided above).
9. **Notice text.** Let `driftCount` be the number of `stale` entries plus the number of `removed` entries (routes only).
   - `baseline` is `missing` or `no-git`: `Drift unknown — no baseline recorded. Run /qa-my-app:sync.`
   - `driftCount` is `0`: `[qa-my-app] up to date`
   - otherwise: `[qa-my-app] ⚠ <driftCount> route(s) drifted — run /qa-my-app:sync`
   - For a fuller human-readable report: `[qa-my-app] <driftCount> drift(s) detected:`, then one line `  ~ <path>  (<sourceFile>)` per stale entry and one line `  - <path>  (<sourceFile>)` per removed entry, then `Run /qa-my-app:sync to reconcile.`

### Output

```json
{
  "baseline": "ok",
  "stale":   [{ "path": "/customers", "sourceFile": "app/customers/page.tsx" }],
  "removed": [{ "path": "/legacy", "sourceFile": "app/legacy/page.tsx" }],
  "added":   []
}
```

Other shapes: `{"error":"no-catalog"}`; and `{"baseline":"missing","stale":[],"removed":[],"added":[]}` (also `"no-git"`).
