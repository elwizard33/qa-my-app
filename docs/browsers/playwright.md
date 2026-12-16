# Playwright engine (default)

`browser_engine: playwright` — the default. Uses the official
[`@playwright/mcp`](https://github.com/microsoft/playwright-mcp) server over
stdio. Nothing to install or sign up for; `npx` fetches it on first use and
Playwright manages its own browser binaries.

## When to use it

- You want the broadest browser coverage — Chromium, Chrome, Edge, Firefox, WebKit.
- You want full `result.md` fidelity: embedded screenshots, console errors, and
  network failures all captured directly.
- You want fully local, isolated processes with zero cloud dependency.

This is the recommended engine for almost everyone.

## Configuration

`/qa-my-app:init` writes this `mcpServers` block into each project-level browser
agent (`.claude/agents/qa-page-analyzer.md`, `.claude/agents/qa-test-runner.md`):

```yaml
mcpServers:
  - playwright:
      type: stdio
      command: npx
      args: ["-y", "@playwright/mcp@0.0.78"]
```

Each parallel spawn starts its **own** `npx @playwright/mcp@0.0.78` process — true
OS-process isolation, no shared cookies/`localStorage`. No `browser_new_context`
call is needed (or exposed); navigate directly.

## Relevant settings (`/plugin`)

| Setting | Effect |
|---|---|
| `browser_channel` | `chromium` (default), `chrome`, `msedge`, `firefox`, `webkit`. |
| `browser_headless` | `true` (default) runs without a visible window; `false` to watch. |
| `settle_ms` | Wait after navigation before snapshotting (slow SPAs). |
| `parallel_agents` / `parallel_test_runners` | Concurrent browser processes. The dev server is the practical ceiling. |

## Requirements

- Node.js + `npx` on PATH.
- First run downloads Playwright browser binaries (one-time, automatic).

## Notes

- Logged-in testing: the `storage-state` and `per-role` auth modes pass a saved Playwright login to the browser process with `--storage-state <file>`; `/qa-my-app:init` writes that flag into the agent's `args:` (one agent pair per role slug for `per-role`; `/qa-my-app:sync` reinstalls any that are missing). The browser loads the file itself — Claude never reads it. httpOnly session cookies work. See the authentication guide. Expired sessions report BLOCKED (`DEF-session-expired-<role>`); a missing, colliding or outdated login is BLOCKED before any browser starts (`DEF-no-login-state-<slug>`, `DEF-missing-role-agent-<slug>`).
- No account, API key, or network egress to third-party services.
