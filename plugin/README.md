# QA My App

QA My App turns Claude Code into a QA engineer for your web app. It reads your source to find every route, opens each page in a real browser, inventories every form, button, modal and role guard, writes deep test tasks, runs them in parallel browser agents, and checks every verdict against its own screenshots.

## Install

Run `/plugin marketplace add elwizard33/qa-my-app`, then `/plugin install qa-my-app@qa-my-app`, then `/qa-my-app:init` in your app's repository.

## Commands

- `/qa-my-app:init` — detect the framework, discover routes, analyze pages and write the task catalog.
- `/qa-my-app:run-all` and `/qa-my-app:run <task>` — run tasks in a real browser and write a report.
- `/qa-my-app:verify` — test only what you just changed, or a ticket's acceptance criteria.
- `/qa-my-app:sync` and `/qa-my-app:scan` — keep the catalog in step with your code.
- `/qa-my-app:status` — catalog health, drift and the last run's results.

## What it runs and writes

- Bundled Node.js scripts (pure standard library) that Claude runs when a command needs them: framework detection, fingerprints, drift checks, result verification and the HTML report.
- Two browser agents that `/qa-my-app:init` copies into your project's `.claude/agents/` folder. Each one starts its own local browser through a pinned Model Context Protocol server: Playwright MCP version 0.0.78 (default) or Chrome DevTools MCP version 1.6.0, fetched by your Node.js package runner.
- Files under `QA-tests/` in your project: the catalog, tasks, results and screenshots.

It ships no hooks and no remote servers, and sends nothing anywhere except to the dev server URL you test.

## Logged-in pages

QA My App never asks for or handles passwords. You log in to your app yourself once per role and save the browser's storage state (see https://playwright.dev/docs/auth); each role's browser agent loads that file when its browser starts.

## License

MIT
