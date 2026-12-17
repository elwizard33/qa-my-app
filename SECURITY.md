# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x   | ✅ |
| < 0.1   | ❌ |

This plugin uses semantic versioning. Security fixes ship in patch releases off
the latest minor (e.g. `0.1.1`). Older minors receive **no** backports.

## Reporting a vulnerability

If you find a security issue in this plugin, **please do not open a public GitHub
issue.** Instead, file a private report via:

- GitHub Security Advisories — preferred — open at
  <https://github.com/elwizard33/qa-my-app/security/advisories/new>.
- Email — fallback — send to the address listed on
  <https://github.com/elwizard33>. Use a subject line of
  `[qa-my-app] security`.

Please include:

1. A description of the issue and the affected surface (skill, agent, MCP
   server, procedure file, or `userConfig` field).
2. Steps to reproduce.
3. Your assessment of impact (data exposure, sandbox escape, prompt injection,
   credential leak, etc.).
4. Any suggested mitigation.

We aim to acknowledge reports within **3 business days** and ship a fix within
**14 days** for critical issues. After the fix ships we will publish a GitHub
Security Advisory and credit you (unless you request anonymity).

## Trust model & threat surface

This plugin runs inside Claude Code, which the user has already trusted with
local filesystem and shell access. The plugin itself adds:

| Surface | Trust posture |
|---|---|
| Hooks | None. The plugin ships no hooks of any type. Drift is reported on demand by `/qa-my-app:status` and `/qa-my-app:sync`. |
| Executable code | None. The plugin ships only Markdown, JSON and PNG files (a guard test enforces this): no scripts, no `#!` lines, no shell scripts. Skills pre-approve only `Read, Grep, Glob`; everything else the plugin does — writing under `QA-tests/` and `.claude/agents/`, running the read-only git commands for drift and change scoping — is approved by you, or by permission rules you add yourself. The procedures are plain text you can read in full. |
| Browser MCP (Playwright or Chrome DevTools) | Declared inline on the project-level browser agents as a pinned stdio server (`@playwright/mcp@0.0.78` or `chrome-devtools-mcp@1.6.0`) fetched by your Node.js package runner. Drives a real browser against the URL given in `userConfig.dev_url` (or auto-detected from the project's framework manifest). No remote MCP server and no external service. |
| Credentials | The plugin stores and handles none: no passwords, no API keys, no `sensitive` settings. Logged-in testing uses a Playwright storage-state file that you save yourself after logging in. |
| `QA-tests/.qa-catalog/auth.local.json` (per-role login map) | **Gitignored** by `/qa-my-app:init`. Holds only role names and paths to saved storage-state files. The login-map procedure is read-only: it checks that each file exists (with a file-name search) and never reads its contents. |
| `QA-tests/.qa-catalog/state/<role>.json` (saved logins) | **Gitignored** by `/qa-my-app:init`. A saved login is a live session: never commit it, and rotate the session if one leaks. It is loaded by the browser agent's Playwright process (`--storage-state`); Claude never reads it. |
| `.claude/agents/qa-*.md` (browser agents) | `/qa-my-app:status` reads these project files only to warn about outdated agents (v1 files, agents that do not load a saved login, a leftover Browserbase block). It never reads a storage-state file. |
| `userConfig` (`dev_url`, `default_role`, `available_roles`, `auth_mode`, `auth_storage_state_path`, etc.) | Non-sensitive. Stored in `settings.json`. |

## Out of scope

- Vulnerabilities in Claude Code itself — report to Anthropic at
  <https://docs.claude.com/en/docs/claude-code/security>.
- Vulnerabilities in the Playwright MCP or Chrome DevTools MCP the browser agents start (pinned versions) — report upstream at
  <https://github.com/microsoft/playwright-mcp/security> (Playwright MCP) or
  <https://github.com/ChromeDevTools/chrome-devtools-mcp> (Chrome DevTools MCP).
- Vulnerabilities in defect-tracker MCPs the user connects (GitHub, Jira, Azure
  DevOps) — report to those projects.

## Prompt-injection guarantees

Plugin-shipped subagents (`route-discoverer`, `test-author`,
`journey-author`, `catalog-reconciler`, `result-reviewer`) cannot declare `hooks`, `mcpServers`, or
`permissionMode` per the [Claude Code plugin
spec](https://code.claude.com/docs/en/plugins-reference#agents). The two
browser-driving agents (`qa-page-analyzer`, `qa-test-runner`) run at project
scope — they declare inline `mcpServers` and are written into `.claude/agents/`
by `/qa-my-app:init`, so a malicious target site cannot escalate privilege
through a runner. The supervisor checks every `result.md` against the
written rules in `plugin/skills/run/result-check.md` before treating its contents as authoritative.

Saved logins are loaded by the browser process, never read by Claude or placed
in a prompt, and the plugin has no `sensitive` settings. A report that finds a
password, key or cookie anywhere in the plugin or its output is a security issue.
