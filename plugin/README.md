# QA My App

QA My App turns Claude Code into a QA engineer for your web app. It reads your source to find every route, opens each page in a real browser, inventories every form, button, modal and role guard, writes deep test tasks, runs them in parallel browser agents, and checks every verdict against its own screenshots.

## Install

Run `/plugin marketplace add elwizard33/qa-my-app`, then `/plugin install qa-my-app@qa-my-app`, then `/qa-my-app:init` in your app's repository.

## Commands

- `/qa-my-app:init` — detect the framework, discover routes, analyze pages and write the task catalog.
- `/qa-my-app:run-all` and `/qa-my-app:run <task>` — run tasks and user journeys in a real browser and write a report (for example `/qa-my-app:run J01`).
- `/qa-my-app:verify` — test only what you just changed, or a ticket's acceptance criteria.
- `/qa-my-app:sync` and `/qa-my-app:scan` — keep the catalog in step with your code.
- `/qa-my-app:status` — catalog health, drift and the last run's results.

## What it runs and writes

- Written procedures (Markdown files inside the plugin) that Claude reads and follows when a command needs them: framework detection, drift checks, run tags, result verification and the Markdown run report (`report.md`).
- Two browser agents that `/qa-my-app:init` writes into your project's `.claude/agents/` folder. Each one starts its own local browser through a pinned Model Context Protocol server: Playwright MCP version 0.0.78 (default) or Chrome DevTools MCP version 1.6.0, fetched by your Node.js package runner.
- Files under `QA-tests/` in your project: the catalog, tasks, results and screenshots.

It ships no scripts, no hooks and no remote servers, and sends nothing anywhere except to the dev server URL you test.

## Fewer permission prompts (optional)

Claude Code asks before it writes under `QA-tests/` or `.claude/agents/`, or runs a git or date command. To approve the routine ones once, add this to your project's own `.claude/settings.json`:

```json
{
  "permissions": {
    "allow": [
      "Edit(QA-tests/**)",
      "Edit(.claude/agents/qa-*.md)",
      "Bash(date -u *)",
      "Bash(git status --porcelain*)",
      "Bash(git rev-parse *)",
      "Bash(git diff --name-only *)",
      "Bash(git diff --cached --name-only)",
      "Bash(git merge-base *)",
      "Bash(git symbolic-ref *)"
    ]
  }
}
```

The Edit rules also cover writing new files in those places. Tracker setup commands (`claude mcp …`) are still asked each time, on purpose.

The plugin itself pre-approves nothing beyond reading files, because the plugin directory requires that of organizations that aren't Verified.

## User journeys

A journey follows one user goal across several pages in a single browser session, for example create a record, find it in the list, edit it and remove it. `/qa-my-app:init` proposes journeys and asks once before writing them to `QA-tests/journeys/`. Every record a run creates carries a run tag, and a journey's last stage deletes only tagged records through the app's own delete. Journeys never sign up or log in. Set the `max_journeys` setting to 0 to turn them off. In a project set up before journeys existed, run `/qa-my-app:sync` once to get them proposed.

## Logged-in pages

QA My App never asks for or handles passwords. You log in to your app yourself once per role and save the browser's storage state (see https://playwright.dev/docs/auth); each role's browser agent loads that file when its browser starts.

## License

MIT
