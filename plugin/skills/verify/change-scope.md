# Resolve what a change affects

Works out which cataloged routes, tasks and journeys a set of changed source files touches, for `/qa-my-app:verify`. It maps changed files onto `catalog.routes[].sourceFile` and `layoutChain`, and onto `catalog.journeys[].sourceFiles`. It only reads: it never runs app code and never writes a file. Matching is plain string comparison between paths; do not check the file system for the changed files.

## Inputs

- `QA-tests/catalog.json`.
- The source of the changed files — one of:
  - **default** (the caller gave no source): everything dirty against `HEAD` — staged, unstaged and untracked files.
  - **staged**: only staged changes.
  - **branch** `[<base>]`: everything different from `<base>` — committed, working-tree and untracked changes. `<base>` is optional.
  - **files** `<a,b,c>`: an explicit list of files, comma or space separated. Git is not used.

## Steps

1. Read `QA-tests/catalog.json` with `limit: 1`. If the Read fails with a "file does not exist" error, the result is `{ "changedFiles": [], "affectedRoutes": [], "affectedJourneys": [], "unmatched": [], "noCatalog": true }`; stop. Then Read the whole file. If it does not parse as JSON, the result is `{"error":"no-catalog"}`; stop.
2. Collect the changed files. Every git command below is run with Bash on its own, one command per call, and is read-only. If a git command fails or prints nothing (for example the project is not a git repository), treat its output as empty and carry on.
   - **files:** split the given text on commas and whitespace. No git.
   - **staged:** run `git diff --cached --name-only`. Each output line is one file.
   - **branch:**
     1. Find `<base>`. If the caller gave one that does not start with `--`, use it. Otherwise run `git symbolic-ref --quiet --short refs/remotes/origin/HEAD`; if it prints a name, that is the base. If it prints nothing, run `git rev-parse --verify --quiet main`; if that prints something the base is `main`, otherwise the base is `master`.
     2. Run `git merge-base <base> HEAD`. Its one-line output is `<merge-base>`. If it fails, use `<base>` in its place.
     3. Run `git diff --name-only <merge-base>` (committed and working-tree changes against the branch point).
     4. Run `git status --porcelain --untracked-files=all` and use the untracked entries (see below).
     The changed files are the union of steps 3 and 4.
   - **default:** run `git diff --name-only HEAD`, then `git diff --cached --name-only`, then `git status --porcelain --untracked-files=all` and use the untracked entries. The changed files are the union of the three.
   - **Untracked entries.** In `git status --porcelain` output, each line is two status letters, a space, then the path. Take only the lines that start with `??`, and use the path after that prefix. A path wrapped in double quotes is unquoted, and its backslash escapes resolved, before it is used. (A rename `old -> new` shows only in tracked lines, which this step does not read. `git diff --name-only` lists only the new name of a renamed file, so take the old name from the rename line of `git status --porcelain` when it matters. Quoted paths in `git diff --name-only` output are unquoted the same way as porcelain paths.)
3. Normalise every path: trim spaces, replace each backslash with `/`, drop empty entries and drop duplicates (keep the first occurrence's order). This list is `changedFiles`.
4. **Routes.** Go through `catalog.routes` in order (none if it is missing). Normalise the route's `sourceFile` (as in step 3) and each entry of its `layoutChain` (an empty list when missing). A route is affected when:
   - its `sourceFile` is in `changedFiles` — reason `"source"`; otherwise
   - any `layoutChain` entry is in `changedFiles` — reason `"layout"`.
   For each affected route add `{ "path": <route path>, "sourceFile": <the route's sourceFile as written>, "tasks": <the route's tasks, or []>, "reason": <reason> }` to `affectedRoutes`. Remember its normalised `sourceFile` and its normalised layout files as matched.
5. **Journeys.** Go through `catalog.journeys` in order, when it is an array; skip any entry that is not an object. Let `routes` be the journey's `routes` array (or `[]`). Let `sources` be the string entries of its `sourceFiles` array (or `[]`), normalised as in step 3. Let `hit` be the entries of `sources` that are in `changedFiles`.
   - `hit` is not empty → reason `"source"`.
   - otherwise, any entry of `routes` equals the `path` of an affected route from step 4 → reason `"route"`.
   - otherwise the journey is not affected; go on to the next.
   Mark every entry of `hit` as matched. Add `{ "id": <id>, "file": <file, or null>, "role": <role, or null>, "routes": <routes>, "reason": <reason> }` to `affectedJourneys`.
6. `unmatched` is the entries of `changedFiles` that were not marked matched in steps 4 and 5 (in `changedFiles` order). Layout-only or shared files that no route lists are therefore unmatched.
7. Return the output below. Never run a browser and never write a file.

## Output

One JSON object with exactly these fields:

```json
{
  "changedFiles": ["app/customers/page.tsx", "lib/utils.ts"],
  "affectedRoutes": [
    { "path": "/customers", "sourceFile": "app/customers/page.tsx", "tasks": ["T01-customers-list"], "reason": "source" }
  ],
  "affectedJourneys": [
    { "id": "J01-create-customer", "file": "QA-tests/journeys/J01-create-customer.md", "role": "admin", "routes": ["/customers"], "reason": "route" }
  ],
  "unmatched": ["lib/utils.ts"],
  "noCatalog": false
}
```

`reason` is `"source"` or `"layout"` for a route and `"source"` or `"route"` for a journey. Other shapes: `{ "changedFiles": [], "affectedRoutes": [], "affectedJourneys": [], "unmatched": [], "noCatalog": true }` when there is no catalog, and `{"error":"no-catalog"}` when the catalog cannot be parsed.
