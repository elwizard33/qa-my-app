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

  test("non-object role entries are unresolved, not a crash", () => {
    const p = project();
    p.json(AUTH, { version: 2, roles: { a: "x" } });
    const r = run("auth-resolve.mjs", ["--json"], { cwd: p.dir });
    assert.equal(r.status, 1);
    const json = JSON.parse(r.stdout);
    assert.equal(json.roles.a.resolved, false);
    assert.match(json.roles.a.reason, /must be an object/);
    p.cleanup();
  });
});
