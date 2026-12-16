// Reports a one-shot health + inventory snapshot for the QA catalog in this project.
// Read-only. Reused by /qa-my-app:status. Pure stdlib — no dependencies.
//
// Modes:
//   (default)   human-readable status block (OpenWolf-style ✓ receipt)
//   --json      machine-readable status object to stdout
//
// Surfaces: browser-agent presence, catalog inventory (routes/tasks/auth),
// configured issue-tracker integrations, and the most recent run's totals.
// Drift detection is intentionally left to catalog-diff.mjs so the two scripts
// stay single-purpose.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadAuthMap, summarize } from "./lib/auth-map.mjs";

const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const flags = new Set(process.argv.slice(2));

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

const agentPaths = {
  "qa-page-analyzer": join(cwd, ".claude", "agents", "qa-page-analyzer.md"),
  "qa-test-runner": join(cwd, ".claude", "agents", "qa-test-runner.md"),
};
const agents = Object.fromEntries(
  Object.entries(agentPaths).map(([name, p]) => [name, existsSync(p)]),
);

const catalogPath = join(cwd, "QA-tests", "catalog.json");
const catalog = readJson(catalogPath);

let catalogInfo = null;
if (catalog) {
  const routes = Array.isArray(catalog.routes) ? catalog.routes : [];
  const isRoleRestricted = (r) =>
    Array.isArray(r.rolesAllowed) &&
    r.rolesAllowed.some((role) => role && role.toLowerCase() !== "anonymous");
  catalogInfo = {
    version: catalog.version ?? null,
    framework: catalog.framework ?? null,
    devUrl: catalog.devUrl ?? null,
    generatedAt: catalog.generatedAt ?? null,
    routes: routes.length,
    protected: routes.filter((r) => r.requiresAuth).length,
    roleRestricted: routes.filter(isRoleRestricted).length,
    tasks: routes.reduce(
      (a, r) => a + (Array.isArray(r.tasks) ? r.tasks.length : 0),
      0,
    ),
    journeys: Array.isArray(catalog.journeys)
      ? catalog.journeys.filter((j) => j && typeof j === "object").length
      : 0,
    journeysWithData: Array.isArray(catalog.journeys)
      ? catalog.journeys.filter((j) => j && typeof j === "object" && j.createsData).length
      : 0,
    integrations: catalog.integrations ?? {},
  };
}

// Per-role saved-login health. v2 handles no secrets: lib/auth-map.mjs only
// checks that each role's storageState file exists.
const authMap = loadAuthMap(cwd);
let credentials = null;
// Agent files that must load a saved login (--storage-state) for their role.
const needsStorageState = new Set();
if (authMap.present && !authMap.error) {
  const s = summarize(authMap);
  credentials = {
    present: true,
    source: s.source,
    defaultRole: s.defaultRole,
    rolesConfigured: s.rolesConfigured,
    rolesResolved: s.rolesResolved,
    roles: Object.fromEntries(
      Object.entries(s.roles).map(([n, r]) => [n, { authMode: r.authMode, slug: r.slug, resolved: r.resolved, reason: r.reason }]),
    ),
  };
  for (const r of Object.values(s.roles)) {
    if (r.authMode !== "storage-state") continue;
    for (const base of ["qa-page-analyzer", "qa-test-runner"]) {
      const name = `${base}-${r.slug}`;
      agents[name] = existsSync(join(cwd, ".claude", "agents", `${name}.md`));
      needsStorageState.add(`${name}.md`);
    }
  }
}

// True only when the agent's frontmatter has an mcpServers `args:` entry with the
// quoted "--storage-state" flag. The v2 templates mention --storage-state in their
// body prose, so a whole-file match would pass for an agent that loads no login.
function loadsSavedLogin(body) {
  const fm = body.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return !!fm && /^\s*args:.*"--storage-state"/m.test(fm[1]);
}

const RECOVER = "run /qa-my-app:sync (or /qa-my-app:init in a project without QA-tests/ yet)";

// One warning per agent file, most serious first:
//   v1.1.3 could write a real Browserbase key into these files (v2 removed that engine);
//   a v1 browser agent predates saved logins (it never reads settings.loginState);
//   a storage-state role's agent that does not start Playwright with --storage-state.
const warnings = [];
if (authMap.error) warnings.push(`${authMap.error} — fix the file; saved logins cannot be checked`);
const agentsDir = join(cwd, ".claude", "agents");
if (existsSync(agentsDir)) {
  for (const name of readdirSync(agentsDir).sort()) {
    if (!/^qa-.*\.md$/.test(name)) continue;
    let body = "";
    try {
      body = readFileSync(join(agentsDir, name), "utf8");
    } catch {
      continue;
    }
    const file = `.claude/agents/${name}`;
    if (/browserbase/i.test(body)) {
      warnings.push(
        `${file} still has a Browserbase server block — delete the file, run /qa-my-app:sync, and rotate your Browserbase API key (v1.1.3 may have written it there)`,
      );
    } else if (/^(qa-page-analyzer|qa-test-runner)(-.+)?\.md$/.test(name) && !body.includes("loginState")) {
      warnings.push(`${file} is a v1 browser agent — delete it and run /qa-my-app:sync`);
    } else if (needsStorageState.has(name) && !loadsSavedLogin(body)) {
      warnings.push(`${file} does not load a saved login — delete it and run /qa-my-app:sync`);
    }
  }
}

const historyPath = join(cwd, "QA-tests", "results", "history.json");
const history = readJson(historyPath);
let lastRun = null;
if (history && Array.isArray(history.runs) && history.runs.length > 0) {
  const run = history.runs[history.runs.length - 1];
  lastRun = {
    runId: run.runId ?? null,
    finishedAt: run.finishedAt ?? null,
    totals: run.totals ?? null,
  };
}

const status = {
  project: cwd,
  agents,
  catalog: catalogInfo,
  credentials,
  lastRun,
  warnings,
};

if (flags.has("--json")) {
  process.stdout.write(JSON.stringify(status, null, 2));
  process.exit(0);
}

const tick = (ok) => (ok ? "✓" : "✗");
const out = [];
out.push("QA Catalog Status");
out.push("=================");
out.push("");

out.push("  Browser agents (.claude/agents/):");
for (const [name, present] of Object.entries(agents)) {
  out.push(`  ${tick(present)} ${name}.md${present ? "" : `  — ${RECOVER}`}`);
}
out.push("");
for (const w of warnings) out.push(`  ⚠ ${w}`);
if (warnings.length) out.push("");

if (!catalogInfo) {
  out.push("  Catalog:");
  out.push("  ✗ QA-tests/catalog.json missing — run /qa-my-app:init to bootstrap");
} else {
  out.push(`  Catalog (v${catalogInfo.version ?? "?"}):`);
  out.push(`  ✓ framework: ${catalogInfo.framework ?? "unknown"}`);
  out.push(`  ✓ dev URL: ${catalogInfo.devUrl ?? "—"}`);
  out.push(
    `  ✓ ${catalogInfo.routes} route(s) (${catalogInfo.protected} protected, ${catalogInfo.roleRestricted} role-restricted)`,
  );
  out.push(`  ✓ ${catalogInfo.tasks} task(s) authored`);
  if (catalogInfo.journeys > 0) {
    out.push(`  ✓ ${catalogInfo.journeys} journey(s) (${catalogInfo.journeysWithData} create and clean up data)`);
  }
  if (catalogInfo.generatedAt) out.push(`    generated: ${catalogInfo.generatedAt}`);
}
out.push("");

const integrations = catalogInfo?.integrations ?? {};
if (Object.keys(integrations).length > 0) {
  out.push("  Issue trackers:");
  for (const [name, cfg] of Object.entries(integrations)) {
    const enabled = !!cfg?.enabled;
    out.push(`  ${enabled ? "✓" : "-"} ${name}${enabled ? ` (${cfg.mcpServer ?? "connected"})` : " (disabled)"}`);
  }
  out.push("");
}

if (credentials) {
  out.push("  Saved logins (QA-tests/.qa-catalog/auth.local.json):");
  for (const [name, r] of Object.entries(credentials.roles)) {
    const detail = r.resolved ? r.authMode : `${r.authMode} — ${r.reason}`;
    out.push(`  ${tick(r.resolved)} ${name}: ${detail}`);
  }
  out.push("");
}

out.push("  Last run:");
if (!lastRun) {
  out.push("  - none yet — run /qa-my-app:run-all or /qa-my-app:run <task>");
} else {
  const t = lastRun.totals ?? {};
  out.push(
    `  ✓ ${lastRun.runId ?? "?"} — ${t.pass ?? 0} pass / ${t.fail ?? 0} fail / ${t.blocked ?? 0} blocked (${t.tasks ?? 0} tasks)`,
  );
  if (lastRun.finishedAt) out.push(`    finished: ${lastRun.finishedAt}`);
}

process.stdout.write(out.join("\n") + "\n");
