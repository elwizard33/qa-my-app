import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { project, run, runJson, SCRIPTS } from "./helpers.mjs";

const AUTH = "QA-tests/.qa-catalog/auth.local.json";

// The runner template now lives in a code block of skills/init/browser-agents.md.
function runnerTemplate() {
  const body = readFileSync(join(SCRIPTS, "..", "skills", "init", "browser-agents.md"), "utf8");
  const m = body.match(/^## qa-test-runner\n[\s\S]*?^(`{4,})markdown\n([\s\S]*?)^\1\n/m);
  if (!m) throw new Error("qa-test-runner template block not found");
  return m[2];
}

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

  test("status flags a v1 browser agent (no loginState) and points to sync", () => {
    const p = project();
    p.file(".claude/agents/qa-page-analyzer.md", "---\nname: qa-page-analyzer\n---\nv1 body\n");
    p.file(".claude/agents/qa-test-runner.md", "---\nname: qa-test-runner\n---\nreads settings.loginState\n");
    p.file(".claude/agents/qa-custom-helper.md", "---\nname: qa-custom-helper\n---\nnot a browser agent\n");
    const { json } = runJson("status.mjs", ["--json"], { cwd: p.dir });
    assert.deepEqual(json.warnings, [
      ".claude/agents/qa-page-analyzer.md is a v1 browser agent — delete it and run /qa-my-app:sync",
    ]);
    p.cleanup();
  });

  test("status flags a storage-state role agent that does not load its saved login", () => {
    const p = project();
    p.json(AUTH, {
      version: 2,
      roles: { admin: { authMode: "storage-state", storageStatePath: "QA-tests/.qa-catalog/state/admin.json" } },
    });
    const withLogin =
      '---\nmcpServers:\n  - playwright:\n      args: ["-y", "@playwright/mcp@0.0.78", "--isolated", "--storage-state", "QA-tests/.qa-catalog/state/admin.json"]\n---\nsettings.loginState\n';
    p.file(".claude/agents/qa-page-analyzer-admin.md", withLogin);
    p.file(".claude/agents/qa-test-runner-admin.md", "---\nname: qa-test-runner-admin\n---\nsettings.loginState\n");
    const { json } = runJson("status.mjs", ["--json"], { cwd: p.dir });
    assert.deepEqual(json.warnings, [
      ".claude/agents/qa-test-runner-admin.md does not load a saved login — delete it and run /qa-my-app:sync",
    ]);
    p.cleanup();
  });

  test("the real runner template (prose mentions --storage-state, args do not) is flagged for a storage-state role", () => {
    const p = project();
    p.json(AUTH, {
      version: 2,
      roles: { admin: { authMode: "storage-state", storageStatePath: "QA-tests/.qa-catalog/state/admin.json" } },
    });
    const tpl = runnerTemplate();
    assert.match(tpl, /--storage-state/, "template prose should mention the flag");
    p.file(".claude/agents/qa-test-runner-admin.md", tpl.replace(/^name: qa-test-runner$/m, "name: qa-test-runner-admin"));
    const { json } = runJson("status.mjs", ["--json"], { cwd: p.dir });
    assert.deepEqual(json.warnings, [
      ".claude/agents/qa-test-runner-admin.md does not load a saved login — delete it and run /qa-my-app:sync",
    ]);
    p.cleanup();
  });

  test("the real runner template with --storage-state in its args is not flagged", () => {
    const p = project();
    p.json(AUTH, {
      version: 2,
      roles: { admin: { authMode: "storage-state", storageStatePath: "QA-tests/.qa-catalog/state/admin.json" } },
    });
    const tpl = runnerTemplate()
      .replace(/^name: qa-test-runner$/m, "name: qa-test-runner-admin")
      .replace(
        /^(\s*)args: \["-y", "@playwright\/mcp@0\.0\.78"\]$/m,
        '$1args: ["-y", "@playwright/mcp@0.0.78", "--isolated", "--storage-state", "QA-tests/.qa-catalog/state/admin.json"]',
      );
    assert.match(tpl, /"--isolated", "--storage-state"/);
    p.file(".claude/agents/qa-test-runner-admin.md", tpl);
    const { json } = runJson("status.mjs", ["--json"], { cwd: p.dir });
    assert.deepEqual(json.warnings, []);
    p.cleanup();
  });

  test("status points missing agents to sync, with init only for a fresh project", () => {
    const p = project();
    const human = run("status.mjs", [], { cwd: p.dir });
    assert.match(human.stdout, /✗ qa-test-runner\.md {2}— run \/qa-my-app:sync \(or \/qa-my-app:init in a project without QA-tests\/ yet\)/);
    p.cleanup();
  });

  test("status warns when the login map is invalid JSON", () => {
    const p = project();
    p.file(AUTH, "{ not valid json");
    const { json } = runJson("status.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.warnings.length, 1);
    assert.match(json.warnings[0], /Invalid JSON/);
    p.cleanup();
  });

  test("counts journeys, and omits the line when there are none", () => {
    const p = project();
    const base = { version: 3, framework: "next", routes: [{ path: "/", tasks: ["T01-home"] }] };
    p.json("QA-tests/catalog.json", {
      ...base,
      journeys: [
        { id: "J01-a", routes: ["/"], sourceFiles: [], createsData: true },
        { id: "J02-b", routes: ["/"], sourceFiles: [], createsData: false },
        null,
      ],
    });
    const { json } = runJson("status.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.catalog.journeys, 2);
    assert.equal(json.catalog.journeysWithData, 1);
    assert.match(run("status.mjs", [], { cwd: p.dir }).stdout, /✓ 2 journey\(s\) \(1 create data\)/);

    p.json("QA-tests/catalog.json", base);
    assert.equal(runJson("status.mjs", ["--json"], { cwd: p.dir }).json.catalog.journeys, 0);
    assert.equal(/journey\(s\)/.test(run("status.mjs", [], { cwd: p.dir }).stdout), false);
    p.cleanup();
  });
});
