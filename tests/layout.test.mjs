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
