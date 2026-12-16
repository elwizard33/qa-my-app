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
      [RUN, "1", "--attempt=2"],
      [RUN, "1", "extra"],
      [RUN, "1", "--bogus"],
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
