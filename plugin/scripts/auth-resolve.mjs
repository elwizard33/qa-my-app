// Checks the per-role login map at QA-tests/.qa-catalog/auth.local.json.
// Read-only. Pure stdlib. Handles no secrets: it reports, per role, whether the
// saved Playwright login file exists and which browser-agent slug serves it.
//
// Modes:
//   --json                  summary JSON (roles, slugs, resolved, reasons)
//   --role <name> [--json]  one role (falls back to defaultRole, then authMode none)
//   --status | (default)    human-readable summary (--status kept for v1 callers)
//
// File schema (v2):
//   { "version": 2, "defaultRole": "anonymous",
//     "roles": { "anonymous": { "authMode": "none" },
//                "admin": { "authMode": "storage-state",
//                           "storageStatePath": "QA-tests/.qa-catalog/state/admin.json" } } }

import { loadAuthMap, resolveRole, summarize } from "./lib/auth-map.mjs";

const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const argv = process.argv.slice(2);
const asJson = argv.includes("--json");
const roleIdx = argv.indexOf("--role");
const roleArg = roleIdx !== -1 ? argv[roleIdx + 1] : null;

const map = loadAuthMap(cwd);
if (map.error) {
  process.stdout.write(JSON.stringify({ present: true, error: map.error }));
  process.exit(1);
}

if (roleArg) {
  const role =
    map.roles[roleArg] || map.roles[map.defaultRole] || resolveRole(cwd, roleArg, { authMode: "none" });
  if (asJson) {
    process.stdout.write(JSON.stringify(role, null, 2));
  } else {
    process.stdout.write(
      `role: ${role.role}\nauthMode: ${role.authMode}\nresolved: ${role.resolved}` +
        (role.reason ? `\nreason: ${role.reason}` : "") +
        "\n",
    );
  }
  process.exit(role.resolved ? 0 : 1);
}

const summary = summarize(map);
if (asJson) {
  process.stdout.write(JSON.stringify(summary, null, 2));
} else {
  const out = ["QA saved logins (per-role)", "=========================="];
  if (!summary.present) {
    out.push("  - no auth.local.json — protected pages need auth_mode storage-state or per-role");
  } else {
    out.push(`  source: ${summary.source}`);
    out.push(`  default role: ${summary.defaultRole}`);
    for (const n of summary.rolesConfigured) {
      const r = summary.roles[n];
      out.push(`  ${r.resolved ? "✓" : "✗"} ${n}: ${r.resolved ? r.authMode : `${r.authMode} — ${r.reason}`}`);
    }
  }
  process.stdout.write(out.join("\n") + "\n");
}
process.exit(summary.allResolved ? 0 : 1);
