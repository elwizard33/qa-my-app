# Scripts-free plugin (v3.0.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** Make `plugin/` pass the Claude plugin directory's rules for non-Verified organizations: only Markdown/JSON/PNG files, `allowed-tools: Read, Grep, Glob`, plain documented frontmatter — with every v2.0.0 behaviour kept except the HTML dashboard.

**Architecture:** Each Node script becomes a written procedure (a Markdown file under `plugin/skills/<owner>/`) that skills read with the Read tool at `${CLAUDE_PLUGIN_ROOT}/skills/<owner>/<file>.md` and follow. The scripts stay in place until Task 6 so every earlier task can read the script it is translating. Drift detection moves from SHA-256 fingerprints to a git baseline.

**Tech Stack:** Markdown skills and agents; `node:test` guard tests in `tests/` (repo only, never shipped).

**Spec:** `docs/superpowers/specs/2026-12-16-scripts-free-plugin-design.md` — read it first; it is the authority.

## Global Constraints

- Work on `main`. Never create a branch, never push. One commit per task with the message given.
- Do not add attribution lines to commit messages.
- A procedure file is a **faithful translation** of the script(s) it replaces: read the whole script, carry over every rule, every output field name and every message string, unless the spec lists it as dropped. No new behaviour.
- A procedure file has these sections, in this order: `# <Title>`, `## Inputs`, `## Steps` (numbered, imperative), `## Output` (the exact JSON or text shape in a code block). No frontmatter. Written in plain imperative English addressed to Claude.
- Procedures use only these tools: Read, Glob, Grep, Write, Edit, and — only where this plan says so — Bash with the exact read-only git command named. They never tell Claude to read a saved login (storage-state) file; existence is checked with Glob.
- Skills reference a procedure as: Read `${CLAUDE_PLUGIN_ROOT}/skills/<owner>/<file>.md` and follow it.
- The "Pick the browser agent for each spawn" block must stay byte-identical in `plugin/skills/{init,run,run-all,verify,scan,sync}/SKILL.md` (a test enforces it). Edit it once and copy it to all six.
- AGENTS.md rules that still apply: no hooks; no inline shell (`` !` `` or fenced `!`); no `#!`; no credentials; no absolute paths; never write to `QA-tests/tasks/*.md` or `QA-tests/journeys/*.md` during a run.
- No image paths inside backticks in shipped Markdown (existing guard test).
- After every task: `node --test tests/*.test.mjs` passes, and `npx -y @anthropic-ai/claude-code plugin validate ./plugin --profile directory` passes.
- Guard tests go in `tests/directory-policy.test.mjs`, appended as a new `describe` block per task, using the helpers already defined at the top of that file (`PLUGIN`, `FILES`, `rel`, `text`, `TEXT_FILES`). If an existing test in any `tests/*.test.mjs` asserts something this plan removes, update or delete that test in the same task and say so in the report.

## Review Focus

- A rule present in a script but missing from its procedure (silent behaviour loss).
- A skill still telling Claude to run `node "${CLAUDE_PLUGIN_ROOT}/scripts/…"`.
- The dispatch block drifting between the six skills.
- A procedure that reads a storage-state file's content.
- A v2 catalog (has `fingerprints.json`, no `baseline.json`) or a project without git reaching a step that assumes a baseline.

---

### Task 1: Browser-agent templates become a reference file

**Files:**
- Create: `plugin/skills/init/browser-agents.md`
- Delete: `plugin/agents/qa-page-analyzer.md`, `plugin/agents/qa-test-runner.md` (use `git rm`)
- Modify: every file under `plugin/` and `tests/` that mentions `agents/qa-page-analyzer.md` or `agents/qa-test-runner.md` as a plugin path (find with `grep -rn "agents/qa-" plugin tests`); at least `plugin/skills/init/SKILL.md` (Phase 0), `plugin/skills/sync/SKILL.md` (agent pre-check), `plugin/scripts/status.mjs` only if it reads the plugin templates.
- Test: `tests/directory-policy.test.mjs`

**Interfaces:**
- Produces: `plugin/skills/init/browser-agents.md` with exactly this structure:

  ````text
  # Browser agent templates

  <one paragraph: these are the two project-level browser agents; init and sync write each block's content, unchanged except for the substitutions the skill describes, to the named file under .claude/agents/>

  ## qa-page-analyzer

  Write to: .claude/agents/qa-page-analyzer.md

  ````markdown
  <the full, unchanged content of the old plugin/agents/qa-page-analyzer.md, frontmatter included>
  ````

  ## qa-test-runner

  Write to: .claude/agents/qa-test-runner.md

  ````markdown
  <the full, unchanged content of the old plugin/agents/qa-test-runner.md, frontmatter included>
  ````
  ````

  The fences are four backticks because the agent bodies contain three-backtick fences. If an agent body contains a four-backtick fence, use five for the wrapper.

- [ ] **Step 1: Write the failing test.** Append to `tests/directory-policy.test.mjs`:

```js
describe("directory policy: browser agents ship as templates in a reference file", () => {
  const ref = join(PLUGIN, "skills", "init", "browser-agents.md");
  test("no browser-agent file sits in plugin/agents", () => {
    assert.equal(existsSync(join(PLUGIN, "agents", "qa-page-analyzer.md")), false);
    assert.equal(existsSync(join(PLUGIN, "agents", "qa-test-runner.md")), false);
  });
  test("the reference file holds exactly the two templates", () => {
    const body = text(ref);
    const blocks = [...body.matchAll(/^`{4,}markdown\n---\nname: ([a-z-]+)\n/gm)].map((m) => m[1]);
    assert.deepEqual(blocks, ["qa-page-analyzer", "qa-test-runner"]);
    assert.match(body, /Write to: \.claude\/agents\/qa-page-analyzer\.md/);
    assert.match(body, /Write to: \.claude\/agents\/qa-test-runner\.md/);
    assert.match(body, /@playwright\/mcp@\d+\.\d+\.\d+/);
  });
  test("no shipped file points at the old template paths", () => {
    const hits = TEXT_FILES.filter((f) => /agents\/qa-(page-analyzer|test-runner)\.md/.test(text(f).replace(/\.claude\/agents\/qa-(page-analyzer|test-runner)[a-z<>-]*\.md/g, "")));
    assert.deepEqual(hits.map(rel), []);
  });
});
```

- [ ] **Step 2:** Run `node --test tests/directory-policy.test.mjs`. Expected: the three new tests FAIL.
- [ ] **Step 3:** Create `browser-agents.md` by wrapping the two existing files byte-for-byte, then `git rm` the two agent files.
- [ ] **Step 4:** In init Phase 0 and the sync pre-check (and anywhere else found by the grep), replace "copy `${CLAUDE_PLUGIN_ROOT}/agents/qa-…md`" with: Read `${CLAUDE_PLUGIN_ROOT}/skills/init/browser-agents.md`; for each of its two sections take the content inside the code block (without the fence lines) as the template and write it to the section's "Write to" path, applying the same substitutions the skill already describes. Keep every other instruction of those phases unchanged.
- [ ] **Step 5:** Update existing tests in `tests/` that read `plugin/agents/qa-*.md` so they read the template out of the matching code block of `browser-agents.md` (add a helper `template(name)` in the test file that returns the block content). Do not weaken what they assert.
- [ ] **Step 6:** Run `node --test tests/*.test.mjs` and the `--profile directory` validation. Expected: all pass.
- [ ] **Step 7: Commit** — `refactor: ship browser-agent templates as a reference file, not agent files`

---

### Task 2: Stack detection and drift become procedures (git baseline)

**Files:**
- Create: `plugin/skills/init/detect-stack.md` (translates `plugin/scripts/detect-framework.mjs`)
- Create: `plugin/skills/sync/drift.md` (translates `plugin/scripts/catalog-diff.mjs` and replaces `plugin/scripts/fingerprint.mjs`)
- Modify: `plugin/skills/init/SKILL.md`, `plugin/skills/scan/SKILL.md`, `plugin/skills/sync/SKILL.md`, `plugin/skills/run-all/SKILL.md` (the `changed` filter), `plugin/skills/status/SKILL.md` (drift line only), `plugin/agents/catalog-reconciler.md` and `plugin/agents/route-discoverer.md` if they mention fingerprints or the scripts.
- Test: `tests/directory-policy.test.mjs`

**Interfaces:**
- Produces `detect-stack.md`: output is the same JSON descriptor `detect-framework.mjs` prints (same field names), built by reading manifests with Read/Glob/Grep. Its Steps list every detection rule of the script (each framework, each stack facet, the dev-URL guess), in the script's precedence order.
- Produces `drift.md` with two procedures in one file:
  - `## Record the baseline` — inputs: the list of analyzed source files. Runs `git rev-parse HEAD` and `git status --porcelain` with Bash (each as its own command, nothing else on the line). Writes `QA-tests/.qa-catalog/baseline.json`:
    `{ "version": 3, "commit": "<sha>", "dirtyAtBaseline": ["<files from the list that git status reports>"], "files": ["<every analyzed source file, sorted>"] }`. If either git command fails (no git): `"commit": null`, `"dirtyAtBaseline": []`.
  - `## Drift report` — reads `baseline.json` and `QA-tests/catalog.json`. Output JSON keeps the field names `catalog-diff.mjs` prints (read the script; keep `stale`, `removed`, `added` and any counts/notes it emits), plus `"baseline": "ok" | "missing" | "no-git"`.
    - no `QA-tests/catalog.json` → `{"error":"no-catalog"}`;
    - no `baseline.json` → `"baseline":"missing"`, empty lists;
    - `commit` is null → `"baseline":"no-git"`, empty lists;
    - otherwise run `git diff --name-only <commit>` and `git status --porcelain`; `stale` = baseline `files` present in either output or in `dirtyAtBaseline`; `removed` = baseline `files` Glob no longer finds; `added` = decided exactly as the script decides it.
    - also the one-line notice text the script prints for `--notify` (same wording), and for `missing`/`no-git`: `Drift unknown — no baseline recorded. Run /qa-my-app:sync.`
- Catalog shape: `routes[].fingerprint` is removed from the `catalog.json` example in init Phase 5; `QA-tests/.qa-catalog/fingerprints.json` is no longer written; init Phase 5 and scan end with "Record the baseline"; the init summary line becomes `✓ baseline recorded at <short sha>` (or `✓ baseline recorded (no git — drift detection off)`).
- sync: Gather-context step uses the Drift report. When `baseline` is `missing` or `no-git`, sync asks one `AskUserQuestion` — "I can't tell what changed since the catalog was built. Record the current code as the baseline (treat the catalog as current), or stop so you can run /qa-my-app:scan?" — and on "record" runs "Record the baseline" with `catalog.routes[].sourceFile` (plus layout files the catalog lists) and continues with an empty drift report. Phase 3 replaces "update fingerprints" with "Record the baseline" over all current source files.

- [ ] **Step 1: Write the failing test.** Append:

```js
describe("directory policy: stack detection and drift are procedures", () => {
  const md = () => TEXT_FILES.filter((f) => f.endsWith(".md"));
  test("procedure files exist with the required sections", () => {
    for (const p of ["skills/init/detect-stack.md", "skills/sync/drift.md"]) {
      const body = text(join(PLUGIN, p));
      for (const h of ["## Inputs", "## Steps", "## Output"]) assert.ok(body.includes(h), `${p} lacks ${h}`);
    }
    const drift = text(join(PLUGIN, "skills/sync/drift.md"));
    assert.match(drift, /## Record the baseline/);
    assert.match(drift, /## Drift report/);
    assert.match(drift, /"version": 3/);
    assert.match(drift, /dirtyAtBaseline/);
  });
  test("no skill or agent runs the retired scripts or mentions fingerprints", () => {
    const hits = md().filter((f) => /detect-framework\.mjs|catalog-diff\.mjs|fingerprint\.mjs|fingerprints\.json|"fingerprint"|sha256/i.test(text(f)));
    assert.deepEqual(hits.map(rel), []);
  });
});
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Read `detect-framework.mjs`, `catalog-diff.mjs`, `fingerprint.mjs` in full. Write the two procedure files.
- [ ] **Step 4:** Rewire the skills listed above per Interfaces. Leave `allowed-tools` lines alone (Task 6 cuts them).
- [ ] **Step 5:** Run all tests + directory validation. Expected: pass (the script tests still pass; the scripts are untouched).
- [ ] **Step 6: Commit** — `refactor: stack detection and drift run as written procedures on a git baseline`

---

### Task 3: Login map and result check become procedures; dispatch block updated

**Files:**
- Create: `plugin/skills/init/login-map.md` (translates `plugin/scripts/auth-resolve.mjs` + `plugin/scripts/lib/auth-map.mjs`)
- Create: `plugin/skills/run/result-check.md` (translates `plugin/scripts/verify-result.mjs`)
- Modify: all six skills holding the dispatch block; `plugin/skills/init/SKILL.md` Phase 0.5; `plugin/skills/run/SKILL.md` Phase 3; `plugin/skills/run-all/SKILL.md` Phase 2 verify step; `plugin/skills/verify/SKILL.md` Phase 2 step 5; `plugin/agents/result-reviewer.md` if it names `verify-result.mjs`.
- Test: `tests/directory-policy.test.mjs`

**Interfaces:**
- `login-map.md` output: the same JSON `auth-resolve.mjs --json` prints (same field names: roles, slugs, resolved, reasons, …) and, as a second output, the same human-readable `✓`/`✗` listing. Existence of a storage-state file is checked with Glob on its path; the file is never read. All validation rules of `auth-map.mjs` (slug derivation, collisions, non-object entries, version, defaultRole fallback) are steps.
- `result-check.md` output: `{"taskId":"…","valid":true|false,"issues":[…],"warnings":[…],"parsed":{…}}` with the same `parsed` fields, the same `issues` and `warnings` conditions and strings as the script, **except** the truncated-PNG byte check, which is replaced by: every screenshot the result references must be found by Glob in the run directory (missing → the script's missing-file issue).
- Dispatch block: "Run `node …/auth-resolve.mjs --json` once for this skill run" → "Read `${CLAUDE_PLUGIN_ROOT}/skills/init/login-map.md` and follow it once for this skill run; keep its JSON"; "run `node …/verify-result.mjs "<runDir>"`" → "check it by following `${CLAUDE_PLUGIN_ROOT}/skills/run/result-check.md`". Nothing else in the block changes.

- [ ] **Step 1: Write the failing test.** Append:

```js
describe("directory policy: login map and result check are procedures", () => {
  test("procedure files exist with the required sections", () => {
    for (const p of ["skills/init/login-map.md", "skills/run/result-check.md"]) {
      const body = text(join(PLUGIN, p));
      for (const h of ["## Inputs", "## Steps", "## Output"]) assert.ok(body.includes(h), `${p} lacks ${h}`);
    }
    assert.match(text(join(PLUGIN, "skills/run/result-check.md")), /"issues"/);
    assert.match(text(join(PLUGIN, "skills/run/result-check.md")), /"warnings"/);
    assert.match(text(join(PLUGIN, "skills/init/login-map.md")), /never (read|open)/i);
  });
  test("no skill or agent runs auth-resolve or verify-result", () => {
    const hits = TEXT_FILES.filter((f) => f.endsWith(".md") && /auth-resolve\.mjs|verify-result\.mjs|auth-map\.mjs/.test(text(f)));
    assert.deepEqual(hits.map(rel), []);
  });
});
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Read the three scripts in full; write the two procedure files.
- [ ] **Step 4:** Edit the dispatch block in one skill, copy it byte-for-byte to the other five; rewire the other references listed above.
- [ ] **Step 5:** Run all tests + directory validation. Expected: pass, including the existing identical-dispatch-block test.
- [ ] **Step 6: Commit** — `refactor: login map and result check run as written procedures`

---

### Task 4: Run tags, results index and the Markdown report

**Files:**
- Create: `plugin/skills/run/run-tag.md` (translates `plugin/scripts/run-tag.mjs`)
- Create: `plugin/skills/run/run-records.md` (translates `plugin/scripts/results-index.mjs`; replaces `plugin/scripts/render-report.mjs` and `plugin/templates/report.html`)
- Modify: `plugin/skills/run/SKILL.md`, `plugin/skills/run-all/SKILL.md`, `plugin/skills/verify/SKILL.md`; `plugin/skills/init/browser-agents.md` only if the runner template names `run-tag.mjs`, `report.html` or `render-report` (then fix the wording inside the block).
- Test: `tests/directory-policy.test.mjs`

**Interfaces:**
- `run-tag.md`: inputs `runId` (`YYYY-MM-DDTHH-MM-SSZ`), `seq` (1–999), `attempt` (1–9, default 1). Output `{"runTag":"QA-MMDD-HHMMSS-<seq3><attempt>","runTagLower":"qa-…"}`. Includes the script's validation errors and one worked example: runId `2026-12-16T14-22-11Z`, seq 7, attempt 1 → `QA-1216-142211-0071`.
- `run-records.md`, two procedures:
  - `## Append the run to the index` — the same three files, same JSON shapes, same append-only and idempotency rules as `results-index.mjs` (read the script for every field).
  - `## Write the run report` — writes `<runRoot>/report.md` from `<runRoot>/task-queue.json` (preferred) or `run.json` + each `result.md`, i.e. the same inputs `render-report.mjs` reads. Exact layout:

    ```markdown
    # QA My App run — <runId>

    Status: <running | finished> · Updated: <UTC ISO time>

    | Total | Pass | Fail | Blocked | Pending |
    |---|---|---|---|---|
    | n | n | n | n | n |

    ## Results

    | Item | Kind | Route | Verdict | Attempts | Result |
    |---|---|---|---|---|---|
    | T01-… | task | /path | PASS | 1 | [result.md](T01-…/result.md) |

    ## Defects found
    ## Verification failures
    ## Possible leftover data
    ```

    Empty sections say `None.` Every figure the HTML dashboard showed that is derivable from those inputs appears in this file.
- Skills: every `render-report.mjs` call becomes "follow *Write the run report*"; every `results-index.mjs append` call becomes "follow *Append the run to the index*"; every `run-tag.mjs` call becomes "follow `run-tag.md`"; every `report.html` mention becomes `report.md`, and "open in a browser / auto-refresh / `start`/`open` commands" wording is removed. If run-all's Phase 3 already writes a Markdown final report to another file, keep that file and state that `report.md` is the live one.

- [ ] **Step 1: Write the failing test.** Append:

```js
describe("directory policy: run tags, index and report are procedures", () => {
  test("procedure files exist with the required sections", () => {
    for (const p of ["skills/run/run-tag.md", "skills/run/run-records.md"]) {
      const body = text(join(PLUGIN, p));
      for (const h of ["## Inputs", "## Steps", "## Output"]) assert.ok(body.includes(h), `${p} lacks ${h}`);
    }
    assert.match(text(join(PLUGIN, "skills/run/run-tag.md")), /QA-1216-142211-0071/);
    const rec = text(join(PLUGIN, "skills/run/run-records.md"));
    assert.match(rec, /## Append the run to the index/);
    assert.match(rec, /## Write the run report/);
  });
  test("no Markdown file mentions the retired run scripts or the HTML report", () => {
    const hits = TEXT_FILES.filter((f) => f.endsWith(".md") && /run-tag\.mjs|results-index\.mjs|render-report|report\.html/.test(text(f)));
    assert.deepEqual(hits.map(rel), []);
  });
});
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Read the three scripts and the template in full; write the two procedure files.
- [ ] **Step 4:** Rewire run, run-all, verify.
- [ ] **Step 5:** Run all tests + directory validation. Expected: pass.
- [ ] **Step 6: Commit** — `refactor: run tags, results index and a Markdown run report as written procedures`

---

### Task 5: Change scope procedure and the status skill

**Files:**
- Create: `plugin/skills/verify/change-scope.md` (translates `plugin/scripts/change-scope.mjs`)
- Modify: `plugin/skills/verify/SKILL.md`; rewrite `plugin/skills/status/SKILL.md` body (translates `plugin/scripts/status.mjs`)
- Test: `tests/directory-policy.test.mjs`

**Interfaces:**
- `change-scope.md`: same four sources of changed files as the script, each with its exact read-only git command run through Bash on its own (`git status --porcelain`, `git diff --name-only HEAD`, `git diff --cached --name-only`, `git merge-base <base> HEAD` then `git diff --name-only <merge-base>`, base default found as the script finds it); `--files` skips git. Same output JSON (`changedFiles`, `affectedRoutes`, `affectedJourneys`, and every other field the script prints), same mapping rules onto `catalog.routes[].sourceFile` and `layoutChain`, same error objects.
- `status/SKILL.md`: keeps its frontmatter keys (Task 6 fixes values). Body: an `## Instructions` section that produces the same human-readable block as `status.mjs` (same lines, same `✓`/`⚠` wording, every warning the script emits: v1 agent files, agents that don't load a saved login, leftover Browserbase block, invalid login map), using Read/Glob/Grep on `QA-tests/` and `.claude/agents/`, the login-map procedure from Task 3, and the Drift report from Task 2 for the drift line. Read-only: it writes nothing.

- [ ] **Step 1: Write the failing test.** Append:

```js
describe("directory policy: change scope and status are instructions", () => {
  test("change-scope procedure exists with the required sections", () => {
    const body = text(join(PLUGIN, "skills/verify/change-scope.md"));
    for (const h of ["## Inputs", "## Steps", "## Output"]) assert.ok(body.includes(h));
    assert.match(body, /affectedJourneys/);
  });
  test("no Markdown file in plugin/ names a plugin script", () => {
    const hits = TEXT_FILES.filter((f) => f.endsWith(".md") && /scripts\/[a-z-]+\.mjs|CLAUDE_PLUGIN_ROOT\}\/scripts/.test(text(f)));
    assert.deepEqual(hits.map(rel), []);
  });
});
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Read `change-scope.mjs` and `status.mjs` in full; write the procedure and the status body; rewire verify. Then grep `plugin/**/*.md` (including `plugin/README.md` and `browser-agents.md`) for any remaining `.mjs` mention and reword it to name the procedure instead.
- [ ] **Step 4:** Run all tests + directory validation. Expected: pass.
- [ ] **Step 5: Commit** — `refactor: change scope and status run as written instructions`

---

### Task 6: Remove scripts, cut tool grants, clean frontmatter, bump to 3.0.0

**Files:**
- Delete (`git rm -r`): `plugin/scripts/`, `plugin/templates/`; tests `tests/auth-resolve.test.mjs`, `tests/change-scope.test.mjs`, `tests/detect-framework.test.mjs`, `tests/drift.test.mjs`, `tests/render-report.test.mjs`, `tests/results-index.test.mjs`, `tests/run-tag.test.mjs`, `tests/status.test.mjs`, `tests/verify-result.test.mjs`; `tests/helpers.mjs` if nothing imports it afterwards.
- Rename: `git mv plugin/LICENSE plugin/LICENSE.md`
- Modify: every `plugin/skills/*/SKILL.md` and `plugin/agents/*.md` frontmatter; `plugin/.claude-plugin/plugin.json`; `.claude-plugin/marketplace.json`; `.github/workflows/validate.yml`; `tests/directory-policy.test.mjs`; `tests/layout.test.mjs` (drop assertions about scripts/templates/LICENSE name; keep the rest).

**Exact values:**
- Every skill: `allowed-tools: Read, Grep, Glob` (exactly this line).
- Skill frontmatter keys allowed: `description`, `argument-hint`, `disable-model-invocation`, `allowed-tools`, `when_to_use`. `when_to_use: |` blocks become one line: `when_to_use: <the same sentences joined with single spaces>`. If the value contains `: ` or starts with a quote/bracket, wrap it in double quotes and escape inner double quotes.
- Agent frontmatter keys allowed: `name`, `description`, `tools`, `effort`, `maxTurns`, `memory`, `color`. Remove every `model: inherit` line. `route-discoverer` keeps `tools: Read, Grep, Glob, Bash` only if its body still needs Bash; otherwise `Read, Grep, Glob`.
- `plugin.json`: `"version": "3.0.0"`; description: replace any wording that implies shipped scripts; keep every other field. `marketplace.json`: `"version": "3.0.0"`.
- `validate.yml`: delete the "Verify all .mjs scripts are syntactically valid" step and replace it with a step named `Verify dev scripts are syntactically valid` running `node --check` over `tools/*.mjs tests/*.mjs`; fix the comment above the test step to say the tests guard the directory-policy rules.
- Any skill text saying a script/tool call is "pre-approved" is reworded: the user is asked to approve it.

- [ ] **Step 1: Write the failing test.** Append:

```js
describe("directory policy: non-Verified file, tool and frontmatter rules", () => {
  const frontmatter = (abs) => {
    const m = /^---\n([\s\S]*?)\n---\n/.exec(text(abs));
    assert.ok(m, `${rel(abs)} has no frontmatter`);
    return m[1].split("\n");
  };
  const skills = FILES.filter((f) => /skills\/[^/]+\/SKILL\.md$/.test(rel(f)));
  const agents = FILES.filter((f) => /^agents\/[^/]+\.md$/.test(rel(f)));
  test("only Markdown, JSON and PNG files ship", () => {
    assert.deepEqual(FILES.filter((f) => !/\.(md|json|png)$/.test(f)).map(rel), []);
  });
  test("non-image files total at most 500 KiB", () => {
    const bytes = FILES.filter((f) => !f.endsWith(".png")).reduce((n, f) => n + statSync(f).size, 0);
    assert.ok(bytes <= 500 * 1024, `${bytes} bytes`);
  });
  test("every skill pre-approves only Read, Grep, Glob", () => {
    assert.equal(skills.length, 7);
    for (const f of skills) assert.ok(frontmatter(f).includes("allowed-tools: Read, Grep, Glob"), rel(f));
  });
  test("frontmatter is plain one-line keys from the allowed lists", () => {
    const SKILL_KEYS = ["description", "argument-hint", "disable-model-invocation", "allowed-tools", "when_to_use"];
    const AGENT_KEYS = ["name", "description", "tools", "effort", "maxTurns", "memory", "color"];
    for (const [files, keys] of [[skills, SKILL_KEYS], [agents, AGENT_KEYS]]) {
      for (const f of files) for (const line of frontmatter(f)) {
        const m = /^([A-Za-z_-]+): (\S.*)$/.exec(line);
        assert.ok(m, `${rel(f)}: not a plain key: value line → ${line}`);
        assert.ok(keys.includes(m[1]), `${rel(f)}: key ${m[1]}`);
        assert.ok(!/^[|>]/.test(m[2]), `${rel(f)}: block scalar in ${m[1]}`);
      }
    }
  });
  test("no code-era leftovers in shipped text", () => {
    const hits = TEXT_FILES.filter((f) => /process\.env|\.mjs\b|model: inherit|templates\/report/.test(
      rel(f) === "skills/init/browser-agents.md" ? text(f).replace(/model: inherit/g, "") : text(f)));
    assert.deepEqual(hits.map(rel), []);
  });
});
```

  Also change the `TEXT_FILES` filter at the top of the file to `FILES.filter((f) => /\.(md|json)$/.test(f))`, and delete or update older tests in this file that assert facts about `plugin/scripts` or `.mjs` files.

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Do the deletions, rename, frontmatter edits, manifest bumps and workflow edit. Fix `plugin/README.md` mentions of `.mjs`/scripts only as far as the leftovers test requires (Task 7 rewrites the docs properly).
- [ ] **Step 4:** Run `node --test tests/*.test.mjs`; `npx -y @anthropic-ai/claude-code plugin validate . --strict`; `npx -y @anthropic-ai/claude-code plugin validate ./plugin/.claude-plugin/plugin.json --strict`; `npx -y @anthropic-ai/claude-code plugin validate ./plugin --profile directory`. Expected: all pass. Run `find plugin -type f | sed 's/.*\.//' | sort | uniq -c`. Expected: only `json`, `md`, `png`.
- [ ] **Step 5: Commit** — `feat!: scripts-free plugin 3.0.0 — only Markdown/JSON/PNG, Read/Grep/Glob grants, plain frontmatter`

---

### Task 7: Documents

**Files (modify):** `CHANGELOG.md`, `README.md`, `plugin/README.md`, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/AUDIT.md`, `docs/README.md`, `docs/ROADMAP.md`, `docs/browsers/*.md`, everything under `site/src/content/docs/`, `.github/ISSUE_TEMPLATE/*.yml`, `.github/PULL_REQUEST_TEMPLATE.md`.

**Do not edit:** `docs/superpowers/**`, CHANGELOG entries for 2.0.0 and older, AUDIT passes 1–10 or the text of existing F-rows.

**Content rules:**
- Source of truth is the shipped `plugin/` after Task 6 — read it, don't guess.
- CHANGELOG: new `## [3.0.0] - 2026-12-16` above 2.0.0 with `### Removed` (Node scripts, HTML dashboard, SHA fingerprints, pre-approved tool grants, browser-agent files in `plugin/agents`), `### Changed` (procedures; git baseline drift; `report.md`; browser agents written from `skills/init/browser-agents.md`; plain frontmatter; `LICENSE.md`), `### Added` (guard tests; `directory` branch for the directory submission), `### Migration` (1. update the plugin; 2. run `/qa-my-app:sync` once and choose "record the baseline" — or `/qa-my-app:scan`; 3. delete `QA-tests/.qa-catalog/fingerprints.json`; 4. old `report.html` files stay readable but are no longer produced; 5. approve the prompts or add the optional permission rules). Same heading style as the 2.0.0 entry; add the compare link at the bottom like the other versions.
- README (root and `plugin/`): version badge 3.0.0; real test count from `node --test tests/*.test.mjs`; every mention of scripts, fingerprints, `report.html`, "pre-approved" updated; add a section **Fewer permission prompts (optional)** with this snippet for the user's own `.claude/settings.json`:

  ```json
  {
    "permissions": {
      "allow": [
        "Write(QA-tests/**)",
        "Edit(QA-tests/**)",
        "Bash(git status --porcelain)",
        "Bash(git rev-parse HEAD)",
        "Bash(git diff --name-only *)",
        "Bash(git diff --cached --name-only)",
        "Bash(git merge-base *)"
      ]
    }
  }
  ```

  and one sentence: the plugin itself pre-approves nothing beyond reading files, because the plugin directory requires that of organizations that aren't Verified.
- AGENTS.md: component-layout table (no scripts row; add the eight procedure files; browser agents row points at `skills/init/browser-agents.md`); Hard rule 2 becomes "No agent sets `model` (inherit is the default) — `effort` is the cost knob"; Hard rule 3 keeps `disable-model-invocation` and adds "`allowed-tools` is exactly `Read, Grep, Glob` in every skill"; Hard rule 4 path portability now refers to procedure paths; Hard rule 8 CI list without `node --check` on plugin scripts; Directory policy paragraph lists the new rules (file types, 500 KiB, tool grants, frontmatter, submit from the `directory` branch); "Where to look first" entries point at procedure files instead of scripts.
- CONTRIBUTING.md release routine: bump → push main → CI green → `git subtree split --prefix=plugin -b directory` → `git push origin directory --force` → tag → GitHub Release. Say why the branch exists.
- SECURITY.md, ARCHITECTURE.md, site docs, browsers docs, GitHub templates: same accuracy pass (no scripts, git-baseline drift, `report.md`, user-approved commands).
- AUDIT.md: append `## Pass 11` (the second refusal: each directory finding, its cause, its fix) with new rows F-105… (severity/status style as Pass 10) and update the Counts line and the master index.
- ROADMAP.md: one note at the top that since 3.0.0 the plugin ships no scripts; fix stale `plugin/scripts/` paths.

- [ ] **Step 1:** Make the edits.
- [ ] **Step 2: Verify.** `node --test tests/*.test.mjs`; the three `plugin validate` commands; `(cd site && npm run build)` if `site/node_modules` exists (otherwise say it was skipped). Then this grep must return nothing outside CHANGELOG history, AUDIT history and `docs/superpowers`:
  `grep -rniE 'fingerprints?\.json|report\.html|render-report|detect-framework|catalog-diff|verify-result\.mjs|results-index|auth-resolve|plugin/scripts|sha-?256' README.md AGENTS.md CONTRIBUTING.md SECURITY.md docs/ARCHITECTURE.md docs/ROADMAP.md docs/README.md docs/browsers plugin site/src .github .claude-plugin`
- [ ] **Step 3: Commit** — `docs: document the scripts-free 3.0.0 plugin and the directory branch`
