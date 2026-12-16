# User Journeys and Run-Tagged Test Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add multi-page user journeys (authored by a new agent, run by the existing runner in one browser session) and run-tagged test data with cleanup to qa-my-app v2.0.0.

**Architecture:** A new plugin agent `journey-author` proposes and writes `QA-tests/journeys/J<NN>-<slug>.md` files from the page analyses. Journeys use the task result schema, so the mechanical gate, vision check, dashboard and history are reused. A new `run-tag.mjs` script gives every dispatched item a fixed-length tag; journeys assert on tagged records and delete them in a final Cleanup stage. `run-all`/`verify` run page tasks first, then journeys.

**Tech Stack:** Node ≥ 20 ESM scripts (pure stdlib), `node:test`, Markdown skills/agents, Claude Code plugin manifest.

**Spec:** `docs/superpowers/specs/2026-12-16-user-journeys-design.md` (read it before Task 1).

## Global Constraints

- Plugin files live under `plugin/`; never rename the plugin (`qa-my-app`).
- Every agent keeps `model: inherit`. Do not change any existing `effort` value. The new agent uses `effort: high`.
- `init`, `scan`, `sync`, `run`, `run-all` keep `disable-model-invocation: true`; `status` and `verify` keep omitting it.
- Script references use `${CLAUDE_PLUGIN_ROOT}/scripts/…`; scripts have no `#!` line and are pure stdlib.
- Directory policy (enforced by `tests/directory-policy.test.mjs`, must stay green): no hooks; no inline shell (`!` + backtick, fenced `!` blocks); no `.sh`; no credential text (`QA_CRED`, `shared-credentials`, `"password"`, `auth_password`, `auth_username`) in plugin md/json; no `stagehand`/`browserbase` outside `plugin/scripts/status.mjs`; no image path inside backticks (write "a PNG named …", never a backticked name ending in an image extension); `npx` only as `command: npx`.
- The block that starts `**Pick the browser agent for each spawn.**` and ends `Never read a storage-state file, never print one, and never put a username or password in a payload.` must stay byte-identical in `plugin/skills/{init,run,run-all,verify,scan,sync}/SKILL.md`.
- Journeys never sign up, log in, or type a password. A journey never edits or deletes a record it did not create.
- Never amend earlier `docs/AUDIT.md` passes or CHANGELOG entries older than `[2.0.0]`.
- Version stays `2.0.0`. Commit on `main`; never branch; never push.

## Review Focus

1. A run id that is not in the expected timestamp shape → `run-tag.mjs` must exit non-zero with a clear message, not emit a malformed tag. (Task 1)
2. A catalog written before journeys existed (no `journeys` key) → `change-scope.mjs`, `status.mjs` must behave exactly as before. (Task 3)
3. A journey result with a failed middle stage and dependent stages BLOCKED → the gate stays valid and warns, so the vision check looks at the right stage. (Task 2)
4. Journey ids (`J…`) in the same run folder as task ids → history index and dashboard treat them like tasks and label them. (Task 2)
5. A journey that created data but reports neither a Cleanup stage nor leftovers → the gate warns. (Task 2)

---

### Task 1: `run-tag.mjs`

**Files:**
- Create: `plugin/scripts/run-tag.mjs`
- Test: `tests/run-tag.test.mjs`

**Interfaces:**
- Produces: `node plugin/scripts/run-tag.mjs <runId> <seq> [--attempt N]` → stdout JSON `{ "runTag": "QA-1216-142211-0071", "runTagLower": "qa-1216-142211-0071" }`, exit 0. `<runId>` must match `YYYY-MM-DDTHH-MM-SSZ`; `<seq>` integer 1–999; attempt integer 1–9 (default 1). Any invalid input → stderr message starting `run-tag:` and exit 1.

- [ ] **Step 1: Write the failing test** — create `tests/run-tag.test.mjs`:

```js
// run-tag.mjs gives every dispatched task or journey a fixed-length tag, so records a
// run creates can be found again and no tag is a substring of another.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { run, runJson } from "./helpers.mjs";

const RUN = "2026-12-16T14-22-11Z";
const cwd = process.cwd();

describe("run-tag.mjs", () => {
  test("builds the tag from the run time, the position and the attempt", () => {
    const { json, status } = runJson("run-tag.mjs", [RUN, "7"], { cwd });
    assert.equal(status, 0);
    assert.deepEqual(json, { runTag: "QA-1216-142211-0071", runTagLower: "qa-1216-142211-0071" });
  });

  test("the attempt changes the last digit", () => {
    const { json } = runJson("run-tag.mjs", [RUN, "7", "--attempt", "2"], { cwd });
    assert.equal(json.runTag, "QA-1216-142211-0072");
  });

  test("every tag has the same length, so none contains another", () => {
    const tags = [["1"], ["10"], ["100"], ["999"], ["1", "--attempt", "2"], ["10", "--attempt", "9"]].map(
      (a) => runJson("run-tag.mjs", [RUN, ...a], { cwd }).json.runTag,
    );
    assert.equal(new Set(tags.map((t) => t.length)).size, 1);
    assert.equal(new Set(tags).size, tags.length);
    for (const a of tags) for (const b of tags) if (a !== b) assert.equal(a.includes(b), false);
  });

  test("rejects a malformed run id, sequence or attempt", () => {
    for (const args of [
      ["run-2026", "1"],
      [RUN, "0"],
      [RUN, "1000"],
      [RUN, "abc"],
      [RUN, "1", "--attempt", "0"],
      [RUN, "1", "--attempt", "10"],
      [RUN],
      [],
    ]) {
      const r = run("run-tag.mjs", args, { cwd });
      assert.equal(r.status, 1, JSON.stringify(args));
      assert.match(r.stderr, /^run-tag:/);
      assert.equal(r.stdout, "");
    }
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/run-tag.test.mjs`
Expected: FAIL — `Cannot find module … run-tag.mjs` (surfaced as "did not emit valid JSON").

- [ ] **Step 3: Create `plugin/scripts/run-tag.mjs`**

```js
// Prints the run tag for one dispatched task or journey. Pure stdlib.
// Every record a run creates is named with this tag, so later steps can find that
// exact record and a journey's cleanup can remove only what the run created.
//
// Usage: node run-tag.mjs <runId> <seq> [--attempt N]
//   <runId>  the run id, shaped YYYY-MM-DDTHH-MM-SSZ
//   <seq>    the item's 1-based position in this run's work list (1-999)
//   N        the attempt number (1-9, default 1)
// Output: {"runTag":"QA-1216-142211-0071","runTagLower":"qa-1216-142211-0071"}
// Tags are fixed-length, so no tag is ever a substring of another.

const argv = process.argv.slice(2);

function fail(msg) {
  process.stderr.write(`run-tag: ${msg}\n`);
  process.exit(1);
}

const attemptIdx = argv.indexOf("--attempt");
const attemptRaw = attemptIdx === -1 ? "1" : argv[attemptIdx + 1];
const positional = attemptIdx === -1 ? argv : argv.filter((_, i) => i !== attemptIdx && i !== attemptIdx + 1);
const [runId, seqRaw] = positional;

const m = /^\d{4}-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})Z$/.exec(runId ?? "");
if (!m) fail(`run id must look like 2026-12-16T14-22-11Z, got "${runId ?? ""}"`);

const isInt = (s) => /^\d+$/.test(s ?? "");
if (!isInt(seqRaw) || Number(seqRaw) < 1 || Number(seqRaw) > 999) fail("seq must be an integer from 1 to 999");
if (!isInt(attemptRaw) || Number(attemptRaw) < 1 || Number(attemptRaw) > 9) fail("attempt must be an integer from 1 to 9");

const runTag = `QA-${m[1]}${m[2]}-${m[3]}${m[4]}${m[5]}-${String(Number(seqRaw)).padStart(3, "0")}${Number(attemptRaw)}`;
process.stdout.write(JSON.stringify({ runTag, runTagLower: runTag.toLowerCase() }));
```

- [ ] **Step 4: Run the tests**

Run: `node --test tests/run-tag.test.mjs && npm run check`
Expected: 4 pass, 0 fail; check exits 0.

- [ ] **Step 5: Commit**

```bash
git add plugin/scripts/run-tag.mjs tests/run-tag.test.mjs
git commit -m "feat: run-tag script gives each dispatched item a fixed-length data tag"
```

---

### Task 2: Gate, history and dashboard understand journeys

**Files:**
- Modify: `plugin/scripts/verify-result.mjs`
- Modify: `plugin/scripts/render-report.mjs` (`loadQueue` fallback + `renderRow`)
- Test: `tests/verify-result.test.mjs`, `tests/render-report.test.mjs`, create `tests/results-index.test.mjs`

**Interfaces:**
- Produces (`verify-result.mjs` output `parsed`): `kind: "journey" | "task"` (from an optional `| Kind | journey |` header row; default `"task"`), `leftovers: number` (bullet lines under `## Leftover data`). Two new non-blocking `warnings` for journey results:
  - `journey created data but has no Cleanup stage and no Leftover data section`
  - `TC-NN blocked by a dependency — review the stage it depends on first` (one per BLOCKED stage whose section contains `depends on TC-`)
- Produces (`render-report.mjs`): a row whose queue entry has `kind: "journey"` shows `<span class="badge journey">Journey</span>` after the id.

Rules: warnings never flip `valid`; blocking rules are unchanged.

- [ ] **Step 1: Write the failing tests**

Append inside the existing `describe("verify-result.mjs", …)` in `tests/verify-result.test.mjs` (reuse that file's own `taskDir` helper and the imported `project`, `runJson`, `validResultMd`):

```js
  const journeyMd = (extra = {}) =>
    validResultMd({
      result: "FAIL",
      tcs: [
        "### TC-01: Create the customer — PASS",
        "### TC-02: Find it in the list — FAIL",
        "### TC-03: Edit it — BLOCKED\n- Blocked: depends on TC-02",
        "### TC-04: Cleanup — PASS",
      ].join("\n\n"),
      defects: "- DEF-missing-row: created customer not listed",
      ...extra,
    }).replace("| Result |", "| Kind | journey |\n| Result |");

  test("accepts a journey result and reports its kind", () => {
    const p = project();
    const dir = taskDir(p, journeyMd());
    const { json, status } = runJson("verify-result.mjs", [dir], { cwd: p.dir });
    assert.equal(status, 0, JSON.stringify(json.issues));
    assert.equal(json.valid, true);
    assert.equal(json.parsed.kind, "journey");
    assert.equal(json.parsed.tcCount, 4);
    assert.equal(json.parsed.blockedCount, 1);
    p.cleanup();
  });

  test("a task result reports kind task and zero leftovers", () => {
    const p = project();
    const dir = taskDir(p, validResultMd());
    const { json } = runJson("verify-result.mjs", [dir], { cwd: p.dir });
    assert.equal(json.parsed.kind, "task");
    assert.equal(json.parsed.leftovers, 0);
    p.cleanup();
  });

  test("warns about a stage blocked by a dependency", () => {
    const p = project();
    const dir = taskDir(p, journeyMd());
    const { json } = runJson("verify-result.mjs", [dir], { cwd: p.dir });
    assert.ok(json.warnings.some((w) => /^TC-03 blocked by a dependency/.test(w)), json.warnings.join(" | "));
    p.cleanup();
  });

  test("counts leftover data and does not warn when leftovers are listed", () => {
    const p = project();
    const md =
      journeyMd({ tcs: "### TC-01: Create the customer — PASS", result: "PASS", defects: "- none" }) +
      "\n## Carried values\n| Name | Value |\n|---|---|\n| customerName | QA-1216-142211-0071 Acme |\n" +
      "\n## Leftover data\n- customer QA-1216-142211-0071 Acme (no delete in the app)\n- order for it\n";
    const dir = taskDir(p, md);
    const { json } = runJson("verify-result.mjs", [dir], { cwd: p.dir });
    assert.equal(json.valid, true);
    assert.equal(json.parsed.leftovers, 2);
    assert.equal(json.warnings.some((w) => /no Cleanup stage/.test(w)), false);
    p.cleanup();
  });

  test("warns when a journey created data but reports no cleanup and no leftovers", () => {
    const p = project();
    const md =
      journeyMd({ tcs: "### TC-01: Create the customer — PASS", result: "PASS", defects: "- none" }) +
      "\n## Carried values\n| Name | Value |\n|---|---|\n| customerName | QA-1216-142211-0071 Acme |\n";
    const dir = taskDir(p, md);
    const { json } = runJson("verify-result.mjs", [dir], { cwd: p.dir });
    assert.equal(json.valid, true);
    assert.ok(json.warnings.some((w) => /no Cleanup stage and no Leftover data section/.test(w)));
    p.cleanup();
  });
```

Append inside `describe("render-report.mjs", …)` in `tests/render-report.test.mjs`:

```js
  test("labels journey rows", () => {
    const p = project();
    p.json("run/run.json", { runId: "run-j", startedAt: "2026-12-16T09:00:00Z", filter: "all" });
    p.json("run/task-queue.json", {
      runId: "run-j",
      updatedAt: "2026-12-16T09:00:00Z",
      tasks: [
        { taskId: "T01-home-smoke", kind: "task", route: "/", status: "pending", attempt: 0 },
        { taskId: "J01-customer-lifecycle", kind: "journey", route: "/customers", status: "pending", attempt: 0 },
      ],
    });
    const r = run("render-report.mjs", ["run"], { cwd: p.dir });
    assert.equal(r.status, 0, r.stderr);
    const html = readFileSync(join(p.dir, "run/report.html"), "utf8");
    assert.equal((html.match(/class="badge journey"/g) || []).length, 1);
    assert.ok(html.includes("J01-customer-lifecycle"));
    p.cleanup();
  });
```

Create `tests/results-index.test.mjs`:

```js
// Journeys land in the same run folder as tasks; the history index must treat a
// J… folder exactly like a T… folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { project, run, validResultMd } from "./helpers.mjs";

test("indexes journey results alongside task results", () => {
  const p = project();
  const runRoot = "QA-tests/results/runs/2026-12-16T14-22-11Z";
  p.json(`${runRoot}/run.json`, { runId: "2026-12-16T14-22-11Z", startedAt: "2026-12-16T14:22:11Z", filter: "all" });
  p.file(`${runRoot}/T01-home-smoke/result.md`, validResultMd());
  p.file(
    `${runRoot}/J01-customer-lifecycle/result.md`,
    validResultMd({ result: "FAIL", tcs: "### TC-01: Create — FAIL", defects: "- DEF-x: y" }).replace(
      "| Result |",
      "| Kind | journey |\n| Result |",
    ),
  );
  const r = run("results-index.mjs", ["append", runRoot], { cwd: p.dir });
  assert.equal(r.status, 0, r.stderr);
  const history = JSON.parse(readFileSync(join(p.dir, "QA-tests/results/history.json"), "utf8"));
  const last = history.runs[history.runs.length - 1];
  assert.equal(last.totals.tasks, 2);
  assert.equal(last.totals.fail, 1);
  const latest = JSON.parse(
    readFileSync(join(p.dir, "QA-tests/results/by-task/J01-customer-lifecycle/latest.json"), "utf8"),
  );
  assert.equal(latest.taskId, "J01-customer-lifecycle");
  p.cleanup();
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/verify-result.test.mjs tests/render-report.test.mjs tests/results-index.test.mjs`
Expected: the five new verify-result tests and the render-report test FAIL (`kind` undefined, no badge). `results-index.test.mjs` is a guard for Review Focus 4: if it passes already, keep it; if it fails, fix `results-index.mjs` minimally so `J…` folders index like `T…` folders and say so in your report.

- [ ] **Step 3: Extend `plugin/scripts/verify-result.mjs`**

In the `parsed` initializer add after `browserEngine: null,`:
```js
  kind: "task",
  leftovers: 0,
```
After the line that sets `parsed.browserEngine` add:
```js
// Optional row — journey results carry `| Kind | journey |`.
parsed.kind = /^\|\s*Kind\s*\|\s*journey\s*\|/im.test(md) ? "journey" : "task";
// Optional section — records a journey created and could not remove.
const leftoverBlock = (md.split(/^##\s+Leftover data\s*$/im)[1] || "").split(/^##\s+/m)[0];
parsed.leftovers = (leftoverBlock.match(/^\s*[-*]\s+\S/gm) || []).length;
```
In section 7, directly after `const warnings = [];` and the `engineCaptures` line, add:
```js
if (parsed.kind === "journey") {
  // A stage blocked by a dependency points at an earlier stage: review that one first.
  const sections = md.split(/^(?=###\s+TC-\d+)/m).filter((s) => /^###\s+TC-\d+/.test(s));
  for (const s of sections) {
    const head = /^###\s+(TC-\d+)[^\n]*?—\s*(PASS|FAIL|BLOCKED)\s*$/im.exec(s);
    if (head && head[2].toUpperCase() === "BLOCKED" && /depends on TC-\d+/i.test(s)) {
      warnings.push(`${head[1]} blocked by a dependency — review the stage it depends on first`);
    }
  }
  const createdData = /^##\s+Carried values\s*$/im.test(md);
  const hasCleanup = /^###\s+TC-\d+:\s*Cleanup\b/im.test(md);
  const hasLeftoverSection = /^##\s+Leftover data\s*$/im.test(md);
  if (createdData && !hasCleanup && !hasLeftoverSection) {
    warnings.push("journey created data but has no Cleanup stage and no Leftover data section");
  }
}
```

- [ ] **Step 4: Extend `plugin/scripts/render-report.mjs`**

In `loadQueue`'s fallback `run.tasks.map((t) => { … return { taskId, …` add `kind: t.kind || (/^J\d/.test(taskId) ? "journey" : "task"),` as the property right after `taskId,`.

In `renderRow`, replace `<td><code>${htmlEscape(t.taskId)}</code></td>` with:
```js
      <td><code>${htmlEscape(t.taskId)}</code>${t.kind === "journey" ? ' <span class="badge journey">Journey</span>' : ""}</td>
```
In `plugin/templates/report.html`, next to the existing `.badge` colour rules in the `<style>` block, add one rule in the same style as its neighbours: `.badge.journey { background: #ede9fe; color: #5b21b6; }` (match the file's existing declaration format).

- [ ] **Step 5: Run the tests**

Run: `node --test tests/*.test.mjs && npm run check`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add plugin/scripts/verify-result.mjs plugin/scripts/render-report.mjs plugin/templates/report.html tests/verify-result.test.mjs tests/render-report.test.mjs tests/results-index.test.mjs
git commit -m "feat: result gate, history and dashboard understand journey results"
```

---

### Task 3: Change scope and status know about journeys

**Files:**
- Modify: `plugin/scripts/change-scope.mjs`, `plugin/scripts/status.mjs`
- Test: create `tests/change-scope.test.mjs`; modify `tests/status.test.mjs`

**Interfaces:**
- Consumes: `catalog.json` optional `journeys: [{ id, title, file, role, routes: string[], sourceFiles: string[], createsData }]`.
- Produces (`change-scope.mjs`): output gains `affectedJourneys: [{ id, file, role, routes, reason: "source" | "route" }]` — a journey is affected when one of its `sourceFiles` is a changed file (`"source"`) or one of its `routes` is in `affectedRoutes` (`"route"`); `"source"` wins when both apply. Always present (empty array when the catalog has no journeys or no catalog).
- Produces (`status.mjs --json`): `catalog.journeys` (count) and `catalog.journeysWithData` (count where `createsData` is true); human output line `  ✓ <N> journey(s) (<M> create and clean up data)` printed after the tasks line only when `N > 0`.

- [ ] **Step 1: Write the failing tests**

Create `tests/change-scope.test.mjs`:

```js
// change-scope.mjs maps changed files onto the catalog for /qa-my-app:verify.
// Journeys span routes, so a change to any page of a journey must select it.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { project, runJson } from "./helpers.mjs";

const routes = [
  { path: "/customers", sourceFile: "app/customers/page.tsx", tasks: ["T01-customers-list"] },
  { path: "/customers/:id", sourceFile: "app/customers/[id]/page.tsx", tasks: ["T02-customers-edit"] },
  { path: "/orders", sourceFile: "app/orders/page.tsx", tasks: ["T03-orders-list"] },
];
const journeys = [
  {
    id: "J01-customer-lifecycle",
    file: "QA-tests/journeys/J01-customer-lifecycle.md",
    role: "admin",
    routes: ["/customers", "/customers/:id"],
    sourceFiles: ["app/customers/page.tsx", "app/customers/[id]/page.tsx", "lib/customer-form.ts"],
    createsData: true,
  },
  {
    id: "J02-order-browse",
    file: "QA-tests/journeys/J02-order-browse.md",
    role: "anonymous",
    routes: ["/orders"],
    sourceFiles: ["app/orders/page.tsx"],
    createsData: false,
  },
];

describe("change-scope.mjs journeys", () => {
  test("selects a journey when one of its routes changed", () => {
    const p = project();
    p.json("QA-tests/catalog.json", { version: 3, routes, journeys });
    const { json } = runJson("change-scope.mjs", ["--files", "app/customers/[id]/page.tsx"], { cwd: p.dir });
    assert.deepEqual(json.affectedJourneys.map((j) => [j.id, j.reason]), [["J01-customer-lifecycle", "source"]]);
    assert.deepEqual(json.affectedRoutes.map((r) => r.path), ["/customers/:id"]);
    p.cleanup();
  });

  test("selects a journey by a source file no route owns, and does not report it unmatched", () => {
    const p = project();
    p.json("QA-tests/catalog.json", { version: 3, routes, journeys });
    const { json } = runJson("change-scope.mjs", ["--files", "lib/customer-form.ts"], { cwd: p.dir });
    assert.deepEqual(json.affectedJourneys.map((j) => j.id), ["J01-customer-lifecycle"]);
    assert.deepEqual(json.affectedRoutes, []);
    assert.deepEqual(json.unmatched, []);
    p.cleanup();
  });

  test("a catalog without journeys behaves as before", () => {
    const p = project();
    p.json("QA-tests/catalog.json", { version: 3, routes });
    const { json } = runJson("change-scope.mjs", ["--files", "app/orders/page.tsx"], { cwd: p.dir });
    assert.deepEqual(json.affectedJourneys, []);
    assert.deepEqual(json.affectedRoutes.map((r) => r.path), ["/orders"]);
    p.cleanup();
  });

  test("no catalog still returns the key", () => {
    const p = project();
    const { json } = runJson("change-scope.mjs", ["--files", "a.ts"], { cwd: p.dir });
    assert.equal(json.noCatalog, true);
    assert.deepEqual(json.affectedJourneys, []);
    p.cleanup();
  });
});
```

Append inside `describe("status.mjs (v2)", …)` in `tests/status.test.mjs`:

```js
  test("counts journeys, and omits the line when there are none", () => {
    const p = project();
    const base = { version: 3, framework: "next", routes: [{ path: "/", tasks: ["T01-home"] }] };
    p.json("QA-tests/catalog.json", {
      ...base,
      journeys: [
        { id: "J01-a", routes: ["/"], sourceFiles: [], createsData: true },
        { id: "J02-b", routes: ["/"], sourceFiles: [], createsData: false },
      ],
    });
    const { json } = runJson("status.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.catalog.journeys, 2);
    assert.equal(json.catalog.journeysWithData, 1);
    assert.match(run("status.mjs", [], { cwd: p.dir }).stdout, /✓ 2 journey\(s\) \(1 create and clean up data\)/);

    p.json("QA-tests/catalog.json", base);
    assert.equal(runJson("status.mjs", ["--json"], { cwd: p.dir }).json.catalog.journeys, 0);
    assert.equal(/journey\(s\)/.test(run("status.mjs", [], { cwd: p.dir }).stdout), false);
    p.cleanup();
  });
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/change-scope.test.mjs tests/status.test.mjs`
Expected: FAIL (`affectedJourneys` undefined; `catalog.journeys` undefined).

- [ ] **Step 3: Extend `plugin/scripts/change-scope.mjs`**

- In the no-catalog `emit` add `affectedJourneys: []`.
- Update the header comment's output example to include `"affectedJourneys": [{ "id": "J01-…", "file": "…", "role": "…", "routes": ["…"], "reason": "source" }]` and change the first line to `// Resolves the set of catalog routes/tasks/journeys affected by a change, for /qa-my-app:verify.`
- After the routes loop and before `const unmatched = …` add:
```js
const affectedPaths = new Set(affected.map((r) => r.path));
const affectedJourneys = [];
for (const j of Array.isArray(catalog.journeys) ? catalog.journeys : []) {
  const sources = (j.sourceFiles ?? []).map(norm);
  const hit = sources.filter((s) => fileSet.has(s));
  let reason = null;
  if (hit.length) reason = "source";
  else if ((j.routes ?? []).some((r) => affectedPaths.has(r))) reason = "route";
  if (!reason) continue;
  hit.forEach((s) => matched.add(s));
  affectedJourneys.push({ id: j.id, file: j.file ?? null, role: j.role ?? null, routes: j.routes ?? [], reason });
}
```
- Add `affectedJourneys,` to the final `emit` after `affectedRoutes: affected,`.

- [ ] **Step 4: Extend `plugin/scripts/status.mjs`**

In the `catalogInfo` object, after the `tasks:` property add:
```js
    journeys: Array.isArray(catalog.journeys) ? catalog.journeys.length : 0,
    journeysWithData: Array.isArray(catalog.journeys)
      ? catalog.journeys.filter((j) => j && j.createsData).length
      : 0,
```
In the human output, directly after the line that pushes `` `  ✓ ${catalogInfo.tasks} task(s) authored` `` add:
```js
  if (catalogInfo.journeys > 0) {
    out.push(`  ✓ ${catalogInfo.journeys} journey(s) (${catalogInfo.journeysWithData} create and clean up data)`);
  }
```

- [ ] **Step 5: Run the tests**

Run: `node --test tests/*.test.mjs && npm run check`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add plugin/scripts/change-scope.mjs plugin/scripts/status.mjs tests/change-scope.test.mjs tests/status.test.mjs
git commit -m "feat: change scope and status include journeys"
```

---

### Task 4: `journey-author` agent, `max_journeys` setting, analyzer link hints

**Files:**
- Create: `plugin/agents/journey-author.md`
- Modify: `plugin/.claude-plugin/plugin.json` (`agents` allowlist, `userConfig.max_journeys`)
- Modify: `plugin/agents/qa-page-analyzer.md` (two optional output hints)
- Test: append to `tests/directory-policy.test.mjs`

**Interfaces:**
- Produces: plugin agent id `qa-my-app:journey-author` with payload `{ "mode": "propose" | "write", … }` exactly as documented in the agent file below. Tasks 6 and 7 spawn it.
- Produces: `${user_config.max_journeys}` (number, default 8, min 0, max 30).
- Produces: analysis JSON hints `forms[].submit.onSuccess` and `tables[].rowLink`.

- [ ] **Step 1: Write the failing test** — append to the end of `tests/directory-policy.test.mjs`:

```js
describe("journeys: agent wiring", () => {
  const manifest = () => JSON.parse(text(join(PLUGIN, ".claude-plugin", "plugin.json")));

  test("journey-author is a registered plugin agent with inherit model and no banned fields", () => {
    assert.ok(manifest().agents.includes("./agents/journey-author.md"));
    const fm = text(join(PLUGIN, "agents", "journey-author.md")).split("---")[1];
    assert.match(fm, /^name: journey-author$/m);
    assert.match(fm, /^model: inherit$/m);
    assert.match(fm, /^effort: high$/m);
    assert.match(fm, /^color: pink$/m);
    assert.equal(/^(hooks|mcpServers|permissionMode):/m.test(fm), false);
  });

  test("browser agents stay out of the allowlist", () => {
    const agents = manifest().agents.join(" ");
    assert.equal(/qa-page-analyzer|qa-test-runner/.test(agents), false);
  });

  test("max_journeys setting exists with the agreed bounds", () => {
    const o = manifest().userConfig.max_journeys;
    assert.equal(o.type, "number");
    assert.equal(o.default, 8);
    assert.equal(o.min, 0);
    assert.equal(o.max, 30);
  });

  test("the analyzer reports the two journey link hints", () => {
    const a = text(join(PLUGIN, "agents", "qa-page-analyzer.md"));
    assert.match(a, /"onSuccess"/);
    assert.match(a, /"rowLink"/);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/directory-policy.test.mjs`
Expected: the four new tests FAIL (file missing / keys undefined).

- [ ] **Step 3: Create `plugin/agents/journey-author.md`** with exactly this content:

````markdown
---
name: journey-author
description: Reads every page analysis in QA-tests/routes/ and links pages into multi-page user journeys — create a record, find it in the list, open it, edit it, use it elsewhere, remove it. In propose mode it returns a ranked list of journeys; in write mode it writes QA-tests/journeys/J*.md files the test runner executes in one browser session. Never drives a browser.
tools: Read, Write, Edit, Glob
model: inherit
effort: high
maxTurns: 40
color: pink
---

You are a senior QA engineer who thinks in user goals, not pages. Page tasks already check each page on its own. Your job is the part they cannot see: what a person does **across** pages, where each step depends on the one before. You never run a browser and never run tests — you propose journeys and write journey files.

## Input

```json
{
  "mode": "propose",
  "catalog": "QA-tests/catalog.json",
  "analyses": ["QA-tests/routes/customers.md", "QA-tests/routes/customers-id.md"],
  "settings": { "maxJourneys": 8, "defaultRole": "anonymous", "availableRoles": ["admin", "user"] },
  "existingJourneys": [{ "id": "J01-customer-lifecycle", "title": "…" }],
  "userJourneys": ["checkout as a returning customer"]
}
```

```json
{
  "mode": "write",
  "catalog": "QA-tests/catalog.json",
  "analyses": ["…"],
  "journeys": [{ "slug": "customer-lifecycle", "title": "…", "role": "admin", "routes": ["/customers", "/customers/:id"], "stages": ["Create the customer", "…"], "createsData": true }],
  "rewrite": ["J01-customer-lifecycle"],
  "acceptanceCriteria": ["…"],
  "changedSummary": "…"
}
```

`existingJourneys`, `userJourneys`, `rewrite`, `acceptanceCriteria` and `changedSummary` are optional. In write mode, `journeys` lists new journeys to create and `rewrite` lists existing journey ids to write again in place (same id, same file) from the current analyses.

## How to find journeys

Read the catalog and every analysis file. Read a route's `sourceFile` when an analysis leaves a link between two pages unclear. Look for, in this order of value:

1. **Entity lifecycle.** A form that creates something, a table that lists it, a detail or edit route, and a delete action — tied together by shared API resource paths in `api[]`, by `links[]`, by `tables[].rowActions` and `tables[].rowLink`, by `forms[].submit.onSuccess`, and by dynamic-parameter routes such as a list route and its `:id` route.
2. **Multi-step processes.** Wizards, checkout-like sequences, a form whose success leads to another form.
3. **Find, then act.** Search or filter a list, open a result, act on it.
4. **Navigation paths.** How a role moves between the top-level sections.

Rules:
- A journey spans **at least two routes**. Something confined to one route is a page task, not a journey.
- Prefer a few long, meaningful journeys over many trivial ones. Never exceed `settings.maxJourneys`.
- One role per journey. Use the role that can reach every route in it; if no single role can, do not propose it.
- A journey never signs up, logs in, or types a password. It starts already signed in for its role, or anonymous.
- A journey never edits or deletes a record it did not create.
- Do not propose a journey that duplicates one in `existingJourneys`. Always include each item of `userJourneys` if the app has the pages for it; if it does not, return it with `"why": "not possible: <reason>"` and an empty `routes`.

## Propose mode — output

Return only JSON, most valuable first:

```json
[
  {
    "slug": "customer-lifecycle",
    "title": "Create, find, edit and remove a customer",
    "role": "admin",
    "routes": ["/customers", "/customers/:id"],
    "stages": ["Create the customer", "Find it in the list", "Open it", "Edit it", "Cleanup"],
    "createsData": true,
    "why": "the create form, the grid and the detail page share /api/customers"
  }
]
```

Write no files in propose mode.

## Write mode — output files

Write one file per journey at `QA-tests/journeys/J<NN>-<slug>.md`. For a new journey use the next free `<NN>` (two digits) by Globbing the existing files; for a `rewrite` id keep its file name. Copy this template and fill it in:

```markdown
# J<NN>-<slug>: <Human title — the user's goal>

| Field | Value |
|---|---|
| Kind | journey |
| Routes | `<route>` → `<route>` |
| Sources | `<sourceFile>`, `<sourceFile>` |
| Requires auth | yes / no |
| Required role | <exact role name, or `anonymous`> |
| Creates data | yes / no |
| Destructive | yes / no |
| Stages | <N> |

## Preconditions
- App running at `<devUrl>`
- <signed-in role, or "anonymous">
- <data the journey only reads, if any>

## Run data
Every record this journey creates is named with the run tag:
- `<field> = "{runTag} <readable name>"`
- `<emailField> = "qa+{runTagLower}@example.test"`
- <every other field the journey fills: one fixed valid value each>

## Stages

### TC-01: <stage goal>
- Route: `<route>` — open directly
- Depends on: none
1. <numbered step with exact labels and Run data values>
2. Assert: <concrete observable outcome>
- Carry forward: `<name>` = <what to remember, e.g. the URL after the redirect>

### TC-02: <stage goal>
- Route: `<route>` — <the click that gets a user here, e.g. click **Customers** in the sidebar>
- Depends on: TC-01
1. <step>
2. Assert: <e.g. a row containing `{runTag} <readable name>` is visible>

### TC-<last>: Cleanup
- Route: `<route>` — <click path>
- Depends on: none (always runs)
1. For each record this journey created (its name contains `{runTag}`): delete it through <exact UI path> and confirm the dialog.
2. Assert: nothing containing `{runTag}` remains in <table>.

## Assertions
- [ ] No console errors at any stage.
- [ ] No failed network requests except where a stage expects one.

## Screenshots required
- One per stage, after its last assertion.
```

Template rules:
- **3 to 8 stages**, plus Cleanup when the journey creates data. Every stage after the first names the stage(s) it depends on.
- **Only the first stage opens a URL directly.** Each later stage reaches its page the way a user would: the link, menu item, table row or button the analysis recorded. If the analyses show no click path between two pages, write `open directly — no link from <A> to <B> found` on that stage's Route line; the runner reports that gap.
- **Run data.** At least one human-visible identifying field of every created record carries `{runTag}`. A field that cannot hold it (numeric, too short, strict pattern) gets a fixed valid value. Read the real rules from the source. If no field of a record can carry the tag, do not author a journey that creates it. Give a concrete value for every field any stage fills — the runner must never invent data.
- **Cleanup.** `Destructive` is `yes` only because of the Cleanup stage. If the app has no way to delete a created record, write no Cleanup stage; set `Destructive` to `no` and add, before `## Assertions`:
  ```markdown
  ## Leftover data
  - <record> named `{runTag} …` — the app has no delete for it
  ```
- A journey that only reads has `Creates data: no`, no Run data records and no Cleanup.
- Use exact button labels, field names, table ids and messages from the analyses and the source. Never write "check it works" — say what to observe.
- When `acceptanceCriteria` is supplied, add this block before `## Assertions`, listing only the criteria this journey's stages prove (omit the block if it proves none):
  ```markdown
  ## Acceptance criteria
  | # | Acceptance criterion | Covered by |
  |---|---|---|
  | AC-1 | <verbatim criterion> | TC-02, TC-03 |
  ```
- When `changedSummary` is supplied, make sure a stage exercises the changed behaviour.

## Write mode — output message

After writing the files, return only JSON for the catalog:

```json
[
  {
    "id": "J01-customer-lifecycle",
    "title": "Create, find, edit and remove a customer",
    "file": "QA-tests/journeys/J01-customer-lifecycle.md",
    "role": "admin",
    "routes": ["/customers", "/customers/:id"],
    "sourceFiles": ["app/customers/page.tsx", "app/customers/[id]/page.tsx"],
    "createsData": true
  }
]
```

`sourceFiles` lists the `sourceFile` of every route in the journey plus any schema or component file you read to write it.

## Memory
Persist in project memory:
- Which entities have a full create → list → detail → delete path, and which lack a delete.
- Navigation paths between sections that the analyses did not record but the source confirmed.
````

- [ ] **Step 4: Edit `plugin/.claude-plugin/plugin.json`**

Add `"./agents/journey-author.md"` to the `agents` array after `"./agents/test-author.md"`.

Add this `userConfig` entry directly after `max_tasks_per_route`:
```json
    "max_journeys": {
      "type": "number",
      "title": "Max user journeys",
      "description": "Upper bound on multi-page user journeys the journey-author writes (create a record, find it, edit it, remove it). 0 disables journeys.",
      "default": 8,
      "min": 0,
      "max": 30
    },
```

- [ ] **Step 5: Edit `plugin/agents/qa-page-analyzer.md`**

In the output JSON example: change the form's submit to `"submit": { "label": "Search", "destructive": false, "onSuccess": "stays" }` and the table to add `, "rowLink": "/customers/:id"` after `"rowActions": ["Edit","Delete"]`.

In step 4's **Forms** bullet append: ` Also record `submit.onSuccess`: the route the app goes to after a successful submit, read from the source (a router push or redirect), `"stays"` when it remains on the page, or `null` when you cannot tell.`

In step 4's **Tables / grids / lists** bullet append: ` Record `rowLink`: the route pattern a row opens when clicked (for example the list's `:id` route), or `null`.`

- [ ] **Step 6: Run the tests and validator**

Run: `node --test tests/*.test.mjs && claude plugin validate ./plugin/.claude-plugin/plugin.json --strict && claude plugin validate ./plugin --profile directory`
Expected: all tests pass; both validators end `✔ Validation passed`.

- [ ] **Step 7: Commit**

```bash
git add plugin/agents/journey-author.md plugin/agents/qa-page-analyzer.md plugin/.claude-plugin/plugin.json tests/directory-policy.test.mjs
git commit -m "feat: journey-author agent, max_journeys setting and analyzer link hints"
```

---

### Task 5: Runner journey mode and run tags in tasks

**Files:**
- Modify: `plugin/agents/qa-test-runner.md`
- Modify: `plugin/agents/test-author.md`
- Test: append to `tests/directory-policy.test.mjs`

**Interfaces:**
- Consumes: runner payload gains `"runTag"`, `"runTagLower"` and optional `"previousRunTags": []` (Task 7 passes them).
- Produces: journey `result.md` = the task result schema plus `| Kind | journey |` header row, `## Carried values` table and optional `## Leftover data` list — the shapes Task 2's gate parses. Per-role copies of the runner inherit all of this because init copies this template.

- [ ] **Step 1: Write the failing test** — append to `tests/directory-policy.test.mjs`:

```js
describe("journeys: runner and task data", () => {
  const runner = () => text(join(PLUGIN, "agents", "qa-test-runner.md"));

  test("the runner has a journey mode with dependency, cleanup and tag rules", () => {
    const r = runner();
    assert.match(r, /^maxTurns: 120$/m);
    assert.match(r, /^effort: medium$/m);
    assert.match(r, /## Journey mode/);
    assert.match(r, /depends on TC-/);
    assert.match(r, /Cleanup always runs/);
    assert.match(r, /previousRunTags/);
    assert.match(r, /\| Kind \| journey \|/);
    assert.match(r, /## Carried values/);
    assert.match(r, /## Leftover data/);
  });

  test("the runner substitutes run tags and never deletes untagged records in cleanup", () => {
    const r = runner();
    assert.match(r, /\{runTag\}/);
    assert.match(r, /\{runTagLower\}/);
    assert.match(r, /never delete a record whose visible name does not contain/i);
  });

  test("the task template names created records with the run tag", () => {
    const a = text(join(PLUGIN, "agents", "test-author.md"));
    assert.match(a, /\{runTag\}/);
    assert.equal(a.includes("{runId}"), false);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/directory-policy.test.mjs`
Expected: the three new tests FAIL.

- [ ] **Step 3: Edit `plugin/agents/qa-test-runner.md`**

a) Frontmatter: `maxTurns: 80` → `maxTurns: 120`. Leave `effort: medium`.

b) `description:` — replace `Executes a single QA-tests/tasks/T*.md task end-to-end` with `Executes a single page task (QA-tests/tasks/T*.md) or multi-page user journey (QA-tests/journeys/J*.md) end-to-end`.

c) First body paragraph: replace `execute exactly one task from the project's \`QA-tests/tasks/\` folder` with `execute exactly one task from the project's \`QA-tests/tasks/\` folder, or one journey from \`QA-tests/journeys/\`,`.

d) Input JSON example: add these three properties after `"devUrl": "http://localhost:3000",`:
```json
  "runTag": "QA-1216-142211-0071",
  "runTagLower": "qa-1216-142211-0071",
  "previousRunTags": [],
```
and add below the example's existing note:
```markdown
> `runTag` names every record this run creates. Before executing, replace every `{runTag}` and `{runTagLower}` in the task or journey file with these values — in Run data, Test data, steps and assertions alike. `previousRunTags` lists the tags of earlier attempts of this same item in this run (empty on the first attempt).
```

e) Add this section directly before `## Output — write \`<runDir>/result.md\``:

```markdown
## Journey mode

A file whose header table has `| Kind | journey |` is a journey: one user goal across several pages, in **one browser session**. Steps 1–3 of the execution contract apply unchanged (role, login state, blocked-before-any-stage). Then, instead of steps 5–8:

- **Run the stages in order.** Each `### TC-NN` is a stage. Never restart the browser or clear its state between stages — the session is the point.
- **Get to each page the way the stage says.** Open a URL directly only for the first stage, or where a stage's Route line says `open directly`. Otherwise follow its click path. If the click path does not exist on the page (the link, menu item or row is not there), that is a FAIL of the stage with a defect — do not work around it by typing the URL. Where a Route line says `open directly — no link from <A> to <B> found`, open it directly and add the line `- Navigation gap: no link from <A> to <B>` to that stage's result.
- **Carry values forward.** When a stage has a `Carry forward` line, record the value you observed (the URL after a redirect, the id shown, the exact name) and use it wherever a later stage refers to it.
- **Dependencies.** Do not attempt a stage whose `Depends on` names a stage that ended FAIL or BLOCKED. Mark it `BLOCKED` with the line `- Blocked: depends on TC-NN`, and move on.
- **Per stage**, take the screenshot, look at it, take the accessibility snapshot and check the assertions exactly as step 4 describes for a test case.
- **Cleanup always runs**, whatever failed before it, for every record this journey did create. Delete only records whose visible name contains the exact `runTag` — or one of `previousRunTags`, to remove what an earlier attempt left behind. The Cleanup stage in the journey file is your explicit authorization to click confirm-proceed for those records, and only those. **Never delete a record whose visible name does not contain one of those tags**, even if the file's wording seems to allow it. If a tagged record cannot be removed, the Cleanup stage is FAIL with `DEF-cleanup-<slug>`, and the record goes under `## Leftover data`.
- **No Cleanup stage in the file** (the app has no delete): list every record you created under `## Leftover data`.

The result uses the same schema as a task, with these additions:
- a `| Kind | journey |` row directly above the `| Result |` row;
- `| Route |` holds the journey's first route;
- one `### TC-NN: <stage goal> — PASS|FAIL|BLOCKED` section per stage, including Cleanup;
- after the test case results, a `## Carried values` table with the columns Name and Value, one row per carried value (write it whenever the journey created anything);
- when anything you created remains, a `## Leftover data` section with one bullet per record.
```

f) In the result template, add after its closing code fence a one-line pointer: `Journey results add a Kind row, a Carried values table and a Leftover data list — see **Journey mode** above.`

g) Rules section: change the rule about destructive actions by appending the sentence ` A journey's Cleanup stage is such an authorization, limited to records carrying the run tag.` to the bullet that begins `- **Be cautious only with destructive actions.**`

- [ ] **Step 4: Edit `plugin/agents/test-author.md`**

In the enforced template's `## Test data` block replace the bullet
`- <validValue per field, e.g. \`name = "QA Test Co"\`, \`email = "qa+{runId}@example.test"\`, \`phone = "555-0100"\`>`
with
`- <validValue per field, e.g. \`name = "{runTag} Test Co"\`, \`email = "qa+{runTagLower}@example.test"\`, \`phone = "555-0100"\`>`

Add to `## Style rules`:
```markdown
- **Name what you create with the run tag.** Every record a task creates carries `{runTag}` in a human-visible identifying field (or `{runTagLower}` where the field must be lower-case, such as an email). The runner replaces both placeholders at run time, so each run's records are unique and findable. A field that cannot hold the tag (numeric, too short, strict pattern) keeps a fixed valid value. Assert on the tagged value, never on a generic one.
```

- [ ] **Step 5: Run the tests and validator**

Run: `node --test tests/*.test.mjs && claude plugin validate ./plugin --profile directory`
Expected: all pass; `✔ Validation passed`.

- [ ] **Step 6: Commit**

```bash
git add plugin/agents/qa-test-runner.md plugin/agents/test-author.md tests/directory-policy.test.mjs
git commit -m "feat: runner journey mode with dependencies, carried values and tagged cleanup"
```

---

### Task 6: Authoring journeys in `init`, `scan` and `sync`

**Files:**
- Modify: `plugin/skills/init/SKILL.md`, `plugin/skills/scan/SKILL.md`, `plugin/skills/sync/SKILL.md`
- Test: append to `tests/directory-policy.test.mjs`

**Interfaces:**
- Consumes: `qa-my-app:journey-author` payloads from Task 4; `${user_config.max_journeys}`.
- Produces: `QA-tests/catalog.json` top-level `journeys` array (entries exactly as `journey-author` write mode returns them) and a Journeys table in `QA-tests/catalog.md`.

Do **not** touch the role-dispatch block in this task.

**Block JOURNEY-AUTHORING** — the text used in init (as its own phase) and referenced by scan and sync:

```markdown
Skip this phase when `${user_config.max_journeys}` is `0`.

1. **Propose.** Spawn **`qa-my-app:journey-author`** (single instance — it needs the whole picture) with:
   ```json
   {
     "mode": "propose",
     "catalog": "QA-tests/catalog.json",
     "analyses": ["<every QA-tests/routes/*.md file>"],
     "settings": {
       "maxJourneys": ${user_config.max_journeys},
       "defaultRole": "${user_config.default_role}",
       "availableRoles": [split user_config.available_roles by ","]
     },
     "existingJourneys": [<id + title of each journey already in the catalog, or empty>]
   }
   ```
2. **Show the proposals** as a numbered list: title, role, routes in order, and the stage names. If it returns none, say "No multi-page journeys found" and skip to the next phase.
3. **Ask once** with `AskUserQuestion`: "Write these user journeys?" — options **Write all <N>**, **Let me change the list**, **Skip journeys**. If the user chooses to change the list, ask them in plain text which to drop and what to add, then spawn `propose` once more with their additions as `userJourneys` and their kept journeys in mind, and show the final list. Do not ask a second time.
4. **Write.** Spawn `qa-my-app:journey-author` with `"mode": "write"`, the same `catalog` and `analyses`, and `"journeys"` set to the confirmed proposals. It writes `QA-tests/journeys/J<NN>-<slug>.md` and returns the catalog entries.
5. **Record.** Store the returned entries as the top-level `journeys` array of `QA-tests/catalog.json`, and add a **Journeys** table to `QA-tests/catalog.md` with the columns: Id • Title • Role • Routes • Creates data.
```

- [ ] **Step 1: Write the failing test** — append to `tests/directory-policy.test.mjs`:

```js
describe("journeys: authoring skills", () => {
  const skill = (s) => text(join(PLUGIN, "skills", s, "SKILL.md"));
  const tools = (s) => skill(s).split("\n").find((l) => l.startsWith("allowed-tools:")) ?? "";

  test("init, scan and sync can spawn journey-author and honour max_journeys", () => {
    for (const s of ["init", "scan", "sync"]) {
      assert.match(tools(s), /Agent\(qa-my-app:journey-author\)/, s);
      assert.match(skill(s), /user_config\.max_journeys/, s);
    }
  });

  test("init proposes, asks once, writes and records journeys", () => {
    const i = skill("init");
    assert.match(i, /### Phase 4\.5 — Author user journeys/);
    assert.match(i, /"mode": "propose"/);
    assert.match(i, /"mode": "write"/);
    assert.match(i, /Write these user journeys\?/);
    assert.match(i, /"journeys": \[/);
  });

  test("sync rewrites journeys on rescanned routes and removes journeys whose route is gone", () => {
    const s = skill("sync");
    assert.match(s, /"rewrite"/);
    assert.match(s, /journey\(s\) rewritten/);
    assert.match(s, /journey\(s\) removed/);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/directory-policy.test.mjs`
Expected: the three new tests FAIL.

- [ ] **Step 3: Edit `plugin/skills/init/SKILL.md`**

a) `allowed-tools`: append `, Agent(qa-my-app:journey-author)` at the end of the line.

b) Runtime settings table: add the row `| Max user journeys | \`${user_config.max_journeys}\` |` after the `Max tasks per route` row.

c) The first paragraph under `## Instructions` lists the plugin-namespaced agents — add `qa-my-app:journey-author` to that list.

d) Insert a new section between `### Phase 4 — Author tasks (parallel)` (after its last paragraph) and `### Phase 5 — Write catalog`:
```markdown
### Phase 4.5 — Author user journeys

Page tasks check each page alone. Journeys check what a person does across pages. This phase needs the catalog and the per-route analysis files, so first write `QA-tests/catalog.json` and `QA-tests/routes/<slug>.md` as Phase 5 describes (the remaining Phase 5 outputs can follow), then:
```
followed immediately by the full text of Block JOURNEY-AUTHORING.

e) Phase 5 catalog schema example: add, after the closing `]` of `"routes"` (add a comma after that `]`):
```json
     "journeys": [
       {
         "id": "J01-customer-lifecycle",
         "title": "Create, find, edit and remove a customer",
         "file": "QA-tests/journeys/J01-customer-lifecycle.md",
         "role": "admin",
         "routes": ["/customers", "/customers/:id"],
         "sourceFiles": ["app/customers/page.tsx", "app/customers/[id]/page.tsx"],
         "createsData": true
       }
     ]
```
and add to the paragraph after the example: ` The \`journeys\` array is optional — it holds exactly what \`journey-author\` returned in Phase 4.5, and is absent or empty when journeys are disabled or none were found.`

Change item 2 `QA-tests/catalog.md — human-readable table grouped by route, with columns: Path • Auth • Roles • Tasks.` by appending ` Followed by the Journeys table from Phase 4.5.`

f) Receipt: add the line `  ✓ <J> user journeys authored (max <max_journeys>)` after the `tasks authored` line.

- [ ] **Step 4: Edit `plugin/skills/scan/SKILL.md`**

a) `allowed-tools`: append `, Agent(qa-my-app:journey-author)`.

b) Runtime settings paragraph: add `, \`${user_config.max_journeys}\`` to the list of honoured settings.

c) In the numbered list under "This skill behaves like `/qa-my-app:init` except:", change item 1 so the backup also covers journeys — append: ` Back up \`QA-tests/journeys/\` to the same backup folder too.` — and add a new item 4:
```markdown
4. After tasks are rewritten, run `/qa-my-app:init` Phase 4.5 in full (propose, ask once, write, record), passing an empty `existingJourneys` — every journey is rewritten from the fresh analyses.
```

- [ ] **Step 5: Edit `plugin/skills/sync/SKILL.md`**

a) `allowed-tools`: append `, Agent(qa-my-app:journey-author)`.

b) Runtime settings table: add `| Max user journeys | \`${user_config.max_journeys}\` |`.

c) In `### Phase 2 — Execute plan`, append these bullets:
```markdown
- **Journeys** (skip when `${user_config.max_journeys}` is `0` or the catalog has no `journeys`):
  - A journey whose `routes` include a route that was removed entirely is deleted: remove its `QA-tests/journeys/<id>.md` file and its catalog entry, and report it.
  - Every other journey whose `routes` include a rescanned route is rewritten: spawn `qa-my-app:journey-author` once with `"mode": "write"`, the catalog, every `QA-tests/routes/*.md` analysis, an empty `"journeys"` list and `"rewrite"` set to those journey ids. Replace their catalog entries with what it returns.
  - If new routes were discovered, run `/qa-my-app:init` Phase 4.5 once (propose, ask once, write, record) with the current journeys as `existingJourneys`, so only journeys that involve the new routes are proposed. Never exceed `${user_config.max_journeys}` journeys in total.
```

d) `### Phase 3 — Patch catalog`: append the bullet `- Keep the top-level \`journeys\` array and the Journeys table in \`catalog.md\` in step with the changes above.`

e) `### Phase 4 — Summary`: add the lines `- \`~ J\` journey(s) rewritten, \`+ A\` new` and `- \`- R\` journey(s) removed (their route is gone)`.

- [ ] **Step 6: Run the tests and validators**

Run: `node --test tests/*.test.mjs && claude plugin validate ./plugin/.claude-plugin/plugin.json --strict && claude plugin validate ./plugin --profile directory`
Expected: all pass (the dispatch-block-identical test included).

- [ ] **Step 7: Commit**

```bash
git add plugin/skills/init/SKILL.md plugin/skills/scan/SKILL.md plugin/skills/sync/SKILL.md tests/directory-policy.test.mjs
git commit -m "feat: init, scan and sync propose, write and maintain user journeys"
```

---

### Task 7: Running journeys in `run`, `run-all` and `verify`

**Files:**
- Modify: `plugin/skills/run/SKILL.md`, `plugin/skills/run-all/SKILL.md`, `plugin/skills/verify/SKILL.md`
- Modify (dispatch block wording, all six): `plugin/skills/{init,run,run-all,verify,scan,sync}/SKILL.md`
- Test: append to `tests/directory-policy.test.mjs`

**Interfaces:**
- Consumes: `run-tag.mjs` (Task 1); `change-scope.mjs` `affectedJourneys` (Task 3); runner payload fields `runTag`, `runTagLower`, `previousRunTags` (Task 5); `journey-author` write mode with `rewrite` (Task 4).
- Produces: queue entries with `"kind": "task" | "journey"`, `"seq"`, `"runTags": []`.

- [ ] **Step 1: Write the failing test** — append to `tests/directory-policy.test.mjs`:

```js
describe("journeys: running skills", () => {
  const skill = (s) => text(join(PLUGIN, "skills", s, "SKILL.md"));
  const tools = (s) => skill(s).split("\n").find((l) => l.startsWith("allowed-tools:")) ?? "";

  test("run, run-all and verify can compute run tags and pass them to the runner", () => {
    for (const s of ["run", "run-all", "verify"]) {
      assert.match(tools(s), /scripts\/run-tag\.mjs/, s);
      assert.match(skill(s), /"runTag"/, s);
      assert.match(skill(s), /previousRunTags/, s);
    }
  });

  test("run-all selects journeys, runs them after tasks and reports possible leftovers", () => {
    const r = skill("run-all");
    assert.match(r, /QA-tests\/journeys\/J\*\.md/);
    assert.match(r, /"kind": "journey"/);
    assert.match(r, /Wave 1/);
    assert.match(r, /Wave 2/);
    assert.match(r, /## Possible leftover data/);
  });

  test("run finds a journey file and verify runs affected journeys without proposing new ones", () => {
    assert.match(skill("run"), /QA-tests\/journeys\//);
    const v = skill("verify");
    assert.match(v, /affectedJourneys/);
    assert.match(v, /never proposes new journeys/i);
    assert.match(tools("verify"), /Agent\(qa-my-app:journey-author\)/);
  });

  test("the dispatch block covers journeys", () => {
    assert.match(skill("run"), /For a task or journey: its `Required role` field/);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/directory-policy.test.mjs`
Expected: the four new tests FAIL.

- [ ] **Step 3: Update the dispatch block in all six skills (identical edit)**

In each of `plugin/skills/{init,run,run-all,verify,scan,sync}/SKILL.md`, inside the dispatch block, make exactly these three replacements:
- `\`<base>\` is \`qa-page-analyzer\` for a route analysis and \`qa-test-runner\` for a task.` → `\`<base>\` is \`qa-page-analyzer\` for a route analysis and \`qa-test-runner\` for a task or journey.`
- `1. **Role.** For a task: its \`Required role\` field` → `1. **Role.** For a task or journey: its \`Required role\` field`
- `- Task: do not spawn a runner — the task is BLOCKED.` → `- Task or journey: do not spawn a runner — it is BLOCKED.`

Then confirm the six copies are still identical: `node --test tests/directory-policy.test.mjs` (the "one dispatch block" test must pass).

- [ ] **Step 4: Edit `plugin/skills/run/SKILL.md`**

a) `allowed-tools`: after the `auth-resolve.mjs` grant insert `Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/run-tag.mjs" *), `.

b) `description`: replace `Execute a single QA task end-to-end` with `Execute a single QA task or user journey end-to-end`, and `Argument is the task id (e.g. T03 or T03-customers-create).` with `Argument is the task or journey id (e.g. T03, T03-customers-create, or J01).`

c) "Gather context first" item 2 becomes:
`2. **Task file** — Glob \`QA-tests/tasks/$ARGUMENTS*.md\`; if nothing matches, Glob \`QA-tests/journeys/$ARGUMENTS*.md\`. Take the first match in sorted order. A match under \`QA-tests/journeys/\` is a journey (kind \`journey\`), otherwise a task. No match means there is no file.`

d) In `### Phase 1 — Prepare run directory`, the `run.json` `tasks` entry becomes `{ "taskId": "<id>", "taskFile": "<path>", "route": "<route>", "kind": "<task | journey>" }` (for a journey, `route` is its first route).

e) In `### Phase 2 — Dispatch the runner`, before the payload, add:
```markdown
**Run tag.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/run-tag.mjs" "<runId>" 1` (add `--attempt 2` for the retry) and keep its `runTag` and `runTagLower`. On the retry, pass the first attempt's tag in `previousRunTags`.
```
and add to the payload, after `"devUrl"`:
```json
  "runTag":   "<from run-tag.mjs>",
  "runTagLower": "<from run-tag.mjs>",
  "previousRunTags": [],
```

f) In `### Phase 3`, to the **One retry** paragraph append: ` If a journey's attempts both end without a valid result, tell the user that records tagged with those run tags may remain in the app, and list the tags.`

- [ ] **Step 5: Edit `plugin/skills/run-all/SKILL.md`**

a) `allowed-tools`: after the `catalog-diff.mjs` grant insert `Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/run-tag.mjs" *), `.

b) `description`: replace `Run end-to-end tests for some or all pages in this app.` with `Run end-to-end tests for some or all pages and user journeys in this app.`

c) Phase 0, first paragraph becomes:
`Read \`QA-tests/catalog.json\`, \`QA-tests/tasks/T*.md\` and \`QA-tests/journeys/J*.md\` to build the full universe \`[{taskId, taskFile, route, kind}]\` — \`"kind": "task"\` for page tasks, \`"kind": "journey"\` for journeys (a journey's \`route\` is its first route; its id is its file name without the extension).`

d) Filter list — replace the first two bullets and add two, so the list reads:
```markdown
- `T01,T03,J02` or `T01 T03 J02` → exactly those task and journey ids.
- `journeys` → every journey. `tasks` → every page task and no journeys.
- A route prefix (`/customers`) → every task whose catalog entry's route starts with it, and every journey whose `routes` include a route starting with it.
- `failed` → tasks and journeys whose most recent entry in `QA-tests/results/history.json` is FAIL or BLOCKED.
- `changed` → tasks whose route source is dirty per `node "${CLAUDE_PLUGIN_ROOT}/scripts/catalog-diff.mjs" --json`, and journeys whose `routes` include such a route.
```

e) Interactive question: add the row `> - [x] Journeys — <N> user journeys` directly above `> - [ ] Re-run only failing tasks from last run`, and after "Default every route to **checked**." add ` The Journeys row is checked by default too; unchecking it runs page tasks only. Journeys are included whole when checked, whichever routes are selected.`

f) Work list sentence becomes:
`Build the **work list** \`tasks = [{ taskId, taskFile, route, kind, seq, status: "pending", attempt: 0, runTags: [] }]\`, page tasks first and journeys after them; \`seq\` is the item's 1-based position in this list (it never changes during the run).`

g) Queue schema example: add `"kind": "task",            // task | journey`, `"seq": 1,` and `"runTags": [],             // one run tag per attempt` after the `"route"` line.

h) Phase 2 — replace the sentence `The loop runs until **every** task in the queue has \`status\` ∈ \`{ complete, failed-verification }\`. Hold at most \`${user_config.parallel_test_runners}\` runners in flight at any moment.` with:
```markdown
The loop runs in two waves, each until every item in it has `status` ∈ `{ complete, failed-verification }`:

- **Wave 1 — page tasks** (`kind: "task"`).
- **Wave 2 — journeys** (`kind: "journey"`), started only when Wave 1 is finished. A page task may click a delete button on any row; running journeys afterwards means that can never hit a record a journey is still using.

Within a wave, hold at most `${user_config.parallel_test_runners}` runners in flight. Journeys are safe alongside each other: each names its records with its own run tag and touches nothing else.
```
In step 1 **Pick work**, change `Collect tasks with \`status === "pending"\`.` to `Collect the current wave's items with \`status === "pending"\`.`

i) Step 2 **Mark dispatched** — add a third bullet before "Save":
`   - Run \`node "${CLAUDE_PLUGIN_ROOT}/scripts/run-tag.mjs" "<runId>" <seq> --attempt <attempt>\`, append its \`runTag\` to the item's \`runTags\`.`

j) Step 3 payload: add after `"devUrl"`:
```json
     "runTag":    "<this attempt's tag>",
     "runTagLower": "<this attempt's tag, lower-case>",
     "previousRunTags": ["<tags of this item's earlier attempts, or empty>"],
```
and change the sentence before the payload to start `Spawn each picked item's chosen runner` (keeping the rest).

k) Step 6 vision image set: append to the first bullet ` For a journey: every FAIL/BLOCKED stage's screenshot, the last stage's, and the Cleanup stage's.`

l) Phase 3 summary template: rename the heading `## Task results` to `## Results`, add a `Kind` column after `Task` (values `task` / `journey`) with one journey example row `| J01-customer-lifecycle | journey | /customers | PASS | 1 | 64s | 6 | 0 | [result](J01-customer-lifecycle/result.md) |` (update the two existing example rows with `task`), and add at the end of the template, before the closing fence:
```markdown

## Possible leftover data
- J02-order-refund — no valid result after 2 attempts; search the app for records containing QA-1216-142211-0041 or QA-1216-142211-0042
```
and below the template add: `Write the **Possible leftover data** section only when a journey ended \`failed-verification\` or never returned a valid result: its cleanup may not have run, so list its \`runTags\`. Also list, per journey, anything its result reports under \`## Leftover data\`. Omit the section when there is nothing to list.`

m) Phase 5 console summary: change the `tasks:` line to `  tasks:    <N>   journeys: <J>   pass: <X>   fail: <Y>   blocked: <Z>   verif-failed: <V>`.

n) Style rules: change `- Never modify \`QA-tests/tasks/*.md\` during a run — those are the input contract.` to `- Never modify \`QA-tests/tasks/*.md\` or \`QA-tests/journeys/*.md\` during a run — those are the input contract.`

- [ ] **Step 6: Edit `plugin/skills/verify/SKILL.md`**

a) `allowed-tools`: after the `auth-resolve.mjs` grant insert `Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/run-tag.mjs" *), `, and append `, Agent(qa-my-app:journey-author)` at the end.

b) Phase 0: after the sentence that prints the resolved scope, add: `Also list the journeys in scope: \`affectedJourneys\` from \`change-scope.mjs\`, plus any journey whose \`routes\` include a route you added from the conversation or the ticket.`

c) Phase 1: add step 3:
```markdown
3. **Journeys in scope** (skip when there are none or `${user_config.max_journeys}` is `0`): spawn `qa-my-app:journey-author` once with `"mode": "write"`, the catalog, every `QA-tests/routes/*.md` analysis, an empty `"journeys"` list, `"rewrite"` set to the in-scope journey ids, and the same `acceptanceCriteria` / `changedSummary` you gave `test-author`. Update their catalog entries with what it returns. Verify **never proposes new journeys** and never asks the journey question — new journeys come from `/qa-my-app:init`, `/qa-my-app:scan` and `/qa-my-app:sync`.
```
and change `Collect the final list of task ids to run.` to `Collect the final list of task ids and journey ids to run.`

d) Phase 2 step 3: replace `Dispatch \`qa-test-runner\` subagents in parallel batches of \`${user_config.parallel_test_runners}\`, exactly as \`/qa-my-app:run-all\` Phase 2 does` with `Dispatch runners exactly as \`/qa-my-app:run-all\` Phase 2 does — page tasks first, then journeys, in parallel batches of \`${user_config.parallel_test_runners}\` within each wave, each with its \`"runTag"\`, \`"runTagLower"\` and \`previousRunTags\` from \`run-tag.mjs\``.

e) Phase 3: after `Write \`<runRoot>/summary.md\` as \`/qa-my-app:run-all\` does` add ` (including its **Possible leftover data** section when it applies)`.

- [ ] **Step 7: Run the tests and validators**

Run: `node --test tests/*.test.mjs && claude plugin validate ./plugin/.claude-plugin/plugin.json --strict && claude plugin validate ./plugin --profile directory`
Expected: all pass.

- [ ] **Step 8: Commit**

```bash
git add plugin/skills tests/directory-policy.test.mjs
git commit -m "feat: run, run-all and verify execute journeys with run tags, two waves and leftover reporting"
```

---

### Task 8: Documentation and final verification

**Files:**
- Modify: `CHANGELOG.md`, `README.md`, `plugin/README.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/AUDIT.md` (Pass 10 only), `SECURITY.md` (if it lists scripts/agents), `site/src/content/docs/**` (commands, settings, subagents, how-it-works, generated-layout, index), `site/astro.config.mjs`
- Create: `site/src/content/docs/guides/journeys.md`
- Test: append to `tests/layout.test.mjs`

Rules: state facts only as the shipped `plugin/` files implement them; keep README, site and docs consistent; do not edit CHANGELOG entries older than `[2.0.0]` or AUDIT passes before Pass 10.

- [ ] **Step 1: Write the failing test** — append to `tests/layout.test.mjs`:

```js
test("journeys are documented wherever users and contributors look", () => {
  const read = (p) => readFileSync(join(ROOT, p), "utf8");
  assert.match(read("CHANGELOG.md"), /journey-author/);
  assert.match(read("CHANGELOG.md"), /run tag/i);
  assert.match(read("README.md"), /User journeys/);
  assert.match(read("README.md"), /max_journeys/);
  assert.match(read("plugin/README.md"), /journey/i);
  assert.match(read("AGENTS.md"), /journey-author/);
  assert.match(read("AGENTS.md"), /pink/);
  assert.match(read("docs/ARCHITECTURE.md"), /run-tag\.mjs/);
  assert.ok(existsSync(join(ROOT, "site/src/content/docs/guides/journeys.md")));
  assert.match(read("site/astro.config.mjs"), /guides\/journeys/);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/layout.test.mjs`
Expected: FAIL on the first assertion.

- [ ] **Step 3: CHANGELOG `[2.0.0]` → `### Added`** — add these bullets at the top of the existing Added list:

```markdown
- **User journeys.** A new test unit beside page tasks: a multi-page flow run in one browser session, where each stage builds on the one before — create a record, find it in the list, open it, edit it, remove it. Journey files live in `QA-tests/journeys/J<NN>-<slug>.md` and use the same result format, so the result gate, the vision spot-check, the dashboard (rows carry a **Journey** badge) and the history all cover them. Later stages reach their page by clicking, the way a user would; a missing link between two pages is reported.
- **`journey-author` agent** (`qa-my-app:journey-author`). Reads every page analysis, proposes journeys, and writes the ones you confirm. `/qa-my-app:init` and `/qa-my-app:scan` show the proposals and ask once (write all, change the list, or skip); `/qa-my-app:sync` rewrites journeys on rescanned routes and removes journeys whose route is gone; `/qa-my-app:verify` rewrites and runs the journeys a change touches.
- **Run-tagged test data.** Every record a run creates carries a fixed-length run tag such as `QA-1216-142211-0071` (new `scripts/run-tag.mjs`). Later stages assert on that exact record, and a journey's final Cleanup stage deletes only tagged records, through the app's own delete. If the app has no delete, the result lists the leftovers; if a journey never reports back, the run summary lists it under **Possible leftover data**. Page tasks name their records with the tag too.
- **Running journeys.** `/qa-my-app:run J01` runs one; `/qa-my-app:run-all` runs page tasks first and journeys after them, and accepts `journeys`, `tasks` and journey ids as filters. New setting `max_journeys` (default 8, `0` disables journeys).
```
and to `### Changed` add: `- The page analyzer records where a form goes after a successful submit and which route a table row opens, so journeys link pages reliably. The test runner's turn limit rises from 80 to 120 for journeys.`

- [ ] **Step 4: README.md**

- "At a glance" line: `6 subagents` → `7 subagents`, and update the test count to the real total from `node --test tests/*.test.mjs` (also the tests badge near the top and the count in the validation section).
- Add a `### User journeys` section after the section that explains tasks / the generated layout, covering in this order: what a journey is and why (pages vs. goals); how they are found and confirmed at init; the journey file shape in brief (stages, Depends on, Carry forward, Cleanup); run tags and cleanup (including leftovers and "Possible leftover data"); how to run them (`run J01`, `run-all` filters, two waves); limits (one role per journey; no sign-up or login journeys; Playwright only for logged-in journeys; `max_journeys`).
- Init phase table: add a row `| **4.5. User journeys** | \`qa-my-app:journey-author\` (1×) + \`AskUserQuestion\` | Proposes multi-page journeys from all page analyses, asks once, writes \`QA-tests/journeys/J*.md\`. | about a minute |`.
- Settings table: add `max_journeys`.
- Generated-layout tree: add `journeys/` with one example file, and the `journeys` catalog key.
- Subagent table: add `journey-author` (plugin scope, effort high, pink).
- Scripts mentioned anywhere as a list: add `run-tag.mjs`.

- [ ] **Step 5: plugin/README.md** — add to Commands: under `run-all`/`run`, mention journeys (`/qa-my-app:run J01`); add a short `## User journeys` section (4–6 sentences: what they are, tagged data and cleanup through the app's own delete, how to turn off with the setting). No images, no code blocks containing image paths, no `npx`.

- [ ] **Step 6: AGENTS.md**

- Component table: add row `plugin/agents/journey-author.md` — "All page analyses → multi-page journey files. Owns the journey template." — plugin subagent; add `run-tag.mjs` wherever scripts are described if listed individually.
- Hard rule 1: the allowlist list becomes `route-discoverer`, `test-author`, `journey-author`, `catalog-reconciler`, `result-reviewer`.
- Agent selection convention: add `Agent(qa-my-app:journey-author)`.
- Color table: add `| \`journey-author\` | pink |`.
- "Where to look first": add `- **Changing what a journey looks like or how one is found:** the template and discovery rules live in \`plugin/agents/journey-author.md\`; how the runner executes one is **Journey mode** in \`plugin/agents/qa-test-runner.md\`; run tags come from \`plugin/scripts/run-tag.mjs\`.`
- Don'ts: `Never write to \`QA-tests/tasks/*.md\` during a run` → also name `QA-tests/journeys/*.md`.

- [ ] **Step 7: docs/ARCHITECTURE.md and docs/AUDIT.md**

- ARCHITECTURE: add `journey-author` to the agents table, `run-tag.mjs` to the scripts table (row in the same format as its neighbours), and a short "Journeys" subsection: authoring flow, two-wave execution, run tags, cleanup/leftovers.
- AUDIT Pass 10: append one paragraph "**Feature added in the same release.**" summarising journeys and run tags and noting the directory-policy guards still pass (no hooks, no credentials; the new agent is a plugin subagent in the allowlist; the new script is run with `node` and has no `#!`). No new F-rows.

- [ ] **Step 8: Site**

- Create `site/src/content/docs/guides/journeys.md` with frontmatter `title: User journeys` and `description: Multi-page tests that follow a user's goal across pages, with run-tagged data and cleanup.`, and the same content as the README section (expanded where useful), in the site's existing style.
- `site/astro.config.mjs`: add `{ label: 'User journeys', slug: 'guides/journeys' },` to the Guides sidebar group, after the how-it-works entry.
- Update: `reference/commands.md` (run, run-all filters, init/scan/sync/verify journey behaviour), `reference/settings.md` (`max_journeys`), `reference/subagents.mdx` (journey-author; runner journey mode), `reference/architecture.md` (script + agent rows), `guides/how-it-works.md`, `guides/init.mdx` (Phase 4.5 row), `guides/generated-layout.md` (journeys folder, catalog key, Carried values / Leftover data in a journey result), `index.mdx` (one feature card or line; fix any agent/command counts).

- [ ] **Step 9: Sweep for stale counts and facts**

Run: `grep -rnE '6 subagents|six subagents|Six subagents|\b6 (plugin )?agents' README.md AGENTS.md docs/ARCHITECTURE.md site/src plugin/README.md`
Expected: no output; fix any hit to the real number (5 plugin agents + 2 project browser agents = 7).

- [ ] **Step 10: Full verification**

```bash
node --test tests/*.test.mjs
npm run check
claude plugin validate . --strict
claude plugin validate ./plugin/.claude-plugin/plugin.json --strict
claude plugin validate ./plugin --profile directory
(cd site && npm run build)
git status --short
```
Expected: all tests pass; check exits 0; three `✔ Validation passed`; the site builds; after committing, `git status --short` prints nothing.

- [ ] **Step 11: Commit**

```bash
git add -A
git commit -m "docs: document user journeys, run tags and the journey-author agent"
```
