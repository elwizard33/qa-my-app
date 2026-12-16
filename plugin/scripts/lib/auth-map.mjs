// Per-role login map for QA My App v2. Pure stdlib.
// v2 never handles passwords: each protected role points at a Playwright
// storageState file the user captured by logging in themselves. The browser
// agent's own Playwright MCP process loads that file (--storage-state). This
// module only checks that the file exists -- it never opens, parses or prints it,
// and it never reads credentials from the environment.

import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export const AUTH_FILE_REL = "QA-tests/.qa-catalog/auth.local.json";
export const PASSWORD_REMOVED =
  "password login removed in v2 — capture a storageState file for this role";

export function roleSlug(name) {
  const slug = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "role";
}

export function resolveRole(cwd, name, def) {
  const notObject = def !== undefined && (def === null || typeof def !== "object" || Array.isArray(def));
  const authMode = (!notObject && def && def.authMode) || "none";
  const storageStatePath = !notObject && typeof def?.storageStatePath === "string" ? def.storageStatePath : "";
  const base = { role: name, slug: roleSlug(name), authMode, storageStatePath };
  const fail = (reason) => ({ ...base, resolved: false, reason });

  if (notObject) return fail("role definition must be an object");
  if (def && ("password" in def || "username" in def || authMode === "shared-credentials")) {
    return fail(PASSWORD_REMOVED);
  }
  if (authMode === "none") return { ...base, resolved: true, reason: "" };
  if (authMode !== "storage-state") {
    return fail(`unknown authMode "${authMode}" (expected none or storage-state)`);
  }
  if (!storageStatePath) return fail("storageStatePath is empty");
  const abs = isAbsolute(storageStatePath) ? storageStatePath : join(cwd, storageStatePath);
  let isFile = false;
  try {
    isFile = statSync(abs).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile) {
    return fail(`storageState file not found: ${storageStatePath} (v2 resolves paths from the project root)`);
  }
  return { ...base, resolved: true, reason: "" };
}

export function loadAuthMap(cwd) {
  const file = join(cwd, AUTH_FILE_REL);
  const empty = { present: false, source: null, defaultRole: "anonymous", roles: {} };
  if (!existsSync(file)) return empty;
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    return { ...empty, present: true, source: AUTH_FILE_REL, error: `Invalid JSON in ${AUTH_FILE_REL}: ${e.message}` };
  }
  const defs = raw && raw.roles && typeof raw.roles === "object" ? raw.roles : {};
  const roles = {};
  const slugOwner = {};
  for (const [name, def] of Object.entries(defs)) {
    let status = resolveRole(cwd, name, def);
    const owner = slugOwner[status.slug];
    if (owner !== undefined) {
      status = { ...status, resolved: false, reason: `role name gives the same agent name as role "${owner}" — rename one` };
    } else {
      slugOwner[status.slug] = name;
    }
    roles[name] = status;
  }
  return { present: true, source: AUTH_FILE_REL, defaultRole: raw.defaultRole || "anonymous", roles };
}

export function summarize(map) {
  const names = Object.keys(map.roles);
  const rolesResolved = names.filter((n) => map.roles[n].resolved);
  return { ...map, rolesConfigured: names, rolesResolved, allResolved: rolesResolved.length === names.length };
}
