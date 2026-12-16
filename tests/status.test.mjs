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

  test("status warns when the login map is invalid JSON", () => {
    const p = project();
    p.file(AUTH, "{ not valid json");
    const { json } = runJson("status.mjs", ["--json"], { cwd: p.dir });
    assert.equal(json.warnings.length, 1);
    assert.match(json.warnings[0], /Invalid JSON/);
    p.cleanup();
  });
});
