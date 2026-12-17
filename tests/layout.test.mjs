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
    "LICENSE.md",
  ]) {
    assert.ok(existsSync(join(ROOT, "plugin", p)), `missing plugin/${p}`);
  }
  for (const p of ["agents", "skills", "scripts", "templates", ".claude-plugin/plugin.json"]) {
    assert.equal(existsSync(join(ROOT, p)), false, `${p} must not remain at the repo root`);
  }
  for (const p of ["scripts", "templates", "hooks", "bin"]) {
    assert.equal(existsSync(join(ROOT, "plugin", p)), false, `plugin/${p} must not exist`);
  }
  const mp = JSON.parse(readFileSync(join(ROOT, ".claude-plugin", "marketplace.json"), "utf8"));
  assert.equal(mp.plugins[0].source, "./plugin");
});

test("versions agree at 2.1.0 and CI runs the directory profile", () => {
  const plugin = JSON.parse(readFileSync(join(ROOT, "plugin", ".claude-plugin", "plugin.json"), "utf8"));
  const mp = JSON.parse(readFileSync(join(ROOT, ".claude-plugin", "marketplace.json"), "utf8"));
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.equal(plugin.version, "2.1.0");
  assert.equal(mp.version, "2.1.0");
  assert.equal(pkg.version, "2.1.0");
  const ci = readFileSync(join(ROOT, ".github", "workflows", "validate.yml"), "utf8");
  assert.match(ci, /plugin validate \.\/plugin --profile directory/);
  const changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
  assert.match(changelog, /## \[2\.0\.0\]/);
  assert.match(changelog, /### Migration/);
});

test("the 2.1.0 release is documented", () => {
  const changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
  const start = changelog.indexOf("## [2.1.0]");
  assert.ok(start >= 0, "CHANGELOG has a 2.1.0 heading");
  const end = changelog.indexOf("## [2.0.0]");
  assert.ok(end > start, "2.1.0 sits above 2.0.0");
  const entry = changelog.slice(start, end);
  for (const heading of ["### Removed", "### Changed", "### Added", "### Migration"]) {
    assert.ok(entry.includes(heading), `2.1.0 entry has ${heading}`);
  }
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  assert.match(readme, /badge\/version-2\.1\.0-blue/);
});

test("journeys are documented wherever users and contributors look", () => {
  const read = (p) => readFileSync(join(ROOT, p), "utf8");
  assert.match(read("CHANGELOG.md"), /journey-author/);
  assert.match(read("CHANGELOG.md"), /run tag/i);
  assert.match(read("README.md"), /User journeys/);
  assert.match(read("README.md"), /max_journeys/);
  assert.match(read("plugin/README.md"), /journey/i);
  assert.match(read("AGENTS.md"), /journey-author/);
  assert.match(read("AGENTS.md"), /pink/);
  assert.match(read("docs/ARCHITECTURE.md"), /run-tag\.md/);
  assert.ok(existsSync(join(ROOT, "site/src/content/docs/guides/journeys.md")));
  assert.match(read("site/astro.config.mjs"), /guides\/journeys/);
});
