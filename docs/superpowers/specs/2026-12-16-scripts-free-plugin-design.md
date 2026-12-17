# Scripts-free plugin (v3.0.0) — design

Status: approved 2026-12-16.

## Why

Commit `4d78415` (v2.0.0) was refused by the Claude plugin directory. The organization is not Verified, and for such organizations the directory now refuses:

1. any `allowed-tools` entry beyond plain `Read`, `Grep`, `Glob`, `LS`;
2. any file that is not Markdown, text, JSON, YAML or a PNG/JPEG/GIF/WebP/ICO image (so no `.mjs`, no `.html`), and more than 500 KiB of non-image text;
3. frontmatter keys or values outside its allowed list (plain `key: value` lines; `model` only a model name such as `sonnet`);
4. config-file fields outside its allowed list;
5. a "credential read" in `scripts/results-index.mjs` (the `process.env.CLAUDE_PROJECT_DIR` read);
6. the submitted folder being a marketplace (the repo root has `marketplace.json` and no `plugin.json`), which also produced "Name changed after publishing".

The allowed lists are not published; the refusal text is the only source. The local `claude plugin validate ./plugin --profile directory` does not check any of this.

The directory docs say a submission's repository and folder cannot be changed after submitting; only the tracked branch or tag can. The live submission tracks the repo root.

## Goals

- `plugin/` contains only Markdown, JSON and PNG files.
- Every skill's `allowed-tools` is exactly `Read, Grep, Glob`.
- Frontmatter uses only documented keys, each on one plain `key: value` line.
- A branch `directory` whose root is the contents of `plugin/`, so the existing root-folder submission can track it.
- Everything the plugin did in v2.0.0 still works, driven by written procedures instead of Node scripts, except the HTML dashboard.

## Non-goals

- No second "full" edition with scripts. One plugin.
- No embedded script that Claude writes to disk and runs. That would sidestep the rule.
- No change to the browser MCP versions, journeys, the login model or the result.md schema.

## Approaches considered

1. **Request Verified status and keep v2.0.0.** Keeps scripts; needs a paid plan and a proven domain; not in our control. Not chosen.
2. **Scripts-free plugin, one edition (chosen).** Script logic becomes written procedures that skills and agents follow. Less deterministic than code; passes the rules.
3. **Two editions (scripted for the self-marketplace, scripts-free for the directory).** Double maintenance and two behaviours to document. Not chosen.

For the folder problem: a `directory` branch holding only the plugin (chosen — same submission, same name) over a new submission with plugin path `plugin` (unknown name-collision behaviour with the live listing).

## Design

### Files

Removed from `plugin/`: `scripts/` (11 `.mjs`), `templates/report.html`, `agents/qa-page-analyzer.md`, `agents/qa-test-runner.md`. `LICENSE` is renamed `LICENSE.md`.

Added to `plugin/` (all Markdown, all under `skills/`, because the directory says instructions for Claude belong there):

| File | Replaces | Read by |
|---|---|---|
| `skills/init/browser-agents.md` | the two browser-agent template files. Holds each template in a four-backtick `markdown` code block. | init, sync |
| `skills/init/detect-stack.md` | `detect-framework.mjs` | init, scan, sync |
| `skills/init/login-map.md` | `auth-resolve.mjs`, `lib/auth-map.mjs` | the dispatch block (six skills), init |
| `skills/sync/drift.md` | `catalog-diff.mjs`, `fingerprint.mjs` | sync, status, run-all, init, scan |
| `skills/verify/change-scope.md` | `change-scope.mjs` | verify |
| `skills/run/run-tag.md` | `run-tag.mjs` | run, run-all, verify |
| `skills/run/result-check.md` | `verify-result.mjs` | run, run-all, verify, the dispatch block |
| `skills/run/run-records.md` | `results-index.mjs`, `render-report.mjs` | run, run-all, verify |

`status.mjs` becomes the body of `skills/status/SKILL.md`.

A skill reads another skill's procedure file with the Read tool at `${CLAUDE_PLUGIN_ROOT}/skills/<owner>/<file>.md` (the same way v2 read the agent templates). Each procedure file states inputs, the exact steps, and the exact output shape, so the same input gives the same output.

### Behaviour changes

- **Drift.** SHA-256 fingerprints are replaced by a git baseline. `QA-tests/.qa-catalog/baseline.json`:
  `{ "version": 3, "commit": "<HEAD sha or null>", "dirtyAtBaseline": ["<path>"], "files": ["<sourceFile>"] }`.
  Drift = baseline `files` that appear in `git diff --name-only <commit>` or in `git status --porcelain`, or are listed in `dirtyAtBaseline` (stale); baseline `files` that no longer exist (removed); route-like source files not in `files` (added, decided the way `catalog-diff.mjs` decided it). `routes[].fingerprint` leaves `catalog.json`; `fingerprints.json` is no longer written.
  No git, or no `baseline.json` (a v2 catalog): drift is "unknown". status says so. sync asks once: record the current code as the baseline, or run `/qa-my-app:scan`.
- **Report.** `report.html` is gone. Every run writes `<runRoot>/report.md` (run id, totals, per-item table with verdict and link to `result.md`, defects, verification failures, possible leftover data). run-all rewrites it after each state change, as it re-rendered the dashboard before.
- **Results index.** `history.json`, `latest.json` and `by-task/<id>/latest.json` keep their v2 shapes; the supervisor writes them following `run-records.md`.
- **Result check.** The supervisor reads `result.md` and applies `result-check.md` (same blocking `issues` and non-blocking `warnings` as `verify-result.mjs`). The truncated-PNG byte check is dropped: Glob confirms each referenced PNG exists, and the vision spot-check reads it.
- **Run tags.** Built from the run id by the rule in `run-tag.md`: `QA-MMDD-HHMMSS-<seq3><attempt>`; unchanged shape.
- **Permissions.** Nothing is pre-approved beyond Read/Grep/Glob. Users approve writes under `QA-tests/` and `.claude/agents/` and the read-only git commands; the README gives an optional `permissions.allow` snippet they can add to their own project settings.
- **Browser agents.** init and sync write `.claude/agents/qa-page-analyzer.md` and `qa-test-runner.md` (and per-role copies) from the code blocks in `browser-agents.md`. Their content is unchanged.

### Frontmatter and manifest

- Skills: `description`, `argument-hint`, `disable-model-invocation`, `allowed-tools`, `when_to_use` — each one line. `when_to_use` block scalars become a single line.
- Plugin agents: `name`, `description`, `tools`, `effort`, `maxTurns`, `memory`, `color` — each one line. `model: inherit` is removed (inherit is the default).
- `plugin.json`: version `3.0.0`; `agents` allowlist loses nothing (the browser agents were never in it); description no longer says scripts. Other fields stay; they are all documented.

### The `directory` branch

`git subtree split --prefix=plugin -b directory` after each release commit, then `git push origin directory --force`. Its root is `.claude-plugin/plugin.json`, `agents/`, `skills/`, `README.md`, `LICENSE.md` and the images. The user points the submission's tracked branch at `directory` in the portal. `main` stays the development branch and the self-marketplace source (`"source": "./plugin"`).

### Guard tests

`tests/directory-policy.test.mjs` enforces: allowed file extensions (`.md`, `.json`, `.png`) in `plugin/`; non-image bytes ≤ 500 KiB; every `allowed-tools` equals `Read, Grep, Glob`; frontmatter keys within the lists above and one-line; no `model: inherit`; no `process.env` or `node "${CLAUDE_PLUGIN_ROOT}` text in `plugin/`; `browser-agents.md` has exactly the two template blocks; the dispatch block is still byte-identical in six skills. Tests for the deleted scripts are deleted.

## Risks

- Procedures followed by a model are less exact than code. Mitigation: exact output shapes, and the runner and reviewer contracts stay.
- The frontmatter and field lists are guesses from the refusal text. The portal's Validate on the `directory` branch is the check.
- The pinned `npx @playwright/mcp` line (now in a code block) is documented as always held for a human reviewer.

## Left to the builder

Wording of each procedure, as long as every rule in the script it replaces is carried over or listed above as dropped.
