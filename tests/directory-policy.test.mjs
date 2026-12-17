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
const TEXT_FILES = FILES.filter((f) => /\.(md|json)$/.test(f));

// Content of a browser-agent template: the code block under "## <name>" in skills/init/browser-agents.md.
function template(name) {
  const body = text(join(PLUGIN, "skills", "init", "browser-agents.md"));
  const m = body.match(new RegExp("^## " + name + "\\n[\\s\\S]*?^(`{4,})markdown\\n([\\s\\S]*?)^\\1\\n", "m"));
  assert.ok(m, "template block for " + name);
  return m[2];
}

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

describe("directory policy: no remote browser engine", () => {
  test("no stagehand or browserbase text outside the status skill", () => {
    const hits = TEXT_FILES.filter(
      (f) => rel(f) !== "skills/status/SKILL.md" && /stagehand|browserbase/i.test(text(f)),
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
    for (const a of ["qa-page-analyzer", "qa-test-runner"]) {
      assert.match(template(a), /settings\.loginState/);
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

describe("directory policy: one dispatch block", () => {
  const START = "**Pick the browser agent for each spawn.**";
  const END = "Never read a storage-state file, never print one, and never put a username or password in a payload.";
  const block = (s) => {
    const t = text(join(PLUGIN, "skills", s, "SKILL.md"));
    const a = t.indexOf(START);
    const b = t.indexOf(END, a);
    assert.ok(a !== -1 && b !== -1, `${s}: dispatch block start/end not found`);
    return t.slice(a, b + END.length);
  };

  test("the dispatch block is byte-identical in all six browser-dispatching skills", () => {
    const ref = block("init");
    for (const s of ["run", "run-all", "verify", "scan", "sync"]) assert.equal(block(s), ref, `${s} differs from init`);
  });

  test("the dispatch block points recovery at sync, not at a re-run of init", () => {
    const b = block("init");
    assert.equal(/re-run \/qa-my-app:init/.test(b), false);
    for (const id of ["DEF-needs-playwright-", "DEF-no-login-state-", "DEF-missing-role-agent-"]) assert.ok(b.includes(id), id);
    assert.match(b, /\/qa-my-app:sync/);
  });
});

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

describe("journeys: agent wiring", () => {
  const manifest = () => JSON.parse(text(join(PLUGIN, ".claude-plugin", "plugin.json")));

  test("journey-author is a registered plugin agent with no model line and no banned fields", () => {
    assert.ok(manifest().agents.includes("./agents/journey-author.md"));
    const fm = text(join(PLUGIN, "agents", "journey-author.md")).split("---")[1];
    assert.match(fm, /^name: journey-author$/m);
    assert.equal(/^model:/m.test(fm), false);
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
    const a = template("qa-page-analyzer");
    assert.match(a, /"onSuccess"/);
    assert.match(a, /"rowLink"/);
  });
});

describe("journeys: runner and task data", () => {
  const runner = () => template("qa-test-runner");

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

  test("the runner journey mode is hardened: own records only, tag checks, run tags not run ids", () => {
    const r = runner();
    assert.match(r, /select-all or bulk delete/);
    assert.match(r, /`QA-` \+ 4 digits \+ `-` \+ 6 digits \+ `-` \+ 4 digits/);
    assert.equal(r.includes("does not start with `QA-`"), false);
    assert.match(r, /never edit or delete a record you did not create/);
    assert.match(r, /verbatim/);
    assert.equal(r.includes("<runId>@"), false);
    assert.equal(r.includes("carrying the run id"), false);
    assert.match(r, /never invent one/);
  });

  test("the task template names created records with the run tag", () => {
    const a = text(join(PLUGIN, "agents", "test-author.md"));
    assert.match(a, /\{runTag\}/);
    assert.equal(a.includes("{runId}"), false);
  });

  test("journey-author prompt states the rewrite, numbering, skipped and cleanup rules", () => {
    const j = text(join(PLUGIN, "agents", "journey-author.md"));
    assert.match(j, /never reuse a number/i);
    assert.match(j, /"skipped"/);
    assert.match(j, /### TC-<last>: Cleanup\n- Route: .*open directly/);
    assert.match(j, /Leftover data.*then.*Acceptance criteria/s);
  });
});

describe("journeys: authoring skills", () => {
  const skill = (s) => text(join(PLUGIN, "skills", s, "SKILL.md"));

  test("init, scan and sync spawn journey-author and honour max_journeys", () => {
    for (const s of ["init", "sync"]) assert.match(skill(s), /qa-my-app:journey-author/, s);
    assert.match(skill("scan"), /Phase 4\.5 in full/);
    for (const s of ["init", "scan", "sync"]) {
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

  test("scan and sync can ask the journey question", () => {
    assert.match(skill("scan"), /propose, ask once, write, record/);
    assert.match(skill("sync"), /AskUserQuestion/);
  });

  test("sync runs journeys after the catalog patch and respects the cap", () => {
    const s = skill("sync");
    const patch = s.indexOf("Update `QA-tests/catalog.json` in place");
    const journeys = s.indexOf("### Phase 3.5");
    assert.ok(patch > -1 && journeys > patch);
    assert.match(s, /minus the number of journeys/i);
  });

  test("scan clears old journeys", () => {
    assert.match(skill("scan"), /restarts at J01/);
  });
});

describe("journeys: running skills", () => {
  const skill = (s) => text(join(PLUGIN, "skills", s, "SKILL.md"));

  test("run, run-all and verify can compute run tags and pass them to the runner", () => {
    for (const s of ["run", "run-all", "verify"]) {
      assert.match(skill(s), /skills\/run\/run-tag\.md/, s);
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
    assert.match(v, /qa-my-app:journey-author/);
  });

  test("the dispatch block covers journeys", () => {
    assert.match(skill("run"), /For a task or journey: its `Required role` field/);
  });

  test("run-all loop is wave-aware and caps the work list", () => {
    assert.match(skill("run-all"), /empty Wave 1 counts as finished/);
    assert.match(skill("run-all"), /more than 999 items/);
  });

  test("verify disables journeys when max_journeys is 0", () => {
    assert.match(skill("verify"), /max_journeys.*`0`[\s\S]{0,200}only task ids/);
  });

  test("run retry uses a fresh run tag", () => {
    assert.match(skill("run"), /previousRunTags.*attempt-1 tag/s);
  });
});

describe("journeys: final review fixes", () => {
  const skill = (s) => text(join(PLUGIN, "skills", s, "SKILL.md"));
  const agent = (a) => (/^qa-/.test(a) ? template(a) : text(join(PLUGIN, "agents", `${a}.md`)));

  test("the spot-check contract exempts dependency-BLOCKED journey stages from image evidence", () => {
    const c = agent("result-reviewer");
    assert.match(c, /\| Kind \| journey \|/);
    assert.match(c, /depends on TC-NN/);
    assert.match(c, /never a mismatch/);
    assert.match(c, /Blocked before any TC/);
    for (const s of ["run", "run-all", "verify"]) assert.match(skill(s), /depends on TC-NN/, s);
  });

  test("verify builds a seq-numbered work list and a task queue", () => {
    const v = skill("verify");
    assert.match(v, /\{ taskId, taskFile, route, kind, seq, status, attempt, runTags: \[\] \}/);
    assert.match(v, /task-queue\.json/);
    assert.match(v, /skills\/run\/run-tag\.md/);
    assert.match(v, /affectedJourneys` is non-empty/);
  });

  test("sync appends proposals and offers journeys once to catalogs without a journeys key", () => {
    const s = skill("sync");
    assert.match(s, /append/i);
    assert.match(s, /no `journeys` key/);
    assert.match(s, /"journeys": \[\]/);
    assert.match(s, /"focusRoutes"/);
    assert.match(skill("init"), /sync appends/i);
  });

  test("the runner matches runTagLower, substitutes {runId}, and synthesizes data only for page tasks", () => {
    const r = agent("qa-test-runner");
    assert.match(r, /contains the exact `runTag` or `runTagLower`/);
    assert.match(r, /\{runId\}/);
    assert.match(r, /page tasks only/);
  });

  test("journey-author declares memory, keeps the tag on edits, and honours focusRoutes and userJourneys", () => {
    const j = agent("journey-author");
    assert.match(j.split("---")[1], /^memory: project$/m);
    assert.match(j, /"focusRoutes"/);
    assert.match(j, /keeps `\{runTag\}` in its identifying field/);
    assert.match(j, /propose only for the `userJourneys` items/);
  });

  test("run-all and run take journeys from the catalog, and max_journeys 0 turns them off", () => {
    const r = skill("run-all");
    assert.match(r, /catalog\.journeys/);
    assert.match(r, /no catalog entry is never run/);
    assert.match(r, /Omit the Journeys row/);
    assert.match(skill("run"), /catalog\.journeys/);
    assert.match(skill("run"), /failed-verification/);
    const desc = JSON.parse(text(join(PLUGIN, ".claude-plugin", "plugin.json"))).userConfig.max_journeys.description;
    assert.match(desc, /not proposed, rewritten or run/);
  });

  test("the changelog migration tells existing projects how to get journeys", () => {
    assert.match(readFileSync(join(ROOT, "CHANGELOG.md"), "utf8"), /it proposes them once/);
  });
});

describe("journeys: re-review residual fixes", () => {
  const skill = (s) => text(join(PLUGIN, "skills", s, "SKILL.md"));
  const agent = (a) => (/^qa-/.test(a) ? template(a) : text(join(PLUGIN, "agents", `${a}.md`)));

  test("the journey question is asked once: an empty journeys array records a run with nothing written", () => {
    const i = skill("init");
    assert.match(i, /record `"journeys": \[\]`/);
    assert.match(i, /Omit the key only when this phase is skipped because `\$\{user_config\.max_journeys\}` is `0`/);
    assert.equal(i.includes("absent or empty when journeys are disabled or none were found"), false);
    assert.match(skill("sync"), /key is still missing/);
  });

  test("unattempted journey stages need no vision evidence and Cleanup only counts when attempted", () => {
    const c = agent("result-reviewer");
    assert.match(c, /when the file has a Cleanup stage and it was attempted/);
    assert.match(c, /missing Run data/);
    for (const s of ["run", "run-all", "verify"]) assert.match(skill(s), /not attempted/, s);
  });

  test("user additions are never filtered by focusRoutes", () => {
    assert.match(skill("init"), /omit `focusRoutes`/);
    assert.match(agent("journey-author"), /never filtered by `focusRoutes`/);
  });

  test("the runner checks that runTagLower is runTag in lower case", () => {
    assert.match(agent("qa-test-runner"), /`runTagLower` is not `runTag` in lower case/);
  });

  test("verify shows the max journeys setting", () => {
    assert.match(skill("verify"), /\| Max user journeys \| `\$\{user_config\.max_journeys\}` \|/);
  });
});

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

describe("directory policy: dispatch block wiring", () => {
  for (const skill of ["init", "run", "run-all", "verify", "scan", "sync"]) {
    test(`${skill} can read the procedures and points at both`, () => {
      const body = text(join(PLUGIN, "skills", skill, "SKILL.md"));
      const line = body.split("\n").find((l) => l.startsWith("allowed-tools:")) || "";
      for (const tool of ["Read", "Grep", "Glob"]) {
        assert.ok(new RegExp(`(^|[ ,:])${tool}(,|$)`).test(line), `${skill} allowed-tools lacks ${tool}`);
      }
      for (const p of ["skills/init/login-map.md", "skills/run/result-check.md"]) {
        assert.ok(body.includes("${CLAUDE_PLUGIN_ROOT}/" + p), `${skill} does not reference ${p}`);
        assert.ok(existsSync(join(PLUGIN, p)), `${p} missing`);
      }
    });
  }
});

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
    const hits = TEXT_FILES.filter((f) => /process\.env|\.mjs\b|model: inherit|templates\/report/.test(text(f)));
    assert.deepEqual(hits.map(rel), []);
  });
});

describe("directory policy: references and manifests", () => {
  const MD = FILES.filter((f) => f.endsWith(".md"));
  test("every CLAUDE_PLUGIN_ROOT path in plugin Markdown resolves to a file", () => {
    const missing = [];
    for (const f of MD) {
      for (const m of text(f).matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([A-Za-z0-9_./-]+)/g)) {
        const p = m[1].replace(/[.,;:)]+$/, "");
        if (!existsSync(join(PLUGIN, p)) || !statSync(join(PLUGIN, p)).isFile()) missing.push(`${rel(f)} -> ${p}`);
      }
    }
    assert.deepEqual(missing, []);
  });
  test("procedure files and browser-agents.md carry no frontmatter", () => {
    const procedures = [
      "skills/init/detect-stack.md", "skills/init/login-map.md", "skills/init/browser-agents.md",
      "skills/run/result-check.md", "skills/run/run-records.md", "skills/run/run-tag.md",
      "skills/sync/drift.md", "skills/verify/change-scope.md",
    ];
    for (const p of procedures) {
      assert.ok(existsSync(join(PLUGIN, p)), p);
      assert.ok(!text(join(PLUGIN, p)).startsWith("---"), `${p} starts with ---`);
    }
  });
  test("plugin.json uses only known keys and no sensitive option", () => {
    const manifest = JSON.parse(text(join(PLUGIN, ".claude-plugin/plugin.json")));
    const TOP = ["$schema", "name", "displayName", "description", "version", "author", "homepage", "repository", "license", "keywords", "agents", "userConfig"];
    const ENTRY = ["type", "title", "description", "default", "min", "max", "multiple", "required", "options", "sensitive"];
    for (const k of Object.keys(manifest)) assert.ok(TOP.includes(k), `top-level key ${k}`);
    for (const [name, entry] of Object.entries(manifest.userConfig ?? {})) {
      for (const k of Object.keys(entry)) assert.ok(ENTRY.includes(k), `userConfig.${name}.${k}`);
      assert.notEqual(entry.sensitive, true, `userConfig.${name} is sensitive`);
    }
  });
  test("no plugin Markdown tells Claude to run mkdir -p", () => {
    assert.deepEqual(MD.filter((f) => text(f).includes("mkdir -p")).map(rel), []);
  });
});
