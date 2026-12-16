# Directory-policy remediation (v2.0.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the shipped plugin pass the Claude plugin directory policy for a non-Verified organization: no hooks, no inline shell, no credential handling, no remote MCP, plugin isolated in `plugin/`.

**Architecture:** Move every shipped file into `plugin/` (the only folder the directory scans). Delete hooks, the pre-commit installer, the Browserbase/stagehand engine and all password handling. Logged-in testing moves to per-role copies of the browser agents whose Playwright MCP process loads a saved `--storage-state` file; Claude never reads it. A repo test (`tests/directory-policy.test.mjs`) enforces the invariants.

**Tech Stack:** Node ≥ 20 ESM scripts (pure stdlib), `node:test`, Markdown skills/agents, Claude Code plugin manifests, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-16-directory-policy-v2-design.md` (read it before Task 1).

## Global Constraints

Every task implicitly includes these. They restate AGENTS.md rules plus spec requirements.

- Plugin internal name stays `qa-my-app`; never rename it.
- Every agent keeps `model: inherit`; do not change any `effort` value.
- `init`, `scan`, `sync`, `run`, `run-all` keep `disable-model-invocation: true`; `status` and `verify` keep omitting it.
- Every script reference in skills/agents uses `${CLAUDE_PLUGIN_ROOT}/…` — never an absolute path.
- Do not edit any historical pass in `docs/AUDIT.md`; only append a new pass and add index rows. Never delete an `F-NNN` row.
- Never write a real key, password or cookie into any file, example or doc.
- Nothing inside `plugin/` may contain: a `hooks/` folder, a `.sh` file, a file starting with `#!`, `` !` `` or ` ```! ` (inline shell), the words `stagehand` / `browserbase` (except `plugin/scripts/status.mjs`), `QA_CRED`, an image path in backticks, or `npx` outside the allow-listed `command: npx` lines.
- Browser MCP pins stay exactly `@playwright/mcp@0.0.78` and `chrome-devtools-mcp@1.6.0`.
- Commit on the current branch (`main`); never create a branch. Do not push unless the user asks.
- Use `git mv` for moves so history follows the files.
- Version becomes `2.0.0` (Task 8 only).

## Review Focus

Inputs the spec implies but no feature path exercises directly — each has a test in the owning task:

1. Role names that differ only in case/punctuation (`Admin` vs `admin`, `Super Admin`) → both map to the same agent slug; the resolver must flag the collision instead of silently overwriting an agent file. (Task 5: `flags roles whose slugs collide`)
2. A v1 `auth.local.json` that still holds `username`/`password`/`${QA_CRED_…}` → must read as unresolved with a migration reason, and the env var value must never appear in output. (Task 5: `legacy password roles are unresolved and never read the environment`)
3. A storage-state file whose content is not valid JSON → still `resolved: true`, proving the resolver never opens it. (Task 5: `never opens the storage-state file`)
4. v1 storage paths were relative to `QA-tests/`; v2 resolves from the project root → a v1 path must fail with a reason naming the project root. (Task 5: `relative paths resolve from the project root`)
5. A project whose `.claude/agents/` still contains a v1.1.3 Browserbase block (possibly with a real key) → `status` must warn and tell the user to rotate the key. (Task 5: `status warns about a leftover Browserbase block`)

---

### Task 1: Move the plugin into `plugin/`

**Files:**
- Move: `.claude-plugin/plugin.json` → `plugin/.claude-plugin/plugin.json`
- Move: `.claude-plugin/icon.png` → `plugin/.claude-plugin/icon.png`
- Move: `agents/` → `plugin/agents/`, `skills/` → `plugin/skills/`, `scripts/` → `plugin/scripts/`, `templates/` → `plugin/templates/`
- Create: `plugin/LICENSE` (copy of root `LICENSE`)
- Modify: `.claude-plugin/marketplace.json` (`source`)
- Modify: `tests/helpers.mjs:16` (`SCRIPTS`)
- Modify: `.github/workflows/validate.yml`
- Modify: `package.json` (`scripts`)
- Test: `tests/layout.test.mjs` (create)

**Interfaces:**
- Produces: plugin root is `plugin/`; scripts live in `plugin/scripts/`; `tests/helpers.mjs` exports `SCRIPTS` pointing there. All later tasks use these paths.

Rules for this task: use `git mv`; paths in skills stay `${CLAUDE_PLUGIN_ROOT}/…` (they still resolve because the whole tree moves together).

- [ ] **Step 1: Write the failing test** — create `tests/layout.test.mjs`:

```js
// The directory scans only the plugin folder, so the plugin must live in plugin/
// and the marketplace must point at it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("plugin lives in plugin/ and the marketplace points at it", () => {
  for (const p of [
    ".claude-plugin/plugin.json",
    ".claude-plugin/icon.png",
    "agents",
    "skills",
    "scripts",
    "templates",
    "LICENSE",
  ]) {
    assert.ok(existsSync(join(ROOT, "plugin", p)), `missing plugin/${p}`);
  }
  for (const p of ["agents", "skills", "scripts", "templates", ".claude-plugin/plugin.json"]) {
    assert.equal(existsSync(join(ROOT, p)), false, `${p} must not remain at the repo root`);
  }
  const mp = JSON.parse(readFileSync(join(ROOT, ".claude-plugin", "marketplace.json"), "utf8"));
  assert.equal(mp.plugins[0].source, "./plugin");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/layout.test.mjs`
Expected: FAIL with `missing plugin/.claude-plugin/plugin.json`.

- [ ] **Step 3: Move the files**

```bash
mkdir -p plugin/.claude-plugin
git mv .claude-plugin/plugin.json plugin/.claude-plugin/plugin.json
git mv .claude-plugin/icon.png plugin/.claude-plugin/icon.png
git mv agents plugin/agents
git mv skills plugin/skills
git mv scripts plugin/scripts
git mv templates plugin/templates
cp LICENSE plugin/LICENSE
git add plugin/LICENSE
```

- [ ] **Step 4: Point the marketplace, tests, CI and package.json at `plugin/`**

In `.claude-plugin/marketplace.json` change `"source": "./",` to `"source": "./plugin",`.

In `tests/helpers.mjs` change
`export const SCRIPTS = resolve(HERE, "..", "scripts");`
to
`export const SCRIPTS = resolve(HERE, "..", "plugin", "scripts");`
and change the comment line `// Every script under scripts/ resolves the project root from CLAUDE_PROJECT_DIR,` to `// Every script under plugin/scripts/ resolves the project root from CLAUDE_PROJECT_DIR,`.

In `.github/workflows/validate.yml`:
- `run: npx -y @anthropic-ai/claude-code plugin validate ./.claude-plugin/plugin.json --strict` → `run: npx -y @anthropic-ai/claude-code plugin validate ./plugin/.claude-plugin/plugin.json --strict`
- `for f in scripts/*.mjs; do` → `for f in plugin/scripts/*.mjs; do` (Task 5 adds `plugin/scripts/lib/*.mjs` once that folder exists).
- `run: node --test tests/*.test.mjs` stays unchanged.

In `package.json` `scripts`:
- `"check": "for f in plugin/scripts/*.mjs; do node --check \"$f\" || exit 1; done",`
- `"validate": "npx -y @anthropic-ai/claude-code plugin validate . --strict && npx -y @anthropic-ai/claude-code plugin validate ./plugin/.claude-plugin/plugin.json --strict"`

- [ ] **Step 5: Run the whole suite and both validators**

Run: `node --test tests/*.test.mjs`
Expected: all tests PASS (including `layout.test.mjs`).

Run: `claude plugin validate . --strict && claude plugin validate ./plugin/.claude-plugin/plugin.json --strict`
Expected: both end with `✔ Validation passed`.

- [ ] **Step 6: Commit**

```bash
git add -A .claude-plugin plugin tests/helpers.mjs tests/layout.test.mjs .github/workflows/validate.yml package.json
git commit -m "refactor: move the plugin into plugin/ so the directory scans only shipped files"
```

---

### Task 2: Remove hooks, the pre-commit installer and `#!` lines

**Files:**
- Delete: `hooks/hooks.json` (repo root; whole `hooks/` folder)
- Delete: `plugin/scripts/resolve-browser-secrets.mjs`, `plugin/scripts/install-precommit.sh`
- Modify: every `plugin/scripts/*.mjs` (drop line 1 `#!/usr/bin/env node`)
- Modify: `plugin/scripts/catalog-diff.mjs` (drop `--session-start` / `--post-tool`)
- Modify: `plugin/skills/init/SKILL.md` (Phase 6, receipt, notes, `allowed-tools`)
- Modify: `plugin/skills/sync/SKILL.md` (`description`)
- Test: `tests/directory-policy.test.mjs` (create)

**Interfaces:**
- Produces: `tests/directory-policy.test.mjs` with helpers `walk`, `rel`, `text`, constants `PLUGIN`, `FILES`, `TEXT_FILES`. Tasks 3, 4, 6 and 7 append `describe(...)` blocks to the end of this file and reuse those helpers.

Rules: hooks of every type are refused for non-Verified orgs; scripts are run with `node …`, so `#!` lines are unnecessary.

- [ ] **Step 1: Write the failing test** — create `tests/directory-policy.test.mjs`:

```js
// Guards the directory-policy invariants for the shipped plugin folder.
// The Claude plugin directory scans only plugin/; these checks keep out what
// got v1.1.3 refused (docs/AUDIT.md, Pass 10). Later tasks append more blocks.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = join(ROOT, "plugin");

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === ".DS_Store") continue;
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...walk(abs));
    else out.push(abs);
  }
  return out;
}
const FILES = walk(PLUGIN);
const rel = (abs) => relative(PLUGIN, abs).split("\\").join("/");
const text = (abs) => readFileSync(abs, "utf8");
const TEXT_FILES = FILES.filter((f) => /\.(md|mjs|json|html|txt)$/.test(f) || f.endsWith("LICENSE"));

describe("directory policy: no local code that runs by itself", () => {
  test("ships no hooks", () => {
    assert.equal(existsSync(join(PLUGIN, "hooks")), false);
    const manifest = JSON.parse(text(join(PLUGIN, ".claude-plugin", "plugin.json")));
    assert.equal(manifest.hooks, undefined);
  });

  test("ships no shell scripts and no #! files", () => {
    assert.deepEqual(FILES.filter((f) => f.endsWith(".sh")).map(rel), []);
    assert.deepEqual(TEXT_FILES.filter((f) => text(f).startsWith("#!")).map(rel), []);
  });

  test("skills no longer mention hooks or the pre-commit installer", () => {
    const md = TEXT_FILES.filter((f) => f.endsWith(".md"));
    // resolve-browser-secrets is still named in init's stagehand bullet until Task 4 deletes it.
    const hits = md.filter((f) => /install-precommit|file-change hook/.test(text(f)));
    assert.deepEqual(hits.map(rel), []);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/directory-policy.test.mjs`
Expected: FAIL — `ships no shell scripts and no #! files` lists `scripts/auth-resolve.mjs` etc.

- [ ] **Step 3: Delete the hook material and strip `#!` lines**

```bash
git rm -r hooks
git rm plugin/scripts/resolve-browser-secrets.mjs plugin/scripts/install-precommit.sh
for f in plugin/scripts/*.mjs; do sed -i '' '1{/^#!/d;}' "$f"; done
```
(BSD `sed` on macOS; on Linux use `sed -i '1{/^#!/d;}'`.)

- [ ] **Step 4: Drop the hook-only modes from `plugin/scripts/catalog-diff.mjs`**

Replace the header comment block (the lines starting `// Compares source-file SHAs` through `//   --post-tool      marker flag`) with:

```js
// Compares source-file SHAs against QA-tests/.qa-catalog/fingerprints.json and emits a drift report.
// Run on demand by /qa-my-app:status, /qa-my-app:sync and /qa-my-app:run-all (v2 ships no hooks).
// Modes:
//   --json           print JSON drift report to stdout (used as context in /qa-my-app:sync)
//   --silent         emit nothing on no drift, a one-line note on drift
//   --notify         print a one-line nudge ("⚠ 2 routes drifted — run /qa-my-app:sync")
//   --precommit      exit 1 if drift detected (for a user-installed git pre-commit hook)
```

Delete the whole `if (flags.has("--session-start")) { … }` block (from `if (flags.has("--session-start")) {` through its closing `}` before `if (flags.has("--notify") || flags.has("--silent")) {`).

- [ ] **Step 5: Edit `plugin/skills/init/SKILL.md`**

In `allowed-tools`, delete `, Bash(bash "${CLAUDE_PLUGIN_ROOT}/scripts/install-precommit.sh" *)`.

Delete the whole section from `### Phase 6 — Install pre-commit hook (optional but recommended)` up to (not including) `### Phase 7 — Summary`, then rename `### Phase 7 — Summary` to `### Phase 6 — Summary`.

In the receipt block delete the line `  ✓ Pre-commit drift guard: <installed | skipped>`.

Replace the note line
`- Reminder: run \`/qa-my-app:sync\` after code changes, or let the file-change hook nudge you.`
with
`- Reminder: run \`/qa-my-app:sync\` after code changes; \`/qa-my-app:status\` reports drift on demand.`

- [ ] **Step 6: Edit `plugin/skills/sync/SKILL.md` `description`**

Replace `Run after pulling changes, before committing, or whenever the file-change hook prompts you.` with `Run after pulling changes, before committing, or when /qa-my-app:status reports drift.`

- [ ] **Step 7: Run the tests**

Run: `node --test tests/*.test.mjs`
Expected: all PASS (`drift.test.mjs` still passes; it only uses `--silent`, `--json`, `--precommit`, `--notify`).

- [ ] **Step 8: Commit**

```bash
git add -A hooks plugin tests/directory-policy.test.mjs
git commit -m "fix: remove hooks, the pre-commit installer and #! lines (directory policy)"
```

---

### Task 3: Rewrite inline shell as instructions

**Files:**
- Modify: `plugin/skills/{init,run,run-all,scan,status,sync,verify}/SKILL.md` (context blocks + `allowed-tools`)
- Test: append to `tests/directory-policy.test.mjs`

**Interfaces:**
- Consumes: helpers `TEXT_FILES`, `rel`, `text` from Task 2's test file.

Rules: no `` !` `` and no ` ```! ` anywhere in `plugin/`; file-existence checks use Read/Glob, never `test`/`ls`; scripts still run via `node "${CLAUDE_PLUGIN_ROOT}/scripts/…"`.

- [ ] **Step 1: Write the failing test** — append to the end of `tests/directory-policy.test.mjs`:

```js
describe("directory policy: no inline shell", () => {
  test("no !`…` or ```! blocks in skills or agents", () => {
    const md = TEXT_FILES.filter((f) => f.endsWith(".md"));
    const hits = [];
    for (const f of md) {
      text(f).split("\n").forEach((line, i) => {
        if (/(^|\s)!`/.test(line) || /^\s*```!/.test(line)) hits.push(`${rel(f)}:${i + 1}`);
      });
    }
    assert.deepEqual(hits, []);
  });

  test("status no longer pre-approves the test command", () => {
    const status = text(join(PLUGIN, "skills", "status", "SKILL.md"));
    assert.equal(status.includes("Bash(test *)"), false);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/directory-policy.test.mjs`
Expected: FAIL listing 19 lines such as `skills/init/SKILL.md:11`.

- [ ] **Step 3: Replace each skill's context block with the exact text below**

`plugin/skills/init/SKILL.md` — replace the block from `## Project context` through the line `- Existing QA-tests folder: …` with:

```markdown
## Gather context first
Before Phase 0, collect these three facts and keep them for the rest of this skill:
1. **Repo root** — run `git rev-parse --show-toplevel` with Bash. If it fails, use the current working directory.
2. **Framework detection** — run `node "${CLAUDE_PLUGIN_ROOT}/scripts/detect-framework.mjs"` with Bash and keep its JSON output.
3. **Existing QA-tests folder** — Glob `QA-tests/**`. Any match means `EXISTS`; no match means `MISSING`.
```

`plugin/skills/run/SKILL.md` — replace the block from `## Project context` through `- Catalog present: …` with:

```markdown
## Gather context first
1. **Task id** — `$ARGUMENTS`.
2. **Task file** — Glob `QA-tests/tasks/$ARGUMENTS*.md` and take the first match in sorted order. No match means there is no task file.
3. **Catalog present** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.
```

`plugin/skills/run-all/SKILL.md` — replace the block from `## Project context` through `- Filter argument: \`$ARGUMENTS\`` with:

```markdown
## Gather context first
1. **Catalog present** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.
2. **Task count** — Glob `QA-tests/tasks/T*.md` and count the matches.
3. **Recent runs** — Glob `QA-tests/results/runs/*/run.json`; the parent folder names are run ids that sort by time. Keep the three newest.
4. **Filter argument** — `$ARGUMENTS`.
```

`plugin/skills/scan/SKILL.md` — replace the block from `## Project context` through `- Existing catalog: …` with:

```markdown
## Gather context first
1. **Framework** — run `node "${CLAUDE_PLUGIN_ROOT}/scripts/detect-framework.mjs"` with Bash and keep its JSON output.
2. **Existing catalog** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.
```

`plugin/skills/status/SKILL.md` — replace the block from `## Snapshot` through `- Drift vs. source: …` with:

```markdown
## Snapshot
Run these two read-only commands with Bash and keep both outputs:
1. **Inventory** — `node "${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs"`
2. **Drift vs. source** — `node "${CLAUDE_PLUGIN_ROOT}/scripts/catalog-diff.mjs" --notify`
```
and in its `allowed-tools` delete `, Bash(test *)`. Replace `Present the two snapshots above` with `Present the two snapshot outputs` and `Keep the report to what the two snapshot commands returned.` stays as is.

`plugin/skills/sync/SKILL.md` — replace the block from `## Project context` through `- Recent changes: …` with:

```markdown
## Gather context first
1. **Catalog present** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.
2. **Drift report** — run `node "${CLAUDE_PLUGIN_ROOT}/scripts/catalog-diff.mjs" --json` with Bash. If it fails, use `{"error":"no-catalog"}`.
3. **Framework** — run `node "${CLAUDE_PLUGIN_ROOT}/scripts/detect-framework.mjs"` with Bash.
4. **Recent changes** — run `git diff --name-only HEAD~5..HEAD` with Bash and keep at most the first 100 lines. If it fails (a young repo), use an empty list.
```

`plugin/skills/verify/SKILL.md` — replace the block from `## Project context` through `- Filter argument: \`$ARGUMENTS\`` with:

```markdown
## Gather context first
1. **Catalog present** — Glob `QA-tests/catalog.json`. A match means `YES`, otherwise `NO`.
2. **Change scope** — run `node "${CLAUDE_PLUGIN_ROOT}/scripts/change-scope.mjs"` with Bash. If it fails, use `{"error":"no-catalog"}`.
3. **Current branch** — run `git rev-parse --abbrev-ref HEAD` with Bash.
4. **Connected MCP servers** — run `claude mcp list` with Bash. If it fails, treat the list as empty.
5. **Filter argument** — `$ARGUMENTS`.
```
and in its `allowed-tools`, after `Bash(git rev-parse *), ` insert `Bash(claude mcp list *), `.

- [ ] **Step 4: Fix references to the old block names**

In `plugin/skills/init/SKILL.md`, `If \`Existing QA-tests folder\` is \`EXISTS\`` stays valid (same fact name). In `run-all`, `sync`, `verify` the text `If \`Catalog present\` is \`NO\`` stays valid. No other edits.

- [ ] **Step 5: Run the tests and validators**

Run: `node --test tests/*.test.mjs`
Expected: all PASS.
Run: `claude plugin validate ./plugin/.claude-plugin/plugin.json --strict`
Expected: `✔ Validation passed`.

- [ ] **Step 6: Commit**

```bash
git add plugin/skills tests/directory-policy.test.mjs
git commit -m "fix: rewrite skill inline shell as instructions to Claude (directory policy)"
```

---

### Task 4: Drop the stagehand / Browserbase engine

**Files:**
- Modify: `plugin/.claude-plugin/plugin.json` (`userConfig`)
- Modify: `plugin/skills/init/SKILL.md` (Phase 0 engine list, links)
- Modify: `plugin/skills/sync/SKILL.md` (pre-check link, "cloud session")
- Modify: `plugin/agents/qa-page-analyzer.md`, `plugin/agents/qa-test-runner.md` (Browser paragraph, engine row)
- Modify: `plugin/scripts/verify-result.mjs:78` (comment only)
- Test: append to `tests/directory-policy.test.mjs`

**Interfaces:**
- Produces: `browser_engine` ∈ {`playwright`, `chrome-devtools`}; the agent templates carry the capability table inline (no link outside `plugin/`).

Rules: no remote MCP server in the plugin; no link from `plugin/` into `docs/` at the repo root (those files are not shipped).

- [ ] **Step 1: Write the failing test** — append:

```js
describe("directory policy: no remote browser engine", () => {
  test("no stagehand or browserbase text outside status.mjs", () => {
    const hits = TEXT_FILES.filter(
      (f) => rel(f) !== "scripts/status.mjs" && /stagehand|browserbase/i.test(text(f)),
    );
    assert.deepEqual(hits.map(rel), []);
  });

  test("no userConfig for a Browserbase key and no .mcp.json", () => {
    const manifest = JSON.parse(text(join(PLUGIN, ".claude-plugin", "plugin.json")));
    assert.equal(manifest.userConfig.browserbase_api_key, undefined);
    assert.equal(existsSync(join(PLUGIN, ".mcp.json")), false);
  });

  test("no markdown link climbs out of plugin/", () => {
    const hits = TEXT_FILES.filter((f) => f.endsWith(".md") && /\]\((\.\.\/)+docs\//.test(text(f)));
    assert.deepEqual(hits.map(rel), []);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/directory-policy.test.mjs`
Expected: FAIL listing `skills/init/SKILL.md`, `agents/qa-test-runner.md`, `.claude-plugin/plugin.json`, etc.

- [ ] **Step 3: Edit `plugin/.claude-plugin/plugin.json` `userConfig`**

Delete the whole `"browserbase_api_key": { … },` entry.

Set `browser_engine.description` to:
`"Which browser-automation MCP the project-level browser agents drive: playwright (default; full screenshot/console/network fidelity, all browsers, and the only engine that supports logged-in testing) or chrome-devtools (Chrome-only, DevTools-grade performance + network insight; protected pages report BLOCKED). /qa-my-app:init writes the matching mcpServers block into .claude/agents/."`

Set `browser_channel.description` to:
`"Which browser to launch: chromium (default), chrome, msedge, firefox, webkit. chrome-devtools supports Chrome only."`

- [ ] **Step 4: Edit `plugin/skills/init/SKILL.md` Phase 0**

Delete the whole `- \`stagehand\` (Browserbase cloud): …` bullet including its yaml block and the paragraph that follows it (the one beginning `Claude Code never substitutes a \`sensitive: true\``).

Replace the line beginning `See [docs/browsers/](../../docs/browsers/README.md)` with:
`The capability map for both engines is inlined in each browser agent template.`

Replace the quote line beginning `> Project-scope (not plugin-scope) because` with:
`> Project-scope (not plugin-scope) because only \`.claude/agents/\` agents may declare inline \`mcpServers\` — that is what gives each parallel spawn its own isolated browser process.`

- [ ] **Step 5: Edit `plugin/skills/sync/SKILL.md`**

In the pre-check paragraph replace ` exactly as documented in \`/qa-my-app:init\` Phase 0 and [docs/browsers/](../../docs/browsers/README.md).` with ` exactly as documented in \`/qa-my-app:init\` Phase 0.`

Replace `Each \`qa-page-analyzer\` spawn gets its own browser process (or cloud session) — no \`contextId\` needed for isolation.` with `Each \`qa-page-analyzer\` spawn gets its own browser process — no \`contextId\` needed for isolation.`

- [ ] **Step 6: Edit both agent templates**

In `plugin/agents/qa-page-analyzer.md` replace the paragraph starting `**Browser.** Your inline \`mcpServers\` block gives this spawn` with:

```markdown
**Browser.** Your inline `mcpServers` block gives this spawn its own isolated browser process (no shared cookies/state) — navigate directly. `/qa-my-app:init` writes the block for the active `browser_engine`. Steps below name Playwright tools; on `chrome-devtools` use the equivalent:

| Capability | Playwright MCP | Chrome DevTools MCP |
|---|---|---|
| Navigate | `browser_navigate` | `navigate_page` / `new_page` |
| Click | `browser_click` | `click` |
| Type / fill | `browser_type` / `browser_fill_form` | `fill` / `fill_form` / `type_text` |
| Inspect / snapshot | `browser_snapshot` | `take_snapshot` |
| Screenshot to file | `browser_take_screenshot` | `take_screenshot` |
| Evaluate JS | `browser_evaluate` | `evaluate_script` |
| Console messages | `browser_console_messages` | `list_console_messages` |
| Network requests | `browser_network_requests` | `list_network_requests` |
```

In `plugin/agents/qa-test-runner.md` replace the paragraph starting `**Browser.** Your inline \`mcpServers\` block gives this spawn its own isolated browser process — you own it` with the same text and table, except its first sentence reads `**Browser.** Your inline \`mcpServers\` block gives this spawn its own isolated browser process — you own it, navigate directly.` and it ends after the table (drop the old stagehand sentence about limited capture).

In `plugin/agents/qa-test-runner.md` change the row `| Browser engine | <playwright / chrome-devtools / stagehand> |` to `| Browser engine | <playwright / chrome-devtools> |`.

In `plugin/agents/qa-page-analyzer.md` step 2, delete the sentence `(On the \`stagehand\` engine, which has no JS-eval tool, fall back to logging in via \`act\` instead.)` and in the screenshot bullet replace `If the engine cannot capture screenshots (\`stagehand\`), skip it and report \`"screenshot": null\`.` with `If the screenshot fails, report \`"screenshot": null\`.` (Task 6 rewrites step 2 fully; this keeps the test green now.)

In `plugin/agents/qa-test-runner.md` step 3, delete `(On the \`stagehand\` engine, log in via \`act\` instead.)`.

- [ ] **Step 7: Edit the comment in `plugin/scripts/verify-result.mjs`**

Replace `// screenshot-evidence warnings below (the stagehand engine cannot capture images).` with `// screenshot-evidence warnings below (only engines that capture images get them).`

- [ ] **Step 8: Find any remaining hit and fix it the same way**

Run: `grep -rniE 'stagehand|browserbase|\]\((\.\./)+docs/' plugin --include='*.md' --include='*.json' --include='*.mjs' --include='*.html' | grep -v 'scripts/status.mjs'`
Expected: no output. For any hit, delete the stagehand mention or replace a `../../docs/...` link with plain text.

- [ ] **Step 9: Run the tests and validator**

Run: `node --test tests/*.test.mjs` → all PASS.
Run: `claude plugin validate ./plugin/.claude-plugin/plugin.json --strict` → `✔ Validation passed`.

- [ ] **Step 10: Commit**

```bash
git add plugin tests/directory-policy.test.mjs
git commit -m "feat!: drop the stagehand/Browserbase engine — no remote MCP or API key in the plugin"
```

---

### Task 5: Password-free auth resolver + status

**Files:**
- Create: `plugin/scripts/lib/auth-map.mjs`
- Rewrite: `plugin/scripts/auth-resolve.mjs`
- Modify: `plugin/scripts/status.mjs` (credential block, agents block, warnings)
- Rewrite: `tests/auth-resolve.test.mjs`
- Create: `tests/status.test.mjs`
- Modify: `.github/workflows/validate.yml`, `package.json` (add `plugin/scripts/lib/*.mjs` to the `node --check` loop)

**Interfaces:**
- Produces (`plugin/scripts/lib/auth-map.mjs`):
  - `AUTH_FILE_REL: string` = `"QA-tests/.qa-catalog/auth.local.json"`
  - `PASSWORD_REMOVED: string` = `"password login removed in v2 — capture a storageState file for this role"`
  - `roleSlug(name: string): string`
  - `resolveRole(cwd: string, name: string, def: object|undefined): RoleStatus` where `RoleStatus = { role, slug, authMode, storageStatePath, resolved: boolean, reason: string }`
  - `loadAuthMap(cwd: string): { present: boolean, source: string|null, defaultRole: string, roles: Record<string, RoleStatus>, error?: string }`
  - `summarize(map): map & { rolesConfigured: string[], rolesResolved: string[], allResolved: boolean }`
- Produces (CLI `node plugin/scripts/auth-resolve.mjs`): `--json` → `summarize()` output; `--role <name> --json` → one `RoleStatus`; no flag or `--status` → human text. Exit 0 when all roles resolved (or no file), 1 otherwise or on invalid JSON (`{ present: true, error }`).
- Produces (`status.mjs --json`): `credentials.roles[name] = { authMode, slug, resolved, reason }`, `agents` includes `qa-page-analyzer-<slug>` / `qa-test-runner-<slug>` keys for each `storage-state` role, and a top-level `warnings: string[]`.
- Task 6's skills rely on the `slug` and `reason` fields.

Rules: the resolver must never open a storage-state file and never read `process.env` for credentials; paths resolve from the project root (`CLAUDE_PROJECT_DIR`).

- [ ] **Step 1: Write the failing tests** — replace `tests/auth-resolve.test.mjs` entirely:

```js
// auth-resolve.mjs in v2 handles no secrets: it only checks that each role's saved
// Playwright login file exists. The browser process loads that file; Claude never does.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { project, run, runJson } from "./helpers.mjs";

const AUTH = "QA-tests/.qa-catalog/auth.local.json";

describe("auth-resolve.mjs (v2, storage-state only)", () => {
  test("absent map is success with no roles", () => {
    const p = project();
    const { json, status } = runJson("auth-resolve.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.present, false);
    assert.deepEqual(json.rolesConfigured, []);
    assert.equal(status, 0);
    p.cleanup();
  });

  test("storage-state role resolves when the file exists, with a slug", () => {
    const p = project();
    p.json(AUTH, {
      version: 2,
      defaultRole: "admin",
      roles: { admin: { authMode: "storage-state", storageStatePath: "QA-tests/.qa-catalog/state/admin.json" } },
    });
    p.file("QA-tests/.qa-catalog/state/admin.json", "{}");
    const { json, status } = runJson("auth-resolve.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.roles.admin.resolved, true);
    assert.equal(json.roles.admin.slug, "admin");
    assert.equal(json.roles.admin.reason, "");
    assert.equal(status, 0);
    p.cleanup();
  });

  test("never opens the storage-state file", () => {
    const p = project();
    p.json(AUTH, { version: 2, roles: { user: { authMode: "storage-state", storageStatePath: "state/user.json" } } });
    p.file("state/user.json", "SECRET-COOKIE-VALUE not json at all");
    const r = run("auth-resolve.mjs", ["--json"], { cwd: p.dir });
    assert.equal(r.status, 0);
    assert.equal(JSON.parse(r.stdout).roles.user.resolved, true);
    assert.equal(r.stdout.includes("SECRET-COOKIE-VALUE"), false);
    p.cleanup();
  });

  test("relative paths resolve from the project root", () => {
    const p = project();
    // v1 resolved this relative to QA-tests/; v2 must not.
    p.json(AUTH, { version: 2, roles: { user: { authMode: "storage-state", storageStatePath: ".qa-catalog/state/user.json" } } });
    p.file("QA-tests/.qa-catalog/state/user.json", "{}");
    const { json, status } = runJson("auth-resolve.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.roles.user.resolved, false);
    assert.match(json.roles.user.reason, /project root/);
    assert.equal(status, 1);
    p.cleanup();
  });

  test("legacy password roles are unresolved and never read the environment", () => {
    const p = project();
    p.json(AUTH, {
      version: 1,
      roles: {
        admin: { authMode: "shared-credentials", username: "a@b.test", password: "${QA_CRED_ADMIN_PASSWORD}" },
      },
    });
    const r = run("auth-resolve.mjs", ["--json"], { cwd: p.dir, env: { QA_CRED_ADMIN_PASSWORD: "hunter2-env-value" } });
    assert.equal(r.status, 1);
    assert.equal(r.stdout.includes("hunter2-env-value"), false);
    const json = JSON.parse(r.stdout);
    assert.equal(json.roles.admin.resolved, false);
    assert.match(json.roles.admin.reason, /password login removed in v2/);
    p.cleanup();
  });

  test("authMode none resolves; unknown modes do not", () => {
    const p = project();
    p.json(AUTH, { version: 2, roles: { anonymous: { authMode: "none" }, odd: { authMode: "magic" } } });
    const { json } = runJson("auth-resolve.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.roles.anonymous.resolved, true);
    assert.equal(json.roles.odd.resolved, false);
    assert.match(json.roles.odd.reason, /unknown authMode/);
    p.cleanup();
  });

  test("flags roles whose slugs collide", () => {
    const p = project();
    p.json(AUTH, {
      version: 2,
      roles: {
        Admin: { authMode: "storage-state", storageStatePath: "a.json" },
        admin: { authMode: "storage-state", storageStatePath: "b.json" },
      },
    });
    p.file("a.json", "{}");
    p.file("b.json", "{}");
    const { json } = runJson("auth-resolve.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.roles.admin.resolved, false);
    assert.match(json.roles.admin.reason, /same agent name as role "Admin"/);
    p.cleanup();
  });

  test("roleSlug lowercases and hyphenates", async () => {
    const { roleSlug } = await import("../plugin/scripts/lib/auth-map.mjs");
    assert.equal(roleSlug("Super Admin"), "super-admin");
    assert.equal(roleSlug("  QA_Lead!! "), "qa-lead");
    assert.equal(roleSlug("***"), "role");
  });

  test("--role falls back to defaultRole for an unknown role", () => {
    const p = project();
    p.json(AUTH, { version: 2, defaultRole: "anonymous", roles: { anonymous: { authMode: "none" } } });
    const { json } = runJson("auth-resolve.mjs", ["--role", "nope", "--json"], { cwd: p.dir });
    assert.equal(json.role, "anonymous");
    p.cleanup();
  });

  test("malformed JSON fails with a pointer to the file", () => {
    const p = project();
    p.file(AUTH, "{ not valid json");
    const r = run("auth-resolve.mjs", ["--json"], { cwd: p.dir });
    assert.equal(r.status, 1);
    const json = JSON.parse(r.stdout);
    assert.match(json.error, /Invalid JSON/);
    assert.match(json.error, /auth\.local\.json/);
    p.cleanup();
  });

  test("human-readable mode lists roles and reasons", () => {
    const p = project();
    p.json(AUTH, { version: 2, roles: { admin: { authMode: "storage-state", storageStatePath: "missing.json" } } });
    const r = run("auth-resolve.mjs", [], { cwd: p.dir });
    assert.match(r.stdout, /✗ admin: storage-state — storageState file not found: missing\.json/);
    p.cleanup();
  });
});
```

Create `tests/status.test.mjs`:

```js
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { project, run, runJson } from "./helpers.mjs";

const AUTH = "QA-tests/.qa-catalog/auth.local.json";

describe("status.mjs (v2)", () => {
  test("reports per-role agents and resolver reasons without reading env", () => {
    const p = project();
    p.json(AUTH, {
      version: 2,
      roles: {
        admin: { authMode: "storage-state", storageStatePath: "QA-tests/.qa-catalog/state/admin.json" },
        legacy: { authMode: "shared-credentials", password: "${QA_CRED_LEGACY_PASSWORD}" },
      },
    });
    p.file(".claude/agents/qa-test-runner-admin.md", "---\nname: qa-test-runner-admin\n---\n");
    const r = run("status.mjs", ["--json"], { cwd: p.dir, env: { QA_CRED_LEGACY_PASSWORD: "env-secret-xyz" } });
    assert.equal(r.stdout.includes("env-secret-xyz"), false);
    const json = JSON.parse(r.stdout);
    assert.equal(json.agents["qa-test-runner-admin"], true);
    assert.equal(json.agents["qa-page-analyzer-admin"], false);
    assert.equal(json.credentials.roles.admin.resolved, false);
    assert.match(json.credentials.roles.legacy.reason, /password login removed in v2/);
    p.cleanup();
  });

  test("status warns about a leftover Browserbase block", () => {
    const p = project();
    p.file(
      ".claude/agents/qa-test-runner.md",
      "---\nmcpServers:\n  - browserbase:\n      type: http\n      url: \"https://mcp.browserbase.com/mcp?browserbaseApiKey=abc\"\n---\n",
    );
    const { json } = runJson("status.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.warnings.length, 1);
    assert.match(json.warnings[0], /qa-test-runner\.md/);
    assert.match(json.warnings[0], /rotate your Browserbase API key/);
    const human = run("status.mjs", [], { cwd: p.dir });
    assert.match(human.stdout, /⚠ .*qa-test-runner\.md/);
    p.cleanup();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/auth-resolve.test.mjs tests/status.test.mjs`
Expected: FAIL (`slug` undefined, `Cannot find module …/lib/auth-map.mjs`, `json.warnings` undefined).

- [ ] **Step 3: Create `plugin/scripts/lib/auth-map.mjs`**

```js
// Per-role login map for QA My App v2. Pure stdlib.
// v2 never handles passwords: each protected role points at a Playwright
// storageState file the user captured by logging in themselves. The browser
// agent's own Playwright MCP process loads that file (--storage-state). This
// module only checks that the file exists -- it never opens, parses or prints it,
// and it never reads credentials from the environment.

import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export const AUTH_FILE_REL = "QA-tests/.qa-catalog/auth.local.json";
export const PASSWORD_REMOVED =
  "password login removed in v2 — capture a storageState file for this role";

export function roleSlug(name) {
  const slug = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "role";
}

export function resolveRole(cwd, name, def) {
  const authMode = (def && def.authMode) || "none";
  const storageStatePath = typeof def?.storageStatePath === "string" ? def.storageStatePath : "";
  const base = { role: name, slug: roleSlug(name), authMode, storageStatePath };
  const fail = (reason) => ({ ...base, resolved: false, reason });

  if (def && ("password" in def || "username" in def || authMode === "shared-credentials")) {
    return fail(PASSWORD_REMOVED);
  }
  if (authMode === "none") return { ...base, resolved: true, reason: "" };
  if (authMode !== "storage-state") {
    return fail(`unknown authMode "${authMode}" (expected none or storage-state)`);
  }
  if (!storageStatePath) return fail("storageStatePath is empty");
  const abs = isAbsolute(storageStatePath) ? storageStatePath : join(cwd, storageStatePath);
  let isFile = false;
  try {
    isFile = statSync(abs).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile) {
    return fail(`storageState file not found: ${storageStatePath} (v2 resolves paths from the project root)`);
  }
  return { ...base, resolved: true, reason: "" };
}

export function loadAuthMap(cwd) {
  const file = join(cwd, AUTH_FILE_REL);
  const empty = { present: false, source: null, defaultRole: "anonymous", roles: {} };
  if (!existsSync(file)) return empty;
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    return { ...empty, present: true, source: AUTH_FILE_REL, error: `Invalid JSON in ${AUTH_FILE_REL}: ${e.message}` };
  }
  const defs = raw && raw.roles && typeof raw.roles === "object" ? raw.roles : {};
  const roles = {};
  const slugOwner = {};
  for (const [name, def] of Object.entries(defs)) {
    let status = resolveRole(cwd, name, def);
    const owner = slugOwner[status.slug];
    if (owner !== undefined) {
      status = { ...status, resolved: false, reason: `role name gives the same agent name as role "${owner}" — rename one` };
    } else {
      slugOwner[status.slug] = name;
    }
    roles[name] = status;
  }
  return { present: true, source: AUTH_FILE_REL, defaultRole: raw.defaultRole || "anonymous", roles };
}

export function summarize(map) {
  const names = Object.keys(map.roles);
  const rolesResolved = names.filter((n) => map.roles[n].resolved);
  return { ...map, rolesConfigured: names, rolesResolved, allResolved: rolesResolved.length === names.length };
}
```

- [ ] **Step 4: Rewrite `plugin/scripts/auth-resolve.mjs`**

```js
// Checks the per-role login map at QA-tests/.qa-catalog/auth.local.json.
// Read-only. Pure stdlib. Handles no secrets: it reports, per role, whether the
// saved Playwright login file exists and which browser-agent slug serves it.
//
// Modes:
//   --json                  summary JSON (roles, slugs, resolved, reasons)
//   --role <name> [--json]  one role (falls back to defaultRole, then authMode none)
//   --status | (default)    human-readable summary (--status kept for v1 callers)
//
// File schema (v2):
//   { "version": 2, "defaultRole": "anonymous",
//     "roles": { "anonymous": { "authMode": "none" },
//                "admin": { "authMode": "storage-state",
//                           "storageStatePath": "QA-tests/.qa-catalog/state/admin.json" } } }

import { loadAuthMap, resolveRole, summarize } from "./lib/auth-map.mjs";

const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const argv = process.argv.slice(2);
const asJson = argv.includes("--json");
const roleIdx = argv.indexOf("--role");
const roleArg = roleIdx !== -1 ? argv[roleIdx + 1] : null;

const map = loadAuthMap(cwd);
if (map.error) {
  process.stdout.write(JSON.stringify({ present: true, error: map.error }));
  process.exit(1);
}

if (roleArg) {
  const role =
    map.roles[roleArg] || map.roles[map.defaultRole] || resolveRole(cwd, roleArg, { authMode: "none" });
  if (asJson) {
    process.stdout.write(JSON.stringify(role, null, 2));
  } else {
    process.stdout.write(
      `role: ${role.role}\nauthMode: ${role.authMode}\nresolved: ${role.resolved}` +
        (role.reason ? `\nreason: ${role.reason}` : "") +
        "\n",
    );
  }
  process.exit(role.resolved ? 0 : 1);
}

const summary = summarize(map);
if (asJson) {
  process.stdout.write(JSON.stringify(summary, null, 2));
} else {
  const out = ["QA saved logins (per-role)", "=========================="];
  if (!summary.present) {
    out.push("  - no auth.local.json — protected pages need auth_mode storage-state or per-role");
  } else {
    out.push(`  source: ${summary.source}`);
    out.push(`  default role: ${summary.defaultRole}`);
    for (const n of summary.rolesConfigured) {
      const r = summary.roles[n];
      out.push(`  ${r.resolved ? "✓" : "✗"} ${n}: ${r.resolved ? r.authMode : `${r.authMode} — ${r.reason}`}`);
    }
  }
  process.stdout.write(out.join("\n") + "\n");
}
process.exit(summary.allResolved ? 0 : 1);
```

- [ ] **Step 5: Update `plugin/scripts/status.mjs`**

1. Change the import lines to:
```js
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadAuthMap, summarize } from "./lib/auth-map.mjs";
```
(Keep `statSync` only if it is still used elsewhere in the file; otherwise drop it from the import.)

2. Replace the whole credential block — from the comment `// Per-role credential health (redacted — never reads or prints secret values).` through the closing `}` of `if (authFile && authFile.roles …) { … }` — with:
```js
// Per-role saved-login health. v2 handles no secrets: lib/auth-map.mjs only
// checks that each role's storageState file exists.
const authMap = loadAuthMap(cwd);
let credentials = null;
if (authMap.present && !authMap.error) {
  const s = summarize(authMap);
  credentials = {
    present: true,
    source: s.source,
    defaultRole: s.defaultRole,
    rolesConfigured: s.rolesConfigured,
    rolesResolved: s.rolesResolved,
    roles: Object.fromEntries(
      Object.entries(s.roles).map(([n, r]) => [n, { authMode: r.authMode, slug: r.slug, resolved: r.resolved, reason: r.reason }]),
    ),
  };
  for (const r of Object.values(s.roles)) {
    if (r.authMode !== "storage-state") continue;
    for (const base of ["qa-page-analyzer", "qa-test-runner"]) {
      agents[`${base}-${r.slug}`] = existsSync(join(cwd, ".claude", "agents", `${base}-${r.slug}.md`));
    }
  }
}

// v1.1.3 could write a real Browserbase key into these files; v2 removed that engine.
const warnings = [];
const agentsDir = join(cwd, ".claude", "agents");
if (existsSync(agentsDir)) {
  for (const name of readdirSync(agentsDir)) {
    if (!/^qa-.*\.md$/.test(name)) continue;
    let body = "";
    try {
      body = readFileSync(join(agentsDir, name), "utf8");
    } catch {
      continue;
    }
    if (/browserbase/i.test(body)) {
      warnings.push(
        `.claude/agents/${name} still has a Browserbase server block — delete the file, re-run /qa-my-app:init, and rotate your Browserbase API key (v1.1.3 may have written it there)`,
      );
    }
  }
}
```
`agents` must be declared with `const agents = …` before this block (it already is, above the catalog section) — keep it as an object so new keys can be added.

3. In the `status` object add `warnings,` after `lastRun,`.

4. In the human-readable output, right after `out.push("");` that follows the browser-agent loop, insert:
```js
for (const w of warnings) out.push(`  ⚠ ${w}`);
if (warnings.length) out.push("");
```

5. In the human credential section replace the heading `"  Per-role credentials (QA-tests/.qa-catalog/auth.local.json):"` with `"  Saved logins (QA-tests/.qa-catalog/auth.local.json):"` and the `detail` expression with:
```js
const detail = r.resolved ? r.authMode : `${r.authMode} — ${r.reason}`;
```

- [ ] **Step 6: Add `lib` to the syntax checks**

In `.github/workflows/validate.yml` change `for f in plugin/scripts/*.mjs; do` to `for f in plugin/scripts/*.mjs plugin/scripts/lib/*.mjs; do`.
In `package.json` change the `check` script to `"for f in plugin/scripts/*.mjs plugin/scripts/lib/*.mjs; do node --check \"$f\" || exit 1; done"`.

- [ ] **Step 7: Run the tests**

Run: `node --test tests/*.test.mjs && npm run check`
Expected: all PASS; `npm run check` exits 0.

- [ ] **Step 8: Commit**

```bash
git add plugin/scripts tests/auth-resolve.test.mjs tests/status.test.mjs .github/workflows/validate.yml package.json
git commit -m "feat!: password-free auth resolver — roles map to saved Playwright logins only"
```

---

### Task 6: Per-role browser agents and password-free skills

**Files:**
- Modify: `plugin/.claude-plugin/plugin.json` (`userConfig`: `auth_mode`, `auth_storage_state_path`; delete `auth_username`, `auth_password`, `auth_credentials_file`)
- Modify: `plugin/agents/qa-page-analyzer.md`, `plugin/agents/qa-test-runner.md` (input schema, login steps)
- Modify: `plugin/agents/test-author.md` (auth style rule)
- Modify: `plugin/skills/init/SKILL.md` (settings table, Phase 0, Phase 0.5, Phase 3 payload, receipt, notes)
- Modify: `plugin/skills/run/SKILL.md`, `plugin/skills/run-all/SKILL.md`, `plugin/skills/verify/SKILL.md`, `plugin/skills/scan/SKILL.md`, `plugin/skills/sync/SKILL.md`, `plugin/skills/status/SKILL.md`
- Test: append to `tests/directory-policy.test.mjs`

**Interfaces:**
- Consumes: `auth-resolve.mjs --json` output from Task 5 (`roles[name].slug`, `.authMode`, `.storageStatePath`, `.resolved`, `.reason`).
- Produces: browser-agent payload `settings` = `{ browserChannel, headless, settleMs, authMode, defaultRole, role, loginState }` with `loginState` ∈ `"storage-state" | "none"`. Per-role agent files `.claude/agents/qa-page-analyzer-<slug>.md` and `.claude/agents/qa-test-runner-<slug>.md`.

Rules: no username/password anywhere; Claude never reads a storage-state file; spawning a subagent needs no `allowed-tools` grant (docs: "Launching the subagent doesn't itself prompt for permission"), so add no `Agent(...)` entries for per-role agents.

**Block ROLE-DISPATCH** — insert this exact text where steps below say so:

```markdown
**Pick the browser agent for each spawn.** QA My App never logs in and never handles a password: a protected role's browser starts already signed in from a saved Playwright storage-state file.
1. Find the spawn's role. For a task: its `Required role` field (default `${user_config.default_role}`, then `anonymous`). For a route analysis: the first entry of the route's `rolesAllowed` if it is non-empty, `${user_config.default_role}` if it is `[]`, `anonymous` if it is `null` or absent.
2. If `${user_config.auth_mode}` is `per-role`, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" --json` once for this skill run. If the role has an entry whose `authMode` is `storage-state`, use agent `<base>-<slug>` (`<base>` is `qa-page-analyzer` or `qa-test-runner`; `<slug>` is that entry's `slug`) with `settings.loginState` = `"storage-state"`. If that entry has `resolved: false`, tell the user its `reason` once and still spawn the agent. If `.claude/agents/<base>-<slug>.md` does not exist: for an analyzer, spawn `<base>` with `loginState` `"none"`; for a runner, do not spawn — record the task as BLOCKED with the note `no browser agent for role <role> — re-run /qa-my-app:init`.
3. Else, if `${user_config.auth_mode}` is `storage-state` and `${user_config.browser_engine}` is `playwright` or empty, use `<base>` with `loginState` `"storage-state"`.
4. Otherwise use `<base>` with `loginState` `"none"`.
Never read a storage-state file, never print one, and never put a username or password in a payload.
```

- [ ] **Step 1: Write the failing test** — append:

```js
describe("directory policy: no credential handling", () => {
  const md = () => TEXT_FILES.filter((f) => f.endsWith(".md") || f.endsWith(".json"));

  test("no password or env-var credential text in skills, agents or manifest", () => {
    const rx = /QA_CRED|shared-credentials|credentialsByRole|auth_password|auth_username|\$\{ENV_VAR\}|"password"/;
    assert.deepEqual(md().filter((f) => rx.test(text(f))).map(rel), []);
  });

  test("userConfig has no username/password/credential-file options", () => {
    const uc = JSON.parse(text(join(PLUGIN, ".claude-plugin", "plugin.json"))).userConfig;
    for (const k of ["auth_username", "auth_password", "auth_credentials_file"]) assert.equal(uc[k], undefined, k);
  });

  test("browser agents read loginState, and init writes per-role agents with --storage-state", () => {
    for (const a of ["qa-page-analyzer.md", "qa-test-runner.md"]) {
      assert.match(text(join(PLUGIN, "agents", a)), /settings\.loginState/);
    }
    const init = text(join(PLUGIN, "skills", "init", "SKILL.md"));
    assert.match(init, /"--isolated", "--storage-state"/);
    assert.match(init, /qa-test-runner-<slug>/);
  });

  test("every browser-dispatching skill carries the role-dispatch block", () => {
    for (const s of ["init", "run", "run-all", "verify", "scan", "sync"]) {
      assert.match(text(join(PLUGIN, "skills", s, "SKILL.md")), /Pick the browser agent for each spawn/, s);
    }
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/directory-policy.test.mjs`
Expected: FAIL listing `skills/init/SKILL.md`, `agents/qa-test-runner.md`, `.claude-plugin/plugin.json`, …

- [ ] **Step 3: Edit `plugin/.claude-plugin/plugin.json` `userConfig`**

Delete the `auth_username`, `auth_password` and `auth_credentials_file` entries.

Set `auth_mode.description` to:
`"How protected routes are reached: none, storage-state (one saved Playwright login at auth_storage_state_path for every protected route), or per-role (a saved login per role, listed in the gitignored QA-tests/.qa-catalog/auth.local.json). QA My App never handles passwords: you log in yourself once and save the browser's storage state; the Playwright browser process loads it. Playwright engine only."`

Set `auth_storage_state_path.description` to:
`"Path to a Playwright storageState JSON (cookies + localStorage) captured after you log in yourself. Used when auth_mode is storage-state. Loaded by the browser agent's Playwright process; QA My App never reads it. Keep it gitignored — it is a live session."`

- [ ] **Step 4: Edit `plugin/agents/qa-test-runner.md`**

In the `## Input` JSON example replace the whole `"settings": { … }` object with:
```json
  "settings": {
    "browserChannel": "chromium",
    "headless": true,
    "settleMs": 5000,
    "authMode": "per-role",
    "defaultRole": "anonymous",
    "role": "admin",
    "loginState": "storage-state"
  }
```
Replace the `> \`credentialsByRole\` is the per-role credential map …` note with:
```markdown
> `settings.loginState` is `"storage-state"` when this agent's Playwright process was started with the role's saved login (`--storage-state` in your `mcpServers` args), and `"none"` when the browser is anonymous. You never receive or type a password.
```
Replace execution-contract steps 2 and 3 (from `2. **Resolve the credential for \`requiredRole\`.**` through the end of step 3's bullet list) with:
```markdown
2. **Login state.** You never log in and never handle passwords.
   - `settings.loginState` `"storage-state"` → your browser is already signed in as `requiredRole`.
   - `settings.loginState` `"none"` and the task has `Requires auth: yes` → do not try to sign in. Record the task `BLOCKED`, add `DEF-no-login-state-<requiredRole>` ("no saved login for role <requiredRole> — capture a storageState file and re-run /qa-my-app:init"), and stop.
   - Set the `| Role |` output field to `requiredRole`.

3. **Navigate to the app.** Open `devUrl` plus the task's route. If a protected task lands on a login wall or sign-in form, the saved login has expired: record `BLOCKED`, add `DEF-session-expired-<requiredRole>` ("saved login for role <requiredRole> expired — re-capture its storageState file"), and stop. Never type credentials into a login form; the only exception is the obviously fake dummy values a login page's own validation cases supply.
```
In the Memory section replace `- Login flow that worked for this repo (URL, selectors, expected post-login URL).` with `- Which routes bounce to a login wall when a saved login expires.`

- [ ] **Step 5: Edit `plugin/agents/qa-page-analyzer.md`**

Replace the `"settings": { … }` object in its input example with the same object as Step 4, and replace the `> \`credentialsByRole\` …` note with the same note as Step 4.

Replace step 2 (from `2. **Open the page** at` through the bullet `- If \`requiresAuth\` is true but auth fails, …`) with:
```markdown
2. **Open the page** at `${devUrl}${route.path}`. Wait `settings.settleMs` after navigation. Login state:
   - You never log in and never handle passwords. If `settings.loginState` is `"storage-state"`, your browser process started with the saved login for `settings.role`, so you are already signed in. If it is `"none"`, the browser is anonymous.
   - If the route `requiresAuth` and you land on a login wall or sign-in form, record `authFailed: true`, describe the wall, and set `authNote` to `"no saved login for role <settings.role>"` when `loginState` is `"none"`, otherwise `"saved login for role <settings.role> expired — re-capture its storageState file"`. Do **not** skip the route — inventory what is visible.
```
In its output JSON example add `"authNote": "",` on the line after `"authFailed": false,`.
Replace `- Auth flow used to log in (URL, selectors, expected post-login URL).` with `- Which routes bounce to a login wall without a saved login.`

- [ ] **Step 6: Edit `plugin/agents/test-author.md`**

Replace the style rule starting `- If the page has authentication, the first step is "Sign in as <role>".` with:
```markdown
- If the page has authentication, set `Requires auth: yes` and the `Required role`. Do not write a sign-in step or any credentials: the runner's browser starts already signed in for that role from a saved login. Never write a literal username or password into a task file.
- **Login and sign-up pages themselves:** author every validation and negative case (empty fields, malformed email, too-short input) with obviously fake dummy values such as `not-an-email` and `x`. Author the valid-credential success case as a TC whose only step is `Mark BLOCKED — requires a real password, which QA My App v2 does not handle`, so the runner reports it BLOCKED instead of guessing.
```

- [ ] **Step 7: Edit `plugin/skills/init/SKILL.md`**

a) Settings table: delete the row `| Credential map | \`${user_config.auth_credentials_file}\` |` and after the `| Auth mode |` row insert `| Saved login (storage-state mode) | \`${user_config.auth_storage_state_path}\` |`.

b) Phase 0, after the chrome-devtools bullet (and its `(Drop \`--headless\` …)` line), insert:
````markdown
**Saved login for `storage-state` mode.** If `${user_config.auth_mode}` is `storage-state` and the engine is `playwright` (or empty), in both freshly written files replace the `args:` line with:
```yaml
      args: ["-y", "@playwright/mcp@0.0.78", "--isolated", "--storage-state", "${user_config.auth_storage_state_path}"]
```
Do not touch a file you left unchanged because it already existed.
````

c) Replace all of Phase 0.5 (from `### Phase 0.5 — Scaffold the per-role credential map` through the line `If \`auth_mode\` is \`none\`, \`shared-credentials\`, or \`storage-state\`, skip this phase — the single-credential path still works unchanged.`) with:
````markdown
### Phase 0.5 — Saved logins per role

Run this phase only when `${user_config.auth_mode}` is `per-role`. QA My App never handles passwords: each protected role uses a Playwright storage-state file (cookies + localStorage) that the user saves after logging in themselves, and that role's browser agents load it when their browser starts.

1. Create the folder `QA-tests/.qa-catalog/state` (`mkdir -p QA-tests/.qa-catalog/state`).
2. **Only if** `QA-tests/.qa-catalog/auth.local.json` does not exist, write a map built from `${user_config.available_roles}` plus `${user_config.default_role}` and `anonymous`. `anonymous` gets `{ "authMode": "none" }`; every other role gets a `storage-state` entry whose path is `QA-tests/.qa-catalog/state/<role>.json`:
   ```json
   {
     "version": 2,
     "defaultRole": "${user_config.default_role}",
     "roles": {
       "anonymous": { "authMode": "none" },
       "admin": { "authMode": "storage-state", "storageStatePath": "QA-tests/.qa-catalog/state/admin.json" }
     }
   }
   ```
3. **Gitignore the saved logins.** Ensure the project's root `.gitignore` contains both lines (append only if missing):
   ```
   QA-tests/.qa-catalog/auth.local.json
   QA-tests/.qa-catalog/state/
   ```
4. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" --json` and keep the result.
5. **Write one browser-agent pair per saved-login role.** Only when `${user_config.browser_engine}` is `playwright` (or empty). For every role whose `authMode` is `storage-state`:
   - If `.claude/agents/qa-page-analyzer-<slug>.md` does not exist (`<slug>` is the role's `slug` from step 4), read `${CLAUDE_PLUGIN_ROOT}/agents/qa-page-analyzer.md` and write it there with exactly three changes: the `name:` line becomes `name: qa-page-analyzer-<slug>`; append ` Signed in as role <role> from a saved login.` to the end of the `description:` value; the `args:` line becomes `      args: ["-y", "@playwright/mcp@0.0.78", "--isolated", "--storage-state", "<storageStatePath>"]` with the role's `storageStatePath` exactly as written in the map.
   - Do the same for `qa-test-runner` → `.claude/agents/qa-test-runner-<slug>.md`.
   - Leave existing files unchanged.
   If the engine is `chrome-devtools`, write no per-role agents and tell the user once: "Logged-in testing needs the Playwright engine; protected pages will be reported BLOCKED on chrome-devtools."
6. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs"` and show its output. For each `✗` role, tell the user to log in to the app as that role and save the browser's storage state to the listed path, following Playwright's authentication guide: https://playwright.dev/docs/auth. Never ask for a password. If the user pastes one, say it is not used and is not stored.
````

d) Phase 3: replace the paragraphs from `When \`auth_mode\` is \`per-role\`, first resolve the credential map once` through `… it resolves to that literal string, not the password.` with Block ROLE-DISPATCH. Then replace the per-agent `"settings": { … }` object with:
```json
  "settings": {
    "browserChannel": "${user_config.browser_channel}",
    "headless": ${user_config.browser_headless},
    "settleMs": ${user_config.settle_ms},
    "authMode": "${user_config.auth_mode}",
    "defaultRole": "${user_config.default_role}",
    "role": "<the route's analysis role>",
    "loginState": "<storage-state | none, from the dispatch block>"
  }
```
Replace `If a route requires authentication and \`auth_mode\` is \`none\`, record \`requiresAuth: true\` and the auth-wall behavior in the analysis — do not skip it.` with `If a route requires authentication and no saved login applies, the analyzer records \`authFailed: true\` with an \`authNote\` — do not skip it.`

e) Phase 5 catalog `auth` block: replace `"credentialSource": "QA-tests/.qa-catalog/auth.local.json",` with `"loginMap": "QA-tests/.qa-catalog/auth.local.json",` and in the paragraph after it replace `\`rolesConfigured\` is the \`rolesResolved\` list from \`node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" --status --json\`. It lets \`/qa-my-app:status\` report which roles still need credentials.` with `\`rolesConfigured\` is the \`rolesResolved\` list from \`node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" --json\`. It lets \`/qa-my-app:status\` report which roles still need a saved login.`

f) Receipt: replace `  ✓ 2 browser agents installed to .claude/agents/ (engine: <browser_engine>)` with `  ✓ <2 + 2×R> browser agents installed to .claude/agents/ (engine: <browser_engine>; R = per-role pairs)` and `  ✓ Per-role credentials: <X/Y roles resolved | "single shared credential" | "none">` with `  ✓ Saved logins: <X/Y roles ready | "single saved login" | "none">`.

g) Last note: replace `- Commit \`.claude/agents/qa-page-analyzer.md\` and \`.claude/agents/qa-test-runner.md\` so the whole team shares the same browser-agent versions.` with `- Commit every \`.claude/agents/qa-*.md\` file (they hold only file paths, no secrets) so the whole team shares the same browser agents. Never commit \`QA-tests/.qa-catalog/state/\` — those files are live sessions.`

h) First paragraph of `## Instructions`: replace `and the **project-level name** for the browser agent (\`qa-page-analyzer\`, installed in Phase 0 below)` with `and the **project-level names** for the browser agents (\`qa-page-analyzer\`, or \`qa-page-analyzer-<slug>\` per role — installed in Phases 0 and 0.5 below)`.

- [ ] **Step 8: Edit `plugin/skills/run/SKILL.md`**

Keep `allowed-tools` unchanged (the dispatch block still runs `auth-resolve.mjs`).

In Phase 2, replace everything from `**Resolve per-role credentials first.**` through `… do not fall back to an empty password.` with Block ROLE-DISPATCH, followed by:
`If the dispatch block says the task is BLOCKED (no agent for its role), tell the user why and stop.`

Replace `Spawn the project-level agent **\`qa-test-runner\`** with this payload:` with `Spawn the chosen project-level runner (\`qa-test-runner\` or \`qa-test-runner-<slug>\`) with this payload:` and replace the payload's `"settings": { … }` with:
```json
  "settings": {
    "browserChannel": "${user_config.browser_channel}",
    "headless":       ${user_config.browser_headless},
    "settleMs":       ${user_config.settle_ms},
    "authMode":       "${user_config.auth_mode}",
    "defaultRole":    "${user_config.default_role}",
    "role":           "<the task's Required role>",
    "loginState":     "<storage-state | none, from the dispatch block>"
  }
```
In Phase 3 "One retry", replace `re-dispatch \`qa-test-runner\` once` with `re-dispatch the same runner once`.

- [ ] **Step 9: Edit `plugin/skills/run-all/SKILL.md`**

Replace everything from `**Resolve per-role credentials once for the whole run.**` through `… it resolves to that literal string, not the password.` with Block ROLE-DISPATCH, followed by:
`Run the dispatch block once here, before Phase 1, and keep the chosen agent and \`loginState\` per task. Tell the user once about every role whose entry has \`resolved: false\` (its \`reason\`). Tasks the block marks BLOCKED go into the queue with \`status: "complete"\`, \`verdict: "BLOCKED"\`, \`verificationIssues: ["no browser agent for role <role> — re-run /qa-my-app:init"]\`.`

In Phase 2 step 3, replace `Spawn the project-level agent **\`qa-test-runner\`** for each picked task` with `Spawn each picked task's chosen runner (\`qa-test-runner\` or \`qa-test-runner-<slug>\`)` and replace the payload's `"settings": { … }` with the same object as Step 8.

In the paragraph under `## Instructions` replace `hands work off to \`qa-test-runner\` (project-level, installed by \`/qa-my-app:init\` Phase 0) subagents` with `hands work off to \`qa-test-runner\` / \`qa-test-runner-<slug>\` (project-level, installed by \`/qa-my-app:init\`) subagents`.

- [ ] **Step 10: Edit `plugin/skills/verify/SKILL.md`**

Browser-agent pre-check paragraph: append the sentence `When \`${user_config.auth_mode}\` is \`per-role\`, also install any missing per-role agent pairs exactly as \`/qa-my-app:init\` Phase 0.5 step 5 documents.`

Insert Block ROLE-DISPATCH directly before `### Phase 0 — Resolve scope + acceptance criteria`.

Phase 1 step 1: replace `with the standard analysis payload (same shape as \`/qa-my-app:init\` Phase 3, secrets resolved via \`node "${CLAUDE_PLUGIN_ROOT}/scripts/auth-resolve.mjs" --json\` when \`auth_mode\` is \`per-role\`).` with `— or its per-role copy, per the dispatch block — with the standard analysis payload (same shape as \`/qa-my-app:init\` Phase 3).`

Phase 2 step 3: replace `(per-role credentials resolved once up front)` with `(browser agent and \`loginState\` chosen per task by the dispatch block)`.

Replace `- Keep secrets out of output — resolve credentials via \`auth-resolve.mjs\`, never print resolved passwords.` with `- Never ask for, accept or print a password; logged-in testing uses saved logins only.`

- [ ] **Step 11: Edit `plugin/skills/scan/SKILL.md` and `plugin/skills/sync/SKILL.md`**

In both, append to the browser-agent pre-check paragraph: `When \`${user_config.auth_mode}\` is \`per-role\`, also install any missing per-role agent pairs exactly as \`/qa-my-app:init\` Phase 0.5 step 5 documents.`

In both, insert Block ROLE-DISPATCH immediately after that pre-check paragraph.

In `scan`, replace `2. Re-run every route through \`qa-page-analyzer\` (project-level) and \`test-author\`, ignoring fingerprints.` with `2. Re-run every route through the browser agent the dispatch block picks and \`test-author\`, ignoring fingerprints.`

In `sync` Phase 2, replace `spawn \`qa-page-analyzer\` then \`test-author\`` with `spawn the browser agent the dispatch block picks, then \`test-author\``.

- [ ] **Step 12: Edit `plugin/skills/status/SKILL.md`**

Replace the bullet starting `- If a per-role credential is unresolved` with:
```markdown
- If a saved login is unresolved (the snapshot shows `✗ <role>: … <reason>`) → tell the user to log in as that role and save the browser's storage state to the listed path (Playwright's guide: https://playwright.dev/docs/auth), then re-run `/qa-my-app:init` if that role's `qa-*-<slug>.md` agents are missing.
- If the snapshot shows a `⚠` line → relay it verbatim; it is a security warning.
```

- [ ] **Step 13: Sweep for leftovers**

Run: `grep -rnE 'QA_CRED|shared-credentials|credentialsByRole|auth_password|auth_username|auth_credentials_file|"password"|loginUrl' plugin --include='*.md' --include='*.json'`
Expected: no output. Fix any hit by deleting the password-based wording in favour of the saved-login wording above.

- [ ] **Step 14: Run the tests and validator**

Run: `node --test tests/*.test.mjs` → all PASS.
Run: `claude plugin validate ./plugin/.claude-plugin/plugin.json --strict` → `✔ Validation passed`.

- [ ] **Step 15: Commit**

```bash
git add plugin tests/directory-policy.test.mjs
git commit -m "feat!: logged-in testing via per-role browser agents with saved Playwright logins — no passwords"
```

---

### Task 7: Text hygiene, metadata-free images, plugin README

**Files:**
- Create: `tools/strip-png-metadata.mjs` (repo root — dev tool, not shipped)
- Create: `tests/strip-png.test.mjs`
- Modify: `plugin/.claude-plugin/icon.png`, `assets/banner.png`, `site/src/assets/banner.png` (stripped in place)
- Modify: `plugin/skills/init/SKILL.md` (Azure DevOps command)
- Modify: `plugin/scripts/detect-framework.mjs:277` (`runDev` hint)
- Modify: `plugin/agents/qa-page-analyzer.md`, `plugin/agents/qa-test-runner.md`, `plugin/skills/run/SKILL.md` (backticked `.png` paths)
- Create: `plugin/README.md`
- Test: append to `tests/directory-policy.test.mjs`

**Interfaces:**
- Produces: `node tools/strip-png-metadata.mjs <file.png>...` rewrites each PNG keeping only chunks in `KEEP = IHDR, PLTE, IDAT, IEND, tRNS, gAMA, cHRM, sRGB, iCCP, pHYs`; prints `stripped <file>: removed <n> chunk(s)`; exits 1 on a non-PNG.

Rules: no image path in backticks or code blocks inside `plugin/`; no `npx` text except `command: npx` lines; README ≥ 40 words, no images, describes everything the plugin runs.

- [ ] **Step 1: Write the failing tests**

Create `tests/strip-png.test.mjs`:
```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { project } from "./helpers.mjs";

const TOOL = resolve(dirname(fileURLToPath(import.meta.url)), "..", "tools", "strip-png-metadata.mjs");
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const chunk = (type, data = Buffer.alloc(0)) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
};
const types = (buf) => {
  const out = [];
  for (let i = 8; i < buf.length; ) {
    const n = buf.readUInt32BE(i);
    out.push(buf.toString("ascii", i + 4, i + 8));
    i += 12 + n;
  }
  return out;
};

test("strips caBX/tEXt/iTXt and keeps image chunks", () => {
  const p = project();
  const file = p.file(
    "x.png",
    Buffer.concat([
      SIG,
      chunk("IHDR", Buffer.alloc(13)),
      chunk("tEXt", Buffer.from("Software\0curl")),
      chunk("caBX", Buffer.from("c2pa curl url")),
      chunk("iTXt", Buffer.from("x")),
      chunk("pHYs", Buffer.alloc(9)),
      chunk("IDAT", Buffer.from([1, 2, 3])),
      chunk("IEND"),
    ]),
  );
  const out = execFileSync("node", [TOOL, file], { encoding: "utf8" });
  assert.match(out, /removed 3 chunk\(s\)/);
  const buf = readFileSync(file);
  assert.ok(buf.subarray(0, 8).equals(SIG));
  assert.deepEqual(types(buf), ["IHDR", "pHYs", "IDAT", "IEND"]);
  p.cleanup();
});

test("rejects a non-PNG", () => {
  const p = project();
  const file = p.file("y.png", "not a png");
  assert.throws(() => execFileSync("node", [TOOL, file], { stdio: "pipe" }));
  p.cleanup();
});
```

Append to `tests/directory-policy.test.mjs`:
```js
describe("directory policy: assets and downloads", () => {
  const KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "pHYs"]);

  test("every PNG carries only image chunks", () => {
    const bad = [];
    for (const f of FILES.filter((x) => x.endsWith(".png"))) {
      const buf = readFileSync(f);
      for (let i = 8; i < buf.length; ) {
        const n = buf.readUInt32BE(i);
        const t = buf.toString("ascii", i + 4, i + 8);
        if (!KEEP.has(t)) bad.push(`${rel(f)}:${t}`);
        i += 12 + n;
      }
    }
    assert.deepEqual(bad, []);
  });

  test("no image or font path in backticks", () => {
    const rx = /`[^`\n]*\.(png|jpe?g|gif|webp|svg|ico|woff2?|ttf|otf)\b[^`\n]*`/i;
    assert.deepEqual(TEXT_FILES.filter((f) => f.endsWith(".md") && rx.test(text(f))).map(rel), []);
  });

  test("npx appears only as a pinned browser MCP command", () => {
    const hits = [];
    for (const f of TEXT_FILES) {
      text(f).split("\n").forEach((line, i) => {
        if (/\bnpx\b/.test(line) && !/^\s*command: npx\s*$/.test(line)) hits.push(`${rel(f)}:${i + 1}`);
        if (/@latest|\bcurl\b|\|\s*(ba|z)?sh\b/.test(line)) hits.push(`${rel(f)}:${i + 1}`);
      });
    }
    assert.deepEqual(hits, []);
  });

  test("README exists with at least 40 words outside code blocks", () => {
    const readme = text(join(PLUGIN, "README.md")).replace(/```[\s\S]*?```/g, "");
    assert.ok(readme.split(/\s+/).filter(Boolean).length >= 40);
    assert.equal(/!\[/.test(readme), false, "no images in the plugin README");
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/strip-png.test.mjs tests/directory-policy.test.mjs`
Expected: FAIL (tool missing; `.claude-plugin/icon.png:caBX`; backticked `.png` hits; `skills/init/SKILL.md` npx hit; README missing).

- [ ] **Step 3: Create `tools/strip-png-metadata.mjs`**

```js
// Dev tool (not shipped): rewrite PNGs keeping only image chunks. Removes text,
// EXIF and C2PA (caBX) metadata, whose bytes can read as shell words to a scanner.
// Usage: node tools/strip-png-metadata.mjs <file.png>...
import { readFileSync, writeFileSync } from "node:fs";

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "pHYs"]);

for (const file of process.argv.slice(2)) {
  const buf = readFileSync(file);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) {
    console.error(`not a PNG: ${file}`);
    process.exit(1);
  }
  const parts = [SIG];
  let removed = 0;
  for (let i = 8; i < buf.length; ) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString("ascii", i + 4, i + 8);
    const end = i + 12 + len;
    if (KEEP.has(type)) parts.push(buf.subarray(i, end));
    else removed++;
    i = end;
  }
  writeFileSync(file, Buffer.concat(parts));
  console.log(`stripped ${file}: removed ${removed} chunk(s)`);
}
```

- [ ] **Step 4: Strip the three PNGs and confirm they still render**

Run: `node tools/strip-png-metadata.mjs plugin/.claude-plugin/icon.png assets/banner.png site/src/assets/banner.png`
Expected: three `stripped … removed N chunk(s)` lines with N ≥ 1.
Run: `sips -g pixelWidth -g pixelHeight plugin/.claude-plugin/icon.png`
Expected: `pixelWidth: 1024` and `pixelHeight: 1024` (the image still decodes).

- [ ] **Step 5: Fix text hits**

`plugin/skills/init/SKILL.md` — replace the Azure DevOps bullet and its code block with:
```markdown
- **Azure DevOps** (Microsoft's MCP server, PAT-based): follow the install instructions at https://github.com/microsoft/azure-devops-mcp, then register the server with `claude mcp add --scope user ado …` as that page describes.
```

`plugin/scripts/detect-framework.mjs` — change `runDev: "npx http-server -p 8080",` to `runDev: "any static file server on port 8080",`.

`plugin/agents/qa-page-analyzer.md` screenshot bullet — replace `saved to \`QA-tests/.qa-catalog/analyses/<route-slug>.png\` (e.g. \`customers.png\` for \`/customers\`)` with `saved as a PNG named after the route slug in the \`QA-tests/.qa-catalog/analyses/\` folder (for example "customers" for \`/customers\`)`.

`plugin/agents/qa-test-runner.md` — replace `Take a screenshot to \`<runDir>/TC<NN>-<step-slug>.png\`.` with `Take a screenshot into \`<runDir>/\`, as a PNG named \`TC<NN>-<step-slug>\`.`

`plugin/skills/run/SKILL.md` — replace `- Screenshots embedded as \`![alt](TCNN-step.png)\` — never a table.` with `- Screenshots embedded inline with Markdown image syntax, one per step, named \`TCNN-step\` — never a table.`

Then run: `grep -rnE '\`[^\`]*\.(png|jpe?g|gif|webp|svg|ico)[^\`]*\`|\bnpx\b|@latest|\bcurl\b' plugin --include='*.md' --include='*.mjs' --include='*.json' | grep -v 'command: npx'`
Expected: no output; fix any remaining hit the same way (rephrase, or replace a command with a link to the tool's own install page).

- [ ] **Step 6: Create `plugin/README.md`**

```markdown
# QA My App

QA My App turns Claude Code into a QA engineer for your web app. It reads your source to find every route, opens each page in a real browser, inventories every form, button, modal and role guard, writes deep test tasks, runs them in parallel browser agents, and checks every verdict against its own screenshots.

## Commands

- `/qa-my-app:init` — detect the framework, discover routes, analyze pages and write the task catalog.
- `/qa-my-app:run-all` and `/qa-my-app:run <task>` — run tasks in a real browser and write a report.
- `/qa-my-app:verify` — test only what you just changed, or a ticket's acceptance criteria.
- `/qa-my-app:sync` and `/qa-my-app:scan` — keep the catalog in step with your code.
- `/qa-my-app:status` — catalog health, drift and the last run's results.

## What it runs and writes

- Bundled Node.js scripts (pure standard library) that Claude runs when a command needs them: framework detection, fingerprints, drift checks, result verification and the HTML report.
- Two browser agents that `/qa-my-app:init` copies into your project's `.claude/agents/` folder. Each one starts its own local browser through a pinned Model Context Protocol server: Playwright MCP version 0.0.78 (default) or Chrome DevTools MCP version 1.6.0, fetched by your Node.js package runner.
- Files under `QA-tests/` in your project: the catalog, tasks, results and screenshots.

It ships no hooks and no remote servers, and sends nothing anywhere except to the dev server URL you test.

## Logged-in pages

QA My App never asks for or handles passwords. You log in to your app yourself once per role and save the browser's storage state (see https://playwright.dev/docs/auth); each role's browser agent loads that file when its browser starts.

## License

MIT
```

- [ ] **Step 7: Run all tests and the directory profile**

Run: `node --test tests/*.test.mjs` → all PASS.
Run: `claude plugin validate ./plugin --profile directory`
Expected: ends with `✔ Validation passed` and no `✘ Found … problems the plugin directory refuses` block.

- [ ] **Step 8: Commit**

```bash
git add tools tests/strip-png.test.mjs tests/directory-policy.test.mjs plugin assets/banner.png site/src/assets/banner.png
git commit -m "fix: strip image metadata, drop unpinned npx text, add plugin README (directory policy)"
```

---

### Task 8: Root docs, versions, CI gate, audit pass

**Files:**
- Modify: `plugin/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `package.json` (version `2.0.0`)
- Modify: `.github/workflows/validate.yml` (directory-profile step)
- Modify: `CHANGELOG.md`, `AGENTS.md`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/browsers/README.md`, `docs/browsers/playwright.md`, `docs/AUDIT.md`
- Delete: `docs/browsers/stagehand.md`, `site/src/content/docs/browsers/stagehand.mdx`
- Modify: `site/astro.config.mjs` (sidebar), and every site page the sweep in Step 6 finds
- Test: append to `tests/layout.test.mjs`

**Interfaces:** none consumed by code.

Rules: AGENTS.md is the canonical conventions file — update it, don't contradict it; AUDIT.md: append Pass 10 above Pass 9 and add index rows; never edit earlier passes; Actions stay pinned by SHA.

- [ ] **Step 1: Write the failing test** — append to `tests/layout.test.mjs`:

```js
test("versions agree at 2.0.0 and CI runs the directory profile", () => {
  const plugin = JSON.parse(readFileSync(join(ROOT, "plugin", ".claude-plugin", "plugin.json"), "utf8"));
  const mp = JSON.parse(readFileSync(join(ROOT, ".claude-plugin", "marketplace.json"), "utf8"));
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.equal(plugin.version, "2.0.0");
  assert.equal(mp.version, "2.0.0");
  assert.equal(pkg.version, "2.0.0");
  const ci = readFileSync(join(ROOT, ".github", "workflows", "validate.yml"), "utf8");
  assert.match(ci, /plugin validate \.\/plugin --profile directory/);
  const changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
  assert.match(changelog, /## \[2\.0\.0\]/);
  assert.match(changelog, /### Migration/);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/layout.test.mjs`
Expected: FAIL `'1.1.3' !== '2.0.0'`.

- [ ] **Step 3: Bump versions and add the CI gate**

Set `"version": "2.0.0"` in `plugin/.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` and `package.json`.

In `.github/workflows/validate.yml`, after the `Validate plugin manifest (strict)` step, add:
```yaml
      - name: Plugin directory checks (local subset of the directory's rules)
        run: npx -y @anthropic-ai/claude-code plugin validate ./plugin --profile directory
```

- [ ] **Step 4: Add the CHANGELOG entry** — insert directly under `## [Unreleased]`:

```markdown
## [2.0.0] — 2026-12-16

Reworked to pass the Claude plugin directory policy for non-Verified organizations (v1.1.3 was refused on 2026-12-09). See docs/AUDIT.md Pass 10.

### Removed
- **All hooks.** The SessionStart and PostToolUse drift checks and the Browserbase key hook are gone. Drift is reported on demand by `/qa-my-app:status` and `/qa-my-app:sync`.
- **The pre-commit installer** (`scripts/install-precommit.sh`). A copy-paste snippet is in the README.
- **The stagehand / Browserbase engine** and the `browserbase_api_key` setting. Engines are `playwright` (default) and `chrome-devtools`.
- **Password logins.** `shared-credentials` mode, `auth_username`, `auth_password`, `auth_credentials_file` and every `QA_CRED_<ROLE>_PASSWORD` variable.

### Changed
- **The plugin now lives in `plugin/`.** The marketplace entry points there; docs, site and tests stay at the repo root.
- **Logged-in testing uses saved logins only.** Each protected role maps to a Playwright storage-state file you save after logging in yourself. `/qa-my-app:init` writes a `qa-page-analyzer-<role>` / `qa-test-runner-<role>` pair per role whose Playwright process loads that file with `--storage-state`. Claude never reads it, and httpOnly session cookies now work.
- **Skills gather context through normal tool calls** instead of inline shell lines.
- Bundled scripts no longer start with a `#!` line; they are always run with `node`.

### Migration
1. Update the plugin, then delete `.claude/agents/qa-page-analyzer.md` and `qa-test-runner.md` and re-run `/qa-my-app:init`'s agent step (or `/qa-my-app:scan`).
2. If you used stagehand: delete any agent file containing a `browserbase` block and **rotate your Browserbase API key** — v1.1.3 may have written it into a committed file.
3. For each protected role, log in to your app yourself and save the browser's storage state (https://playwright.dev/docs/auth) to `QA-tests/.qa-catalog/state/<role>.json`. In `auth.local.json`, replace each role's `username`/`password` with `{ "authMode": "storage-state", "storageStatePath": "QA-tests/.qa-catalog/state/<role>.json" }`. Paths now resolve from the project root, not from `QA-tests/`.
4. Remove `QA_CRED_*` variables from your shell and CI; they are no longer read.
5. Login-page "valid credentials" cases now report BLOCKED, as do protected pages on the chrome-devtools engine.
```

- [ ] **Step 5: Update AGENTS.md**

- Component table: prefix every plugin path with `plugin/` (`plugin/.claude-plugin/plugin.json`, `plugin/agents/…`, `plugin/skills/…`, `plugin/scripts/*.mjs`); delete the `hooks/hooks.json` row; change the scripts row to `plugin/scripts/*.mjs`, `plugin/scripts/lib/*.mjs` — "Pure-stdlib Node helpers run with `node \"${CLAUDE_PLUGIN_ROOT}/scripts/…\"`. No `#!` lines, no shell scripts."; add a row `tests/directory-policy.test.mjs` — "Enforces the directory-policy invariants over `plugin/`." — scope `repo`.
- Add a section `## Directory policy (non-Verified organization)` stating: the plugin ships no hooks, no inline shell (`` !` `` / ` ```! `), no `#!` files, no `.sh`, no remote MCP, no credential handling (no passwords, API keys or env-var secrets; logins are saved Playwright storage-state files loaded by the browser process), no image paths in backticks, and `npx` only as the pinned `command: npx` browser MCP lines. Before resubmitting, run `claude plugin validate ./plugin --profile directory` and the portal's Validate with plugin path `plugin`.
- Hard rule 1: keep the first sentence; add "Per-role copies (`qa-page-analyzer-<slug>`, `qa-test-runner-<slug>`) are generated by `/qa-my-app:init` into the user's `.claude/agents/`."
- Hard rules 5 and 6 (hook exec form, timeouts): replace both with one rule: "5. **No hooks.** Hooks of any type are refused for non-Verified organizations. Do not add `hooks/` or a `hooks` key." Renumber the following rules.
- Hard rule 7: replace with "**No credentials.** No `sensitive` userConfig, no passwords, no API keys, no env-var secrets. Logged-in testing uses saved storage-state files only."
- Hard rule 9: replace the commands with `claude plugin validate . --strict`, `claude plugin validate ./plugin/.claude-plugin/plugin.json --strict`, `claude plugin validate ./plugin --profile directory`, `node --test tests/*.test.mjs`.
- "Where to look first": change `scripts/detect-framework.mjs` to `plugin/scripts/detect-framework.mjs` and `agents/route-discoverer.md` to `plugin/agents/route-discoverer.md`; delete the "Adding a new hook" bullet; in "Adding a new userConfig field" delete the `sensitive` sentence; in "Adding a new skill" change the path to `plugin/skills/<name>/SKILL.md` and add "never use inline shell — tell Claude which command to run".
- Color table: add a note under it: "Per-role copies keep their base agent's color."
- "Test before shipping" block: same three validate commands as hard rule 9.

- [ ] **Step 6: Sweep the root docs and site**

Run: `grep -rlniE 'stagehand|browserbase|QA_CRED|shared-credentials|auth_password|auth_username|install-precommit|hooks\.json|SessionStart|PostToolUse|resolve-browser-secrets' README.md CONTRIBUTING.md SECURITY.md docs/ARCHITECTURE.md docs/browsers site/src site/astro.config.mjs`
For each file listed, apply:
- **stagehand / browserbase** — delete the engine's rows, sections and links; engines are `playwright` and `chrome-devtools`. Delete `docs/browsers/stagehand.md` and `site/src/content/docs/browsers/stagehand.mdx` (`git rm`), and remove the line `{ label: 'Stagehand / Browserbase', slug: 'browsers/stagehand' },` from `site/astro.config.mjs`.
- **QA_CRED / shared-credentials / auth_password / auth_username** — replace the auth documentation (README's authentication section and `site/src/content/docs/guides/authentication.md`) with the v2 model: `none`, `storage-state`, `per-role`; the `auth.local.json` v2 example from Task 6 Step 7c; capturing a storage state per Playwright's auth guide (https://playwright.dev/docs/auth); per-role agent pairs; Playwright-only; expired sessions report BLOCKED; never commit `QA-tests/.qa-catalog/state/`.
- **hooks / SessionStart / PostToolUse / install-precommit / resolve-browser-secrets** — state that v2 ships no hooks and drift is reported on demand. In README replace the pre-commit section with:
````markdown
### Optional: block commits when the catalog drifts

QA My App no longer installs a git hook for you. To add one yourself, save this as `.git/hooks/pre-commit`, make it executable, and set `QA_MY_APP` to the folder of your installed plugin (the one that contains `scripts/catalog-diff.mjs`):

```bash
#!/usr/bin/env bash
QA_MY_APP="<path to the installed qa-my-app plugin>"
[ -f QA-tests/catalog.json ] || exit 0
node "$QA_MY_APP/scripts/catalog-diff.mjs" --precommit
```
````
- Paths: in README/CONTRIBUTING/ARCHITECTURE, change `agents/`, `skills/`, `scripts/`, `templates/`, `.claude-plugin/plugin.json` references that mean the plugin's files to their `plugin/…` paths.

Re-run the grep; expected: only CHANGELOG-history-style mentions that explicitly say "removed in v2" remain (CHANGELOG.md and docs/AUDIT.md are not in the grep list).

- [ ] **Step 7: Append the audit pass**

In `docs/AUDIT.md`, add these rows to the master index directly after the `F-093` row:
```markdown
| [F-094](#pass-10) | 🔴 Critical | `hooks/hooks.json` | Directory refuses hooks of every type from non-Verified orgs (`LOCAL_CODE_HOOK_COMMAND`) | ✅ Fixed (Pass 10) — hooks removed | Pass 10 |
| [F-095](#pass-10) | 🔴 Critical | `skills/*/SKILL.md` | 19 inline shell lines (`LOCAL_CODE_INLINE_SHELL`) | ✅ Fixed (Pass 10) — rewritten as instructions | Pass 10 |
| [F-096](#pass-10) | 🔴 Critical | stagehand engine | Browserbase key written into `?browserbaseApiKey=` by a hook (`UPDATE_ADDS_CREDENTIAL_FORWARD`) | ✅ Fixed (Pass 10) — engine removed | Pass 10 |
| [F-097](#pass-10) | 🔴 Critical | `scripts/auth-resolve.mjs` | `QA_CRED_*` env-var passwords sent to the app under test (`MCP_FORWARDS_CREDENTIAL_ENV`) | ✅ Fixed (Pass 10) — saved storage-state logins only | Pass 10 |
| [F-098](#pass-10) | 🟡 Medium | images + docs | Referenced images, C2PA metadata read as `curl`, `npx -y` text (`UNREAD_ASSET_REFERENCED`, `RUNTIME_FETCH_EXEC`) | ✅ Fixed (Pass 10) — plugin moved to `plugin/`, metadata stripped | Pass 10 |
| [F-099](#pass-10) | 🟡 Medium | `scripts/*.mjs`, `install-precommit.sh` | `#!` files and a `.sh` file reported refused for non-Verified orgs elsewhere (`LOCAL_CODE_FILE_TYPE`) | ✅ Fixed (Pass 10) | Pass 10 |
| [F-100](#pass-10) | 🟢 Low | `allowed-tools` | `Bash(...)` grants reported refused elsewhere (`LOCAL_CODE_TOOL_GRANT`); kept pending the portal's Validate | ⏳ Pending portal check | Pass 10 |
```
Update the `**Counts:**` line: findings tracked +7 (100), fixed +6, pending empirical check +1 (now 2: F-093, F-100).

Insert this section immediately before the line `## Pass 9 — 2026-10-30 — vision verification: make the evidence prove the verdict`:
```markdown
## Pass 10 — 2026-12-16 — directory policy for a non-Verified organization {#pass-10}

**Trigger.** v1.1.3 was refused by the directory policy on 2026-12-09: command hooks and inline shell are accepted only from Verified organizations, and two credential findings blocked it.

**Research basis.** code.claude.com plugins reference, MCP, sub-agents, skills and permissions pages; claude.com pre-submission checklist and submit pages; Playwright MCP and Browserbase docs; other plugins' public directory-remediation PRs. A local test showed a plugin MCP server whose URL comes from an empty `userConfig` value reports "Failed to connect — URL is unset or invalid" to every user, which ruled out keeping Browserbase through a plugin `.mcp.json`. `claude plugin validate --profile directory` runs a subset of the directory checks locally; it does not cover the hook, inline-shell or credential rules.

**Changes.** F-094 to F-100 above. The plugin moved to `plugin/` (the directory scans only the submitted folder); hooks, the pre-commit installer, stagehand and password logins were removed; logged-in testing now uses per-role browser agents whose Playwright process loads a saved `--storage-state` file; `tests/directory-policy.test.mjs` enforces the invariants. Released as 2.0.0.
```

- [ ] **Step 8: Run everything**

Run: `node --test tests/*.test.mjs` → all PASS.
Run: `claude plugin validate . --strict && claude plugin validate ./plugin/.claude-plugin/plugin.json --strict && claude plugin validate ./plugin --profile directory`
Expected: three `✔ Validation passed`.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "docs: v2.0.0 — directory-policy remediation, migration guide, audit Pass 10"
```

---

### Task 9: Final verification and handoff

**Files:** none changed unless a check fails.

- [ ] **Step 1: Full local gate**

```bash
node --test tests/*.test.mjs
npm run check
claude plugin validate . --strict
claude plugin validate ./plugin/.claude-plugin/plugin.json --strict
claude plugin validate ./plugin --profile directory
git status --short
```
Expected: all tests PASS; `npm run check` exits 0; three `✔ Validation passed`; `git status --short` prints nothing.

- [ ] **Step 2: Load-test the plugin from its new folder**

Run: `claude --plugin-dir ./plugin mcp list`
Expected: no `plugin:qa-my-app:*` server is listed (the plugin ships none) and no error mentions qa-my-app.

- [ ] **Step 3: Report to the user**

Tell the user: the version is 2.0.0 and committed on `main` (not pushed); to push when ready; then in the developer portal start a submission from the same repo/branch with **plugin path `plugin`**, press **Validate** (submits nothing), and share the findings. If Validate reports `LOCAL_CODE_TOOL_GRANT`, the follow-up is to delete every `Bash(…)` entry from the seven skills' `allowed-tools` and update F-100.
