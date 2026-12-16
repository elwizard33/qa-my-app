# Directory-policy remediation — qa-my-app v2.0.0

**Date:** 2026-12-16
**Status:** Draft for approval
**Trigger:** v1.1.3 was refused by the Claude plugin directory policy on 2026-12-09 (organization is not Verified).

## Intent

Get QA My App listed in the Claude plugin directory as a non-Verified organization, without losing the plugin's core value (route discovery → page analysis → deep task authoring → parallel browser runs → vision-verified results). Every change rests on the current official docs (code.claude.com/docs/en/*, claude.com/docs/plugins/*) or on a local test, not on guesses.

## The refusal (v1.1.3), restated

| Code | Blocking? | Cause in this repo |
|---|---|---|
| `LOCAL_CODE_HOOK_COMMAND` | Refused | `hooks/hooks.json` — 3 command hooks. Rule covers hooks of every type. |
| `LOCAL_CODE_INLINE_SHELL` | Refused | 19 `` !`…` `` lines in the "Project context" block of all 7 skills (one, in `run`, completed by `$ARGUMENTS`). |
| `UPDATE_ADDS_CREDENTIAL_FORWARD` | Refused | v1.1.3 hook writes the Browserbase key into `?browserbaseApiKey=` in the project agent files. |
| `MCP_FORWARDS_CREDENTIAL_ENV` | Refused | `QA_CRED_<ROLE>_PASSWORD` env vars, read by `scripts/auth-resolve.mjs` and sent to the app under test. Checklist: "Don't read a credential that is already set in the user's environment … and send it to a server, even in a README example." |
| `UNREAD_ASSET_REFERENCED` | May be refused/held | PNG banners referenced from README/site/CHANGELOG; `.png` paths in backticks/code blocks. |
| `RUNTIME_FETCH_EXEC` | May be refused | `npx -y …` text in docs/AUDIT.md, README, init skill; C2PA metadata in the banner PNGs contains `curl` byte sequences (false positive). |
| `USES_HOOKS` | Info | Clears with the hooks. |

## Findings from research and local tests (2026-12-16)

- **Empty-URL plugin MCP server is not silent.** A plugin `.mcp.json` server with `"url": "${user_config.browserbase_mcp_url}"` and default `""` shows `✘ Failed to connect — URL is unset or invalid` in `claude mcp list` (Claude Code 2.1.330). Every user would see a failed server → **stagehand is dropped** (user decision).
- **`@playwright/mcp@0.0.78` supports `--isolated` and `--storage-state <path>`** (verified with `--help`). The MCP process loads cookies + localStorage itself, including httpOnly cookies; Claude never reads the file. `chrome-devtools-mcp@1.6.0` has only `--isolated` / `--userDataDir` — no storage-state.
- **`claude plugin validate <dir> --profile directory`** runs a subset of the directory checks locally. On the current repo it reports nothing, although the portal refused it — so it does not cover the hook/inline-shell/credential rules. It does catch README/LICENSE/icon/privacy-URL problems. The portal **Validate** button (submits nothing) remains the real gate.
- Third-party plugins report `LOCAL_CODE_FILE_TYPE` (`#!` / `.sh` files) and `LOCAL_CODE_TOOL_GRANT` (`allowed-tools` beyond Read/Grep/Glob/LS) refusals for non-Verified orgs. Not in our refusal; the public checklist allows script text files.

## Goals

1. Zero hooks, zero inline shell in the shipped plugin.
2. The plugin never reads a credential (password, API key, cookie file contents) and never sends one anywhere. Login state is loaded by the Playwright MCP process from a file the user created.
3. No remote MCP server and no API key in the plugin.
4. The directory scans only a small, plugin-only folder (submit docs: "give that folder as the plugin path when you submit; the directory reads and scans only that folder").
5. Docs, site, audit log and CI stay in the repo, outside that folder, unedited where history matters (AGENTS.md: never amend a historical audit pass).

## Non-goals

- Becoming a Verified organization (user may request it separately via portal → Help and appeals → Request verified).
- A second "full" edition with hooks. One plugin only.
- Changing how routes are discovered, tasks authored, or results verified (beyond the login-page case below).

## Anti-goals (failure even if it "passes")

- A real key, password or cookie in any shipped file, example or doc.
- Renaming things only to dodge a scanner pattern while the flagged behaviour remains.
- Per-role testing silently breaking for existing users without a clear migration note.

## Constraints

- Plugin internal name stays `qa-my-app`.
- AGENTS.md hard rules (model: inherit, effort knobs, disable-model-invocation on destructive skills, `${CLAUDE_PLUGIN_ROOT}` paths, Actions pinned by SHA, version bump + CHANGELOG, CI validate --strict).
- Plugin subagents ignore `mcpServers`; the browser agents remain project-scope templates copied by `/qa-my-app:init`.
- Only files inside the plugin source directory are copied to the install cache (plugins/loading: "Files outside the plugin directory aren't copied").

## Approaches considered

**Browserbase key**
- (A) User pastes key into `.claude/agents/*.md` — rejected: those files are committed, so the key lands in git.
- (B) Plugin `.mcp.json` remote server with `Authorization: Bearer ${user_config.browserbase_api_key}` — the documented pattern, but rejected after the local test: with no URL set, it shows a failed server to every user.
- **(C) Drop the stagehand engine — chosen (user).** It was experimental and had the weakest screenshot/console/network capture.

**Per-role login**
- Placeholder rename + appeal — rejected (anti-goal).
- Playwright `--secrets` dotenv — rejected: still reads a local credential and types it; Playwright calls it "a convenience, not a security boundary".
- Storage-state injected by Claude via `browser_evaluate` — rejected (user): can't set httpOnly cookies; cookies pass through Claude's context.
- **Per-role agent copies with `--storage-state` — chosen (user).** Init writes one analyzer + one runner per protected role, each with its own `--storage-state` file in its MCP args. Playwright only.

**Repository layout**
- **Move the plugin into `./plugin/` — chosen.** `marketplace.json` `"source": "./plugin"` is documented. Docs, site, AUDIT.md, banners, tests and CI stay outside the scanned folder.
- Strip the root in place — rejected: would require editing AUDIT.md history.

## Design

### 1. Layout

```
/                              (repo root — marketplace + dev material, NOT scanned)
├─ .claude-plugin/marketplace.json   source → "./plugin"
├─ plugin/                     (the only folder submitted to the directory)
│  ├─ .claude-plugin/plugin.json
│  ├─ .claude-plugin/icon.png  (metadata-stripped)
│  ├─ agents/                  (6 agent files)
│  ├─ skills/                  (7 skills)
│  ├─ scripts/*.mjs            (no .sh, no hook-only scripts)
│  ├─ templates/report.html
│  ├─ docs/browsers.md         (engine capability map)
│  ├─ README.md                (≥40 words, plugin-focused, no images, no npx/curl lines)
│  └─ LICENSE
├─ README.md, CHANGELOG.md, AGENTS.md, CONTRIBUTING.md, SECURITY.md, …
├─ assets/, site/, docs/ (incl. AUDIT.md), tests/, package.json, .github/
```

Removed outright: `hooks/`, `scripts/resolve-browser-secrets.mjs`, `scripts/install-precommit.sh`, all stagehand/Browserbase material.
Moved into `plugin/`: `.claude-plugin/plugin.json`, `.claude-plugin/icon.png`, `agents/`, `skills/`, remaining `scripts/*.mjs`, `templates/`, a copy of `LICENSE`.
Tests and CI repoint to `plugin/scripts/…`. CI validates `.` (marketplace) and `./plugin/.claude-plugin/plugin.json`, and also runs `claude plugin validate ./plugin --profile directory` (fails on any directory-refusal finding).

No `.mcp.json` in the plugin. AGENTS.md's "no `.mcp.json`" rule stands.

### 2. Hooks → on-demand

- SessionStart / PostToolUse drift checks are dropped. Drift is still reported on demand by `/qa-my-app:status` and `/qa-my-app:sync`.
- `catalog-diff.mjs` keeps `--json` / `--notify` / `--precommit`; the hook-only modes may stay or go (builder's call).
- The pre-commit installer is removed from the plugin and from `/qa-my-app:init`. The root README documents a copy-paste pre-commit snippet for users who want it (outside the scanned folder).

### 3. Inline shell → instructions

Each skill's "Project context" block becomes a "Gather context first" step list telling Claude what to check: Read/Glob for file-existence checks (`QA-tests/catalog.json`, task counts, recent runs), Bash for the node scripts and git commands. No `` !` `` and no ` ```! ` anywhere in `plugin/`. `run` resolves its task file from `$ARGUMENTS` with Glob.

`allowed-tools` keep their current narrow `Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/…" *)` grants (checklist: script files are allowed text; a script that `SKILL.md` "only tells Claude to run isn't part of this check"). **Contingency:** if the portal Validate reports `LOCAL_CODE_TOOL_GRANT`, a follow-up removes every `Bash(…)` grant; Claude then asks permission per script run.

### 4. Browser engines

`browser_engine` accepts `playwright` (default) | `chrome-devtools`. `stagehand`, `browserbase_api_key`, `resolve-browser-secrets.mjs`, the stagehand docs and the Browserbase capability-map column are removed. If an existing project's agents still contain a `browserbase` block, `/qa-my-app:status` tells the user to delete it, re-run init's agent step, and **rotate their Browserbase key** (v1.1.3 may have written it into a committed file).

### 5. Auth: per-role agent copies with `--storage-state`

`auth_mode` values become `none` | `storage-state` | `per-role`.

- **`storage-state`:** the base agents (`qa-page-analyzer`, `qa-test-runner`) get `--isolated --storage-state <auth_storage_state_path>` in their Playwright MCP args.
- **`per-role`:** `QA-tests/.qa-catalog/auth.local.json` maps each role to `{ "authMode": "none" }` or `{ "authMode": "storage-state", "storageStatePath": "QA-tests/.qa-catalog/state/<role>.json" }`. For each storage-state role, init writes `qa-page-analyzer-<role>.md` and `qa-test-runner-<role>.md` into `.claude/agents/`: same body as the template, `name:` suffixed, MCP args `["-y", "@playwright/mcp@0.0.78", "--isolated", "--storage-state", "<path>"]` (plus headless/browser flags as today). Role names are slugified for filenames (`[a-z0-9-]`). Base agents serve `none` roles.
- **Dispatch:** run / run-all / verify / init / scan / sync spawn `qa-test-runner-<role>` (or `qa-page-analyzer-<role>`) for tasks whose required role has a storage-state entry, the base agent otherwise. If the role's agent file is missing, the task is `BLOCKED` with `DEF-missing-role-agent-<role>` and a "re-run `/qa-my-app:init` auth step" note.
- **Claude never reads the storageState file.** `auth-resolve.mjs` becomes a non-secret path checker: per role, does the file exist (`fs.existsSync`) and is it a regular file. It never opens or parses it. Output: `{ role, authMode, storageStatePath, resolved, reason }`.
- **Removed:** `shared-credentials` mode, `auth_username`, `auth_password`, all `username`/`password` fields, `${VAR}` interpolation, all `QA_CRED_*` text, the `browser_evaluate` cookie-injection path, `credentials` / `credentialsByRole` payloads (agents no longer receive any auth material — login state comes from their own MCP process).
- **Legacy `auth.local.json`** with `password` fields: the checker reports those roles `resolved: false`, reason `"password login removed in v2 — capture a storageState file"`, and never reads the env var.
- **Expired sessions:** when a runner lands on a login wall for a protected task, it records `BLOCKED` with `DEF-session-expired-<role>` telling the user to re-capture that role's state file. It never attempts to log in.
- **Capturing state files:** init explains the file shape and links Playwright's authentication docs (link, not a command). No `npx` command in plugin text.
- **Chrome DevTools engine:** no storage-state support → protected tasks are `BLOCKED` with a note to switch to Playwright. Anonymous tasks run as today.
- **Login/sign-up pages themselves:** the valid-credential happy-path case is authored as `BLOCKED — requires a password, which v2 does not handle`; every validation/negative case on those pages still runs with dummy input.
- `.gitignore` guidance stays: `QA-tests/.qa-catalog/auth.local.json` and `QA-tests/.qa-catalog/state/`. Per-role agent files contain only a path, not secrets, so they can be committed.

### 6. Assets and text hygiene inside `plugin/`

- `icon.png`: strip ancillary chunks (`caBX`, `iTXt`, `tEXt`, `zTXt`, `eXIf`) with a small pure-Node PNG chunk filter run once; commit the result. Root banners stripped too, for hygiene.
- No image or font path in backticks or code blocks anywhere in `plugin/` (checklist: "Don't refer to bundled images or fonts from commands, hooks, or scripts, or write their paths in backticks or a code block").
- No `npx -y`, `curl`, `| sh` text in `plugin/` except the pinned browser MCP commands in the agent templates and init's engine block (`@playwright/mcp@0.0.78`, `chrome-devtools-mcp@1.6.0`) — the checklist's "Runs a pinned npx or uvx package" is a reviewer hold, not a refusal. The unpinned `npx -y @azure-devops/mcp-server` in init is replaced by a link to the vendor's install instructions.

### 7. Docs and housekeeping (root)

- AGENTS.md: component table (paths under `plugin/`, no hooks, no stagehand), hard rules 1/5/6 wording, "Where to look first", color table for per-role agent copies (same colors as their base).
- docs/AUDIT.md: append a new pass with new F-NNN ids; update index. No edits to earlier passes.
- CHANGELOG.md: 2.0.0 entry with a **Migration** section: capture a storageState file per role and re-run `/qa-my-app:init`'s agent + auth step; delete any `browserbase` block and rotate the Browserbase key; drift is now on demand; pre-commit snippet in README.
- Root README + site: replace `QA_CRED_*`/shared-credentials/stagehand docs with storage-state docs.
- Version **2.0.0** in `plugin/.claude-plugin/plugin.json`, `marketplace.json`, `package.json`.

### 8. Verification

- `claude plugin validate . --strict`, `claude plugin validate ./plugin/.claude-plugin/plugin.json --strict`, and `claude plugin validate ./plugin --profile directory` all pass.
- `node --test tests/*.test.mjs` passes (auth-resolve tests rewritten for the path checker; others repointed).
- New `tests/directory-policy.test.mjs` enforces over `plugin/`: no `hooks/` dir or `hooks` key; no `` !` `` / ` ```! ` in skills/agents; no `QA_CRED`, `password`-interpolation, `browserbase`, `stagehand`; no file starting with `#!`; no `.sh`; no `.mcp.json`; `npx` only in the allow-listed pinned lines; no backticked image paths; every PNG free of `caBX`/`tEXt`/`iTXt`/`zTXt`/`eXIf`; README ≥ 40 words.
- Manual (user): portal **Validate** with plugin path `plugin`, then submit.

## Left to the builder (plan author)

- Exact wording of each skill's "Gather context first" steps.
- Whether `catalog-diff.mjs` keeps its hook-only modes.
- Phrasing of `plugin/README.md` and `plugin/docs/browsers.md`, and how agents copied into a project refer to the capability map (inline the relevant bit vs. link).
- Whether `auth_credentials_file` userConfig stays (it only names the map's path).

## Calls I made (flagged for review)

1. Version **2.0.0** — auth modes, stagehand and hooks are removed.
2. Pre-commit installer removed from the plugin; snippet lives in the root README.
3. Login-page valid-credential cases and Chrome DevTools protected tasks are `BLOCKED` with a clear note.
4. Expired session → `BLOCKED` with a re-capture note; no login attempt.
5. `Bash(…)` grants kept until portal Validate says otherwise.
6. CI adds `--profile directory` as an extra gate (catches README/LICENSE/icon issues; doesn't replace the portal).
