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
