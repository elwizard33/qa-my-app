---
title: Authenticating protected routes
description: How QA My App reaches logged-in pages — saved Playwright logins, never passwords.
---

Most apps hide their interesting pages behind a login. QA My App never asks for or handles
passwords. You log in to your app yourself, save the browser's storage state (cookies +
localStorage) to a file, and the Playwright browser process loads that file when it starts.
Claude never reads the file. Because the browser loads the session itself, httpOnly session
cookies work.

## The three modes

| `auth_mode` | What happens | What you configure |
|---|---|---|
| `none` | No login. Protected pages report BLOCKED. | Nothing. |
| `storage-state` | One saved login is used for every protected route. | The `auth_storage_state_path` setting. |
| `per-role` | Each role has its own saved login, so admin and viewer paths are tested as different users. | One entry per role in `QA-tests/.qa-catalog/auth.local.json`, plus `available_roles`. |

`per-role` is the one worth graduating to: it's what lets QA My App prove a viewer *can't* reach an
admin route, not just that an admin can.

## Save a login

Follow [Playwright's authentication guide](https://playwright.dev/docs/auth): log in once per role
and save the storage state. Put each file at `QA-tests/.qa-catalog/state/<role>.json`.

:::caution[A saved login is a live session]
Never commit a saved login. In `per-role` mode `/qa-my-app:init` adds `QA-tests/.qa-catalog/state/` to `.gitignore`; in `storage-state` mode, add your own storage-state file to `.gitignore`.
:::

## Map roles to saved logins

With `auth_mode = per-role`, `/qa-my-app:init` (Phase 0.5) scaffolds `QA-tests/.qa-catalog/auth.local.json`
and adds it to `.gitignore`. Edit it so each protected role points at its saved file:

```json
{
  "version": 2,
  "defaultRole": "anonymous",
  "roles": {
    "anonymous": { "authMode": "none" },
    "admin": { "authMode": "storage-state", "storageStatePath": "QA-tests/.qa-catalog/state/admin.json" }
  }
}
```

Paths resolve from the project root. For every `storage-state` role, `init` writes a
`qa-page-analyzer-<role>` and `qa-test-runner-<role>` agent pair into `.claude/agents/`. Each pair's
Playwright process starts with `--storage-state <that role's file>`, so each role gets a browser that is
already signed in.

If you change `auth_mode` or `auth_storage_state_path` later, delete the browser agent files in `.claude/agents/` (`qa-page-analyzer*.md`, `qa-test-runner*.md`) first, then run `/qa-my-app:sync` (or `/qa-my-app:init` in a project without `QA-tests/` yet).

## Check what resolves

```bash
node "<plugin folder>/scripts/auth-resolve.mjs" --status
```

`/qa-my-app:status` shows the same information. It reports whether each role's file exists; it never
reads one.

## Limits

- **Playwright only.** On the `chrome-devtools` engine, protected pages report BLOCKED.
- **Expired sessions report BLOCKED.** When a saved login no longer works, tasks for that role are
  reported BLOCKED rather than failing as product bugs. Save a fresh state and re-run.
- Login-page "valid credentials" cases report BLOCKED, because QA My App has no password to type.
