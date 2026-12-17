# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the plugin uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [3.0.0] — 2026-12-16

The plugin now ships only Markdown, JSON and PNG files, so it passes the Claude plugin directory's rules for organizations that are not Verified (the 2.0.0 submission was refused a second time; see docs/AUDIT.md Pass 11). Everything 2.0.0 did still works except the HTML dashboard. The checks that used to be Node scripts are now written procedures that Claude follows, so they are exact in wording but no longer exact code.

### Removed
- **All Node scripts** (`plugin/scripts/`). Framework detection, drift detection, saved-login resolution, run tags, result checks, the results index, change scoping and the run report are now procedure files under `plugin/skills/`.
- **The HTML dashboard.** `report.html` and its template are no longer produced; every run writes `report.md` instead.
- **SHA-256 fingerprints.** `QA-tests/.qa-catalog/fingerprints.json` is no longer written and `routes[].fingerprint` leaves `catalog.json`.
- **Pre-approved tool grants.** Every skill's `allowed-tools` is now exactly `Read, Grep, Glob`. Writes under `QA-tests/` and `.claude/agents/` and the read-only git commands ask for your approval (see "Fewer permission prompts" in the README for an optional allow-list).
- **The browser-agent files in `plugin/agents/`.** The two browser agents' templates moved into `plugin/skills/init/browser-agents.md`; they were never loaded as plugin agents.
- **The `--precommit` drift mode.** There is no script left to run from a git hook; `/qa-my-app:status` and `/qa-my-app:sync` still report drift on demand.
- **The two byte-size screenshot warnings** of the old result check (a very small or byte-identical PNG). The vision spot-check, which looks at the images, covers blank and repeated captures.

### Changed
- **Procedures instead of scripts.** Skills read a procedure file (for example `skills/run/result-check.md`) and follow it. Each one states its inputs, its steps and the exact output shape. The checks keep the same rules and messages as before, but a model now follows them rather than code executing them, so wording of a result can vary slightly between runs.
- **Drift uses a git baseline.** `QA-tests/.qa-catalog/baseline.json` records the commit the catalog was built at, the source files it was built from and which of them were already modified. Drift is the baseline files that changed in `git diff` or `git status`, plus the ones that were removed. With no git, or with a catalog from 2.0.0 that has no baseline, drift is reported as unknown and `/qa-my-app:sync` offers to record one.
- **`report.md` replaces `report.html`.** Each run writes `<runRoot>/report.md` (run id, totals, a table of items with their verdicts and links to `result.md`, defects, verification failures and possible leftover data). `run-all` rewrites it after every state change.
- **Appending a run to the history is safe to repeat.** Recording the same run twice no longer duplicates its entry in `history.json`.
- **Browser agents are written from `skills/init/browser-agents.md`.** `/qa-my-app:init` and `/qa-my-app:sync` write `.claude/agents/qa-page-analyzer.md`, `qa-test-runner.md` and the per-role copies from the blocks in that file. Their content is unchanged.
- **Plain frontmatter.** Skills and agents use single-line `key: value` frontmatter with documented keys only, and agents no longer set `model: inherit` (inheriting is the default).
- `LICENSE` is now `plugin/LICENSE.md`.
- **`/qa-my-app:sync` now detects new route files** (it never did before): it matches the stack's route-file patterns against the baseline and the catalog, minus your excluded globs.
- **Run ids and timestamps come from a `date -u` command** that you approve (or allow in your settings); the plugin no longer guesses the time.
- **`route-discoverer` no longer has the Bash tool.**
- **A project without git** gets drift detection off, with its own notice, and uses `/qa-my-app:scan` to refresh; `/qa-my-app:sync` no longer asks about a baseline there.
- **The baseline lists exactly the catalog's route source files** (no layout or shared files).
- **No `mkdir`.** Skills rely on the Write tool creating missing folders.

### Added
- **Guard tests** in `tests/directory-policy.test.mjs`: only `.md`, `.json` and `.png` files in `plugin/`, at most 500 KiB of text, `allowed-tools` exactly `Read, Grep, Glob`, frontmatter limited to documented single-line keys, no `process.env` or `.mjs` mentions, and the browser-agent templates holding exactly two blocks.
- **A `directory` branch** whose root is the contents of `plugin/`, used for the plugin directory submission and refreshed at each release.
- **"Fewer permission prompts (optional)"** section in the README with an allow-list you can add to your own `.claude/settings.json`.

### Migration
1. Update the plugin.
2. Run `/qa-my-app:sync` once and choose "record the baseline" (or run `/qa-my-app:scan` to rebuild the catalog).
3. Delete `QA-tests/.qa-catalog/fingerprints.json`; it is no longer used.
4. Old `report.html` files stay readable but are no longer produced; open `report.md` for new runs.
5. Approve the permission prompts the first time they appear, or add the optional permission rules from the README.

## [2.0.0] — 2026-12-16

Reworked to pass the Claude plugin directory policy for non-Verified organizations (v1.1.3 was refused on 2026-12-09). See docs/AUDIT.md Pass 10.

### Added
- **User journeys.** A new test unit beside page tasks: a multi-page flow run in one browser session, where each stage builds on the one before — create a record, find it in the list, open it, edit it, remove it. Journey files live in `QA-tests/journeys/J<NN>-<slug>.md` and use the same result format, so the result gate, the vision spot-check (its contract in `result-reviewer.md` defines the journey image set; a stage BLOCKED by a failed dependency needs no screenshot), the dashboard (rows carry a **Journey** badge) and the history all cover them. Later stages reach their page by clicking, the way a user would; a missing link between two pages is reported.
- **`journey-author` agent** (`qa-my-app:journey-author`). Reads every page analysis, proposes journeys, and writes the ones you confirm. `/qa-my-app:init` and `/qa-my-app:scan` show the proposals and ask once (write all, change the list, or skip); `/qa-my-app:scan` moves old journeys into its backup folder and numbering restarts at J01; `/qa-my-app:sync` rewrites journeys on rescanned routes, removes journeys whose route is gone, proposes new ones only for new routes within the remaining cap, and proposes them once for a catalog written before journeys existed; `/qa-my-app:verify` rewrites and runs the journeys a change touches and never proposes new ones.
- **Run-tagged test data.** Every record a run creates carries a fixed-length run tag such as `QA-1216-142211-0071` (new `scripts/run-tag.mjs`). Later stages assert on that exact record, and a journey's final Cleanup stage deletes only tagged records, through the app's own delete. If the app has no delete, the result lists the leftovers; if a journey never reports back, the run summary lists it under **Possible leftover data**. Page tasks name their records with the tag too.
- **Running journeys.** `/qa-my-app:run J01` runs one; `/qa-my-app:run-all` runs page tasks first and journeys after them (two waves), and accepts `journeys`, `tasks` and journey ids as filters; a run is limited to 999 items. Only journeys listed in the catalog run. New setting `max_journeys` (default 8); `0` turns journeys off: none are proposed, rewritten or run by `run-all` and `verify`; `/qa-my-app:run J01` still runs one, and `sync` still removes journeys whose route is gone.
- **`tests/directory-policy.test.mjs`** guard: fails if `plugin/` ever ships hooks, inline shell, `#!` or `.sh` files, remote MCP servers or credential handling, and checks that the "Pick the browser agent for each spawn" block is byte-identical in `init`, `run`, `run-all`, `verify`, `scan` and `sync`.
- **Role-dispatch rules that never spawn a browser for a missing, colliding or outdated login.** The orchestrator writes a verified BLOCKED `result.md` instead, with a defect id: `DEF-no-login-state-<slug>`, `DEF-missing-role-agent-<slug>`, `DEF-needs-playwright-<slug>`; the runner itself records `DEF-session-expired-<role>` when a saved login has expired. Route analysis falls back to an anonymous `qa-page-analyzer` with an `authNote`.
- **`/qa-my-app:status` warnings** for v1 browser-agent files, agents that do not load a saved login, a leftover Browserbase block, and an invalid login map.
- **`/qa-my-app:init` asks** (`AskUserQuestion`) whether to capture missing saved logins before analysis starts or to continue with those roles analyzed anonymously.
- **`plugin/README.md`** and the dev tool `tools/strip-png-metadata.mjs`.

### Removed
- **All hooks.** The SessionStart and PostToolUse drift checks and the Browserbase key hook are gone. Drift is reported on demand by `/qa-my-app:status` and `/qa-my-app:sync`.
- **The pre-commit installer** (`scripts/install-precommit.sh`). A copy-paste snippet is in the README.
- **The stagehand / Browserbase engine** and the `browserbase_api_key` setting. Engines are `playwright` (default) and `chrome-devtools`.
- **Password logins.** `shared-credentials` mode, `auth_username`, `auth_password`, `auth_credentials_file` and every `QA_CRED_<ROLE>_PASSWORD` variable.

### Changed
- The page analyzer records where a form goes after a successful submit and which route a table row opens, so journeys link pages reliably. The test runner's turn limit rises from 80 to 120 for journeys.
- **The plugin now lives in `plugin/`.** The marketplace entry points there; docs, site and tests stay at the repo root.
- **Logged-in testing uses saved logins only.** Each protected role maps to a Playwright storage-state file you save after logging in yourself. In `per-role` mode `/qa-my-app:init` writes a `qa-page-analyzer-<slug>` / `qa-test-runner-<slug>` pair per role (the slug is the role name lowercased, other characters replaced by `-`) whose Playwright process loads that file with `--storage-state`; in `storage-state` mode the base agents get `--isolated --storage-state <auth_storage_state_path>`. Claude never reads the file, and httpOnly session cookies now work. Playwright only: on `chrome-devtools` every non-anonymous task is reported BLOCKED.
- **Skills gather context through normal tool calls** instead of inline shell lines.
- Bundled scripts no longer start with a `#!` line; they are always run with `node`.

### Fixed
- Screenshot instructions keep the `.png` extension.
- The Jira MCP command uses Atlassian's v2 endpoint (`https://mcp.atlassian.com/v2/mcp`); v1 is retired on 2027-03-01.
- `auth-resolve.mjs` rejects non-object role entries, and `status` surfaces an invalid login map.
- `tools/strip-png-metadata.mjs` refuses truncated PNGs instead of rewriting them.
- The `--plugin-dir` docs point at `plugin/`.

### Migration
1. Update the plugin, delete every old browser agent file (`.claude/agents/qa-page-analyzer*.md` and `qa-test-runner*.md`), then run `/qa-my-app:sync` — its pre-check reinstalls the base and per-role agents (use `/qa-my-app:init` only in a project without `QA-tests/` yet). `/qa-my-app:status` flags any v1 agent file you missed.
2. If you had set `auth_password` or `browserbase_api_key`, clear the stored values via `/plugin` → qa-my-app → Configure.
3. An `auth_mode` of `shared-credentials` is no longer valid — set it to `storage-state` or `per-role`. Until you do, protected pages are analyzed anonymously and their tasks are reported BLOCKED.
4. If you used stagehand: delete any agent file containing a `browserbase` block and **rotate your Browserbase API key** — v1.1.3 may have written it into a committed file.
5. For each protected role, log in to your app yourself and save the browser's storage state (https://playwright.dev/docs/auth) to `QA-tests/.qa-catalog/state/<role>.json`. In `auth.local.json`, replace each role's `username`/`password` with `{ "authMode": "storage-state", "storageStatePath": "QA-tests/.qa-catalog/state/<role>.json" }`. Paths now resolve from the project root, not from `QA-tests/`.
6. Remove `QA_CRED_*` variables from your shell and CI; they are no longer read.
7. Login-page "valid credentials" cases now report BLOCKED. On the chrome-devtools engine every non-anonymous task is reported BLOCKED with `DEF-needs-playwright-<slug>` — switch `browser_engine` to `playwright` for logged-in testing.
8. To get user journeys in an existing project, run `/qa-my-app:sync` — it proposes them once. If you skip them, it records that and does not ask again.

## [1.1.3] — 2026-11-04

### Added
- **`scripts/resolve-browser-secrets.mjs`** — a `PostToolUse` hook that finishes the fix started in 1.1.2. Instead of leaving the Browserbase placeholder for the user to paste over by hand, the hook reads `CLAUDE_PLUGIN_OPTION_BROWSERBASE_API_KEY` from its own hook-process environment (exported to hook processes only, never to Claude or to skill/agent content) and patches it into `.claude/agents/qa-page-analyzer.md` / `qa-test-runner.md` right after `/qa-my-app:init` writes them. No-ops when the key isn't set or the written file doesn't contain the placeholder. Registered in `hooks/hooks.json` alongside the existing drift-check hook, same `Write|Edit` matcher, async. Updated `skills/init/SKILL.md`, both Stagehand docs pages, and the README settings table to describe automatic resolution instead of a manual paste step.

### Fixed
- **`docs/ARCHITECTURE.md` and the docs site's mirror** still listed the `PostToolUse` matcher as `Write|Edit|MultiEdit` — `MultiEdit` was dropped from the actual hook in 1.1.0 (`hooks/hooks.json`); the matcher documented here didn't match reality since. Also added the missing `resolve-browser-secrets.mjs` row and corrected a stale claim that the plugin bundles a session-level Playwright MCP (it doesn't — `AGENTS.md` and the main architecture doc are explicit that there is deliberately no `.mcp.json`).

## [1.1.2] — 2026-11-04

Three fixes from the directory's post-submission policy scan, none behavioral for the default `playwright` path.

### Added
- **`.claude-plugin/icon.png`** — the directory listing had no icon; a square PNG (1024×1024, cropped from the existing banner artwork) now ships in the plugin folder, which the portal only picks up from a plugin's first save/submission.

### Changed
- **Stagehand/Browserbase no longer reads a raw credential from the environment.** `browser_engine: stagehand` previously had `/qa-my-app:init` write `${BROWSERBASE_API_KEY}` straight into the generated browser agents' `mcpServers` URL — a flagged "credential from the user's machine, sent to a server" pattern. Added a `browserbase_api_key` userConfig (`sensitive: true`); init now writes a literal, inert placeholder (`REPLACE_WITH_YOUR_BROWSERBASE_API_KEY`) instead, since Claude Code never substitutes a sensitive value into skill or agent content — the user sets the key via `/plugin` and pastes it into the two generated files themselves, a one-time manual step identical in kind to the existing GitHub/Jira/Azure DevOps setup flow. Updated `skills/init/SKILL.md`, `docs/browsers/stagehand.md`, the docs site's Stagehand page, and `README.md`'s settings table.
- **`scripts/install-precommit.sh` no longer guesses its own install path at every commit.** The generated `.git/hooks/pre-commit` used to search three hardcoded candidate directories (`~/.claude/plugins/qa-my-app`, `~/.config/claude/plugins/qa-my-app`, a project-local path) for `catalog-diff.mjs`, silently no-op-ing if none matched — a file the directory's scanner can't trace to one known, reviewable location. The installer now resolves its own real plugin root (`dirname` of its own script directory) once, at install time, and bakes that exact absolute path into the generated hook. The hook now always runs one specific, shipped file.

## [1.1.1] — 2026-10-30

### Fixed
- **Directory review hold: "Pre-approves broad shell access in allowed-tools."** Every skill's `allowed-tools` granted unscoped `Bash(node *)` and, in five skills, unscoped `Bash(git *)` — exactly the pattern the [`allowed-tools` reference](https://code.claude.com/docs/en/skills) calls out as "use with caution," since `node *` admits arbitrary code via `node -e` and `git *` admits arbitrary program execution via `git -c core.fsmonitor=<script>`. Replaced every grant with the script- and subcommand-scoped form the same docs recommend: each skill now pre-approves only the exact `${CLAUDE_PLUGIN_ROOT}/scripts/*.mjs` (or `.sh`) invocations and git subcommands (`git rev-parse`, `git diff`) it actually runs — `git *` dropped entirely from `scan` (unused there). `mkdir *` narrowed to `mkdir -p *`, `claude mcp *` to `claude mcp list *` (the only subcommand any skill runs itself), and the report-opening `open`/`start`/`xdg-open` grants in `run`, `run-all`, and `verify` narrowed to paths containing `report.html`.

## [1.1.0] — 2026-10-30

Vision verification (Pass 9): test results are now checked against their own
screenshot evidence, mechanically and visually, plus the run dashboard's
screenshot gallery and the audit's convention cleanups.

### Removed
- **"Publish to a marketplace" page removed from the docs site.** The site is for people learning to *use* the plugin; how the plugin itself gets distributed is maintainer content. Its (corrected) contents moved to `CONTRIBUTING.md` under **Distribution channels**, next to the release process. The old page also carried a wrong submission URL.
- **Dead `when_to_use` trigger blocks on the five slash-only skills** (`init`, `scan`, `sync`, `run`, `run-all`). `disable-model-invocation: true` removes a skill's description from Claude's context entirely, so those trigger phrases could never fire; only the model-invocable `status` and `verify` keep theirs.

### Added
- **Vision verification — screenshots now have to prove the verdict.** Three layers: (1) `qa-test-runner` inspects every screenshot as it is captured (the tool returns the image inline) and lets the image override a disagreeing accessibility snapshot (`visual-mismatch` → FAIL); (2) `run`, `run-all`, and `verify` gained a vision spot-check phase that `Read`s the FAIL/BLOCKED evidence plus each PASS's final screenshot (first + last when `verify-result.mjs` returns warnings) and treats a `mismatch` exactly like a schema failure through the same one-retry path; (3) new plugin subagent **`qa-my-app:result-reviewer`** (`agents/result-reviewer.md`) owns the canonical Spot-check contract and takes over above 12 spot-check images per batch so the supervisor's context never fills with pixels.
- **Screenshot gallery in `report.html`** — a collapsible per-task thumbnail grid (relative links, lazy-loaded, click to open full size); references missing on disk are labeled instead of silently dropped. New `tests/render-report.test.mjs` (3 tests).
- **Page-analyzer screenshots feed test authoring** — the analyzer saves a settled-page capture to `QA-tests/.qa-catalog/analyses/<route-slug>.png` (absolute path) and reports it as `screenshot`; `test-author` reads the image before writing tasks to pin exact visual expectations (toast position, column order, empty-state text).
- **Test suite — 54 behavioural tests** under `tests/`, run in CI on every push. Covers the deterministic Node helpers: `auth-resolve.mjs` (11), `verify-result.mjs` (20), `catalog-diff.mjs` (8), `fingerprint.mjs` (5), `detect-framework.mjs` (7), `render-report.mjs` (3). Built on the stdlib `node:test` runner — `npm test` requires no install, and the plugin keeps shipping zero dependencies. Tests assert on stdout JSON **and** exit codes, since several scripts signal through the exit code. Previously CI ran `node --check` only, which validates syntax rather than behaviour.
- `.github/PULL_REQUEST_TEMPLATE.md` — `CONTRIBUTING.md` had instructed contributors to "fill in the template" since the repo's first release, but none existed.
- `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1) with a reporting address.
- Root `package.json` — dev-only, `private: true`, no dependencies. Provides `npm test`, `npm run test:watch`, `npm run check`, and `npm run validate`. Does not affect plugin loading.
- `CONTRIBUTING.md` gains a `## Testing` section covering how the temp-project fixtures work and why exit codes are asserted.

### Changed
- **`verify-result.mjs` output now carries `warnings` alongside `issues`.** New blocking cross-checks: the `Screenshots` header count must match both the embedded `![](...)` refs and the image files on disk. New non-blocking signals (exit code still keys off `issues` alone): PASS with console errors, PASS/FAIL with zero visual evidence (gated to playwright/chrome-devtools engines so stagehand stays quiet), referenced files under 1 KB (blank capture), and ≥3 byte-identical screenshots (stale capture). Warnings set how deep the vision spot-check goes instead of blocking the dispatch queue. +5 tests.

### Fixed
- **`PostToolUse` hook matcher** dropped `MultiEdit` — Claude Code no longer ships that tool, so the alternation was dead weight (`Write|Edit`).
- **`AGENTS.md` rule 2** now records the real `effort` range (`low | medium | high | xhigh | max` per current docs); the older `low|medium|high` restriction recorded as audit finding F-023 is marked superseded (F-092) — historical audit entries left untouched.

## [1.0.0] — 2026-08-05

First stable release, and the baseline submitted to the Claude Code community
plugin marketplace.

### Changed — BREAKING
- **Plugin renamed `qa-catalog` → `qa-my-app`.** The plugin now matches the repo,
  the marketplace, and the docs site. Every slash command moves from
  `/qa-catalog:*` to `/qa-my-app:*`, and every plugin subagent id from
  `qa-catalog:<name>` to `qa-my-app:<name>`. **Existing installs must reinstall**
  (`/plugin uninstall qa-catalog@qa-my-app` then
  `/plugin install qa-my-app@qa-my-app`). The name is now fixed: once a plugin is
  published to the community catalog its slug is immutable. The `QA-tests/.qa-catalog/`
  data directory is **unchanged**, so existing catalogs, fingerprints, and
  `auth.local.json` files keep working.
- **Browser MCP versions are pinned.** `@playwright/mcp@latest` → `@playwright/mcp@0.0.78`
  and `chrome-devtools-mcp@latest` → `chrome-devtools-mcp@1.6.0`, in the agent
  templates and every doc. Floating `@latest` meant each spawn could fetch and
  execute a different build than the one that was reviewed.

### Fixed
- **Shared-credentials auth was broken.** `/qa-my-app:init`, `:run`, and `:run-all`
  inlined `${user_config.auth_password}` into the subagent payload, but Claude Code
  never substitutes `sensitive: true` config into skill or agent content — the
  runner received that literal string instead of the password. All three skills now
  resolve the credential through `scripts/auth-resolve.mjs`, which interpolates
  `${ENV_VAR}` references and fails loudly when one is unset.

### Removed
- **`.mcp.json` (session-level Playwright MCP).** It loaded the browser tool
  descriptions into every main conversation while nothing outside the subagents
  used them; both browser agents already carry self-contained inline `mcpServers`
  blocks. Removing it cuts the plugin's per-session context cost with no loss of
  function.

### Changed
- `/qa-my-app:status` and `/qa-my-app:verify` are now **model-invocable** — Claude can
  trigger them from phrasing like "is QA set up?" or "verify what I changed".
  `disable-model-invocation: true` also suppresses a skill's description entirely,
  so their `when_to_use` trigger phrases previously could never fire. The five
  skills that overwrite the catalog or spawn browser runs (`init`, `scan`, `sync`,
  `run`, `run-all`) remain user-invocable only.

## [0.1.0] — 2026-06-12

### Added
- **`/qa-my-app:status` — read-only health + inventory snapshot.** Reports browser-agent install state, catalog framework/route/task counts, configured issue trackers, drift vs. source, per-role credential resolution, and the last run's pass/fail/blocked totals. Backed by `scripts/status.mjs` (supports `--json`). Brings the skill count to seven.
- **`/qa-my-app:verify` — change/ticket-scoped inner loop.** Resolves what to test from this conversation + the uncommitted git diff (default), a `--branch [base]` PR range, `--staged`, an explicit route/path, or a connected issue tracker's **acceptance criteria** (`/qa-my-app:verify PROJ-123`). Re-authors only the affected tasks, runs them, and reports pass/fail **per acceptance criterion**. The fast counterpart to the full-suite `/qa-my-app:run-all`.
- `scripts/change-scope.mjs` — maps changed source files onto `catalog.routes[].sourceFile`/`layoutChain` to find the affected routes + tasks. Pure Node + git; modes `--staged`, `--branch [base]`, `--files`.
- `test-author` accepts `settings.acceptanceCriteria` (emits an `## Acceptance criteria` block mapping each criterion to its TCs) and `settings.changedSummary` (biases happy-path/edge cases toward what changed), and now reads the route source directly for exact validation rules.

### Changed
- **The test runner now actually submits.** `qa-test-runner` fills every form/dialog with the task's `Test data` and submits it for real, then asserts the observable result (success toast, new/updated row, error banner) — instead of the previous read-only posture that avoided all state mutation. Only **destructive** actions (delete/remove/destroy) remain gated behind explicit task authorization; the cancel path is always exercised. Results gain an `## Acceptance criteria` table when the task carries criteria.
- `test-author` happy-path template now mandates fill-every-field → submit → assert-concrete-result (and optional reload-to-confirm-persistence); a form on the page always produces a real-submission task, not just a validation task.
- `qa-page-analyzer` emits a `sampleValid`/`sampleInvalid` value per field so authored submissions use realistic data derived from the field's real constraints.

### Added (auth, from earlier in this cycle)
- **Per-role QA credentials.** New `auth_mode: per-role` plus an `auth_credentials_file` setting. `/qa-my-app:init` scaffolds a gitignored `QA-tests/.qa-catalog/auth.local.json` credential map (one login per role; passwords referenced via `${ENV_VAR}`, never written as plaintext) and gitignores `QA-tests/.qa-catalog/state/`.
- `scripts/auth-resolve.mjs` — read-only resolver that interpolates env-var passwords and returns the `credentialsByRole` map (`--json`) or a redacted health report (`--status`). Never writes secrets.
- `qa-test-runner` now reads each task's `Required role`, selects the matching credential, logs in as that role, reports the role used, and BLOCKS (with a `DEF-missing-credential-<role>` defect) when the role's credential is unresolved.
- `qa-page-analyzer` analyzes protected routes as the route's role using the per-role map.
- `test-author` emits an explicit `Required role` metadata field per task and points the sign-in step at the credential map instead of the previously-undocumented `auth.md`.
- `route-discoverer` now traces guards up to two import hops (HOC / middleware / `[Authorize]` / RBAC tables) to infer `rolesAllowed` from backend logic, not just surface patterns.
- `catalog.json` gains a secret-free `auth` block (`mode`, `defaultRole`, `credentialSource`, `rolesUsed`, `rolesConfigured`); `/qa-my-app:status` reports per-role credential resolution health.

## [0.1.0] — initial release

### Added
- Three plugin subagents: `route-discoverer`, `test-author`, `catalog-reconciler`.
- Two project-scope browser subagents (`qa-page-analyzer`, `qa-test-runner`), each spawning its own browser MCP process; installed into `.claude/agents/` by `/qa-my-app:init`.
- Five slash skills: `init`, `scan`, `sync`, `run`, `run-all`.
- `plugin.json` declares an explicit `agents` allowlist so the project-scope browser agents ship in `agents/` purely as copy-templates and are not double-registered as plugin agents.
- Bundled Playwright MCP (`.mcp.json`) for page analysis and test execution.
- Browser-engine agnostic design: `browser_engine` setting selects `playwright` (default), `chrome-devtools`, or `stagehand` (Browserbase); `/qa-my-app:init` writes the matching inline `mcpServers` block into the project-scope browser agents. Per-engine setup docs under `docs/browsers/`.
- `SessionStart` + `PostToolUse(Write|Edit|MultiEdit)` hooks running `catalog-diff.mjs` for drift detection.
- `scripts/verify-result.mjs` — schema-rigid validation of runner output (TC table, screenshots, console section, defects).
- `.claude-plugin/marketplace.json` so users can install via `/plugin marketplace add elwizard33/qa-my-app`.
- `LICENSE` (MIT) and `.github/workflows/validate.yml` CI running `claude plugin validate --strict` on every PR.
- 19 `userConfig` knobs (dev URL, parallelism, browser engine, browser channel, headless, settle ms, auth, roles, task depth, exclude globs).

[0.1.0]: https://github.com/elwizard33/qa-my-app/releases/tag/v0.1.0
[3.0.0]: https://github.com/elwizard33/qa-my-app/compare/v2.0.0...v3.0.0
