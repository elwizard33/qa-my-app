---
description: Print a one-shot health + inventory snapshot of the QA catalog in this project — browser-agent install status, catalog framework/route/task counts, configured issue-tracker integrations, drift vs. source, and the most recent run's pass/fail/blocked totals. Read-only; never modifies the catalog. Use to verify an install or get your bearings before a run.
when_to_use: |
  Use to confirm the plugin is wired up correctly, to see how many routes and tasks exist, to check whether the catalog has drifted from source, or to recall the last run's results without opening files. Trigger phrases include "qa status", "is qa set up", "catalog status", "show qa health", "how many tests", and "did the catalog drift".
allowed-tools: Read, Glob, Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs" *), Bash(git diff *), Bash(git status *)
---

# /qa-my-app:status — Catalog health & inventory

## Snapshot
Do these two read-only steps and keep both outputs:
1. **Inventory** — `node "${CLAUDE_PLUGIN_ROOT}/scripts/status.mjs"`
2. **Drift vs. source** — Read `${CLAUDE_PLUGIN_ROOT}/skills/sync/drift.md`, follow its "Drift report" section, and keep its one-line notice text

## Instructions

This skill is **read-only** — it never writes to `QA-tests/`. Present the two snapshot outputs to the user as a concise status report, then suggest the single most relevant next command:

- If `QA-tests/catalog.json` is absent → recommend `/qa-my-app:init`.
- If the catalog is present but browser agents are missing → recommend `/qa-my-app:sync`; its pre-check installs the missing base and per-role agents.
- If drift was reported (`⚠ N route(s) drifted`), or the notice says `Drift unknown — no baseline recorded` → recommend `/qa-my-app:sync`.
- If a saved login is unresolved (the snapshot shows `✗ <role>: … <reason>`) → tell the user to log in as that role and save the browser's storage state to the listed path (Playwright's guide: https://playwright.dev/docs/auth), then run `/qa-my-app:sync` if that role's `qa-*-<slug>.md` agents are missing (or `/qa-my-app:init` in a project without QA-tests/ yet).
- If the snapshot shows a `⚠` line → relay it verbatim; it is a security warning.
- If the catalog is present and up to date but there's no last run → recommend `/qa-my-app:run-all` (or `/qa-my-app:run <task>` for a single task).
- If everything is current and a recent run exists → report the pass/fail/blocked totals and note the catalog is healthy; no action needed.

Do not spawn subagents and do not run a browser. Keep the report to what the two snapshot commands returned.
