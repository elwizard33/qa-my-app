# Resolve the per-role login map

QA My App never logs in and never handles a password. A protected role's browser starts already signed in from a Playwright storage-state file the user captured themselves. This procedure reads the role map `QA-tests/.qa-catalog/auth.local.json`, checks that each role's saved login file exists, and reports which browser-agent name (`slug`) serves each role.

Never read or open a storage-state file, and never print its contents. Existence is checked with Glob on its path, nothing more. Never read credentials from anywhere.

## Inputs

- The file `QA-tests/.qa-catalog/auth.local.json`. Its shape:
  ```json
  { "version": 2, "defaultRole": "anonymous",
    "roles": { "anonymous": { "authMode": "none" },
               "admin": { "authMode": "storage-state", "storageStatePath": "QA-tests/.qa-catalog/state/admin.json" } } }
  ```
- Optional: a role name, when the caller wants one role (see "One role" below).
- Which output the caller wants: the JSON, the human listing, or both.

## Steps

1. Glob `QA-tests/.qa-catalog/auth.local.json`. If it does not exist, the map is `present: false`, `source: null`, `defaultRole: "anonymous"`, `roles: {}`; go to step 8.
2. Read it. If it is not valid JSON, the output is `{"present":true,"error":"Invalid JSON in QA-tests/.qa-catalog/auth.local.json: <what is wrong>"}`; stop and report that error. The error result has no `roles`, so a dispatch that looks a role up in it finds no entry and spawns the plain browser agent with `loginState` `"none"` (the run skills do not block on it); init and status show the error text to the user.
3. `defaultRole` is the file's `defaultRole`, or `"anonymous"` when it is missing or empty. The role definitions are the file's `roles` object; if `roles` is missing or is not an object, there are none.
4. For each role name, in the file's order, work out its **slug**: lowercase the name, replace every run of characters other than a-z and 0-9 with a single `-`, strip leading and trailing `-`; if nothing is left, the slug is `role`. Examples: `Admin` gives `admin`, `Org Owner` gives `org-owner`.
5. Resolve each role. Its `authMode` is the definition's `authMode`, or `"none"` when the definition's `authMode` is missing or empty (or the definition is not an object). Its `storageStatePath` is the definition's `storageStatePath` when that is a string, else `""`. Start the role entry as `{ "role": <name>, "slug": <slug>, "authMode": <authMode>, "storageStatePath": <path> }`, then decide `resolved` and `reason` with the first rule that matches:
   1. The definition is not an object (`null`, a string, a number, an array) → `resolved: false`, reason `role definition must be an object`.
   2. The definition has a `password` key or a `username` key at all, or its `authMode` is the retired shared-login mode (the word `shared`, a hyphen, then `credentials`) → `resolved: false`, reason `password login removed in v2 — capture a storageState file for this role`.
   3. `authMode` is `none` → `resolved: true`, reason `""`.
   4. `authMode` is anything other than `storage-state` → `resolved: false`, reason `unknown authMode "<authMode>" (expected none or storage-state)`.
   5. `storageStatePath` is empty → `resolved: false`, reason `storageStatePath is empty`.
   6. Otherwise check that the file exists, with Glob only (never Read it). Glob treats `[ ] { } ( ) * ?` as pattern syntax, so first look at the path (an absolute path as written; a relative path from the project root):
      - It contains none of those characters → Glob the path itself; found means it exists.
      - Only the file NAME (last segment) contains one of them → Glob `<parent directory>/*` and look for an entry whose name matches the file name exactly; that means it exists.
      - A DIRECTORY part of the path contains one of them → `resolved: false`, reason `storageState path contains characters that cannot be checked: <storageStatePath>`.
      Exists → `resolved: true`, reason `""`. Not found → `resolved: false`, reason `storageState file not found: <storageStatePath> (v2 resolves paths from the project root)`.
6. **Slug collisions.** Go through the roles in order, remembering which role first claimed each slug. When a role's slug was already claimed by an earlier role, set that role to `resolved: false` with reason `role name gives the same agent name as role "<earlier role name>" — rename one`, whatever step 5 decided. The earlier role keeps its own result.
7. Build the summary: `rolesConfigured` is the role names in order; `rolesResolved` is those with `resolved: true`; `allResolved` is true when every configured role is resolved (also true when there are none).
8. Write out the outputs below. For a missing map the summary is `{ "present": false, "source": null, "defaultRole": "anonymous", "roles": {}, "rolesConfigured": [], "rolesResolved": [], "allResolved": true }`.

### One role

When the caller names a role: use that role's entry if the map has it; otherwise the entry of `defaultRole` if the map has that; otherwise resolve the name as a role whose definition is `{ "authMode": "none" }` (its slug from step 4, `resolved: true`). Return that single entry. Show it as three lines `role: <role>`, `authMode: <authMode>`, `resolved: <true|false>`, plus `reason: <reason>` when the reason is not empty.

## Output

**1. The JSON summary** (the caller keeps this for the rest of the skill run and looks roles up in `roles`):

```json
{
  "present": true,
  "source": "QA-tests/.qa-catalog/auth.local.json",
  "defaultRole": "anonymous",
  "roles": {
    "admin": {
      "role": "admin",
      "slug": "admin",
      "authMode": "storage-state",
      "storageStatePath": "QA-tests/.qa-catalog/state/admin.json",
      "resolved": false,
      "reason": "storageState file not found: QA-tests/.qa-catalog/state/admin.json (v2 resolves paths from the project root)"
    }
  },
  "rolesConfigured": ["admin"],
  "rolesResolved": [],
  "allResolved": false
}
```

On a bad file: `{"present":true,"error":"Invalid JSON in QA-tests/.qa-catalog/auth.local.json: <what is wrong>"}`.

**2. The human-readable listing** (shown to the user by init, and used by status), exactly these lines:

```
QA saved logins (per-role)
==========================
  source: QA-tests/.qa-catalog/auth.local.json
  default role: anonymous
  ✓ anonymous: none
  ✗ admin: storage-state — storageState file not found: QA-tests/.qa-catalog/state/admin.json (v2 resolves paths from the project root)
```

One role line per configured role: `  ✓ <name>: <authMode>` when resolved, `  ✗ <name>: <authMode> — <reason>` when not. When the map is missing, replace the `source` / `default role` / role lines with the single line `  - no auth.local.json — protected pages need auth_mode storage-state or per-role`. When the file is invalid JSON, show `  ✗ auth.local.json: <the error text>` after the two header lines.
