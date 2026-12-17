---
title: User journeys
description: Multi-page tests that follow a user's goal across pages, with run-tagged data and cleanup.
---

Page tasks check each page on its own. A **journey** checks a goal that crosses pages: create a customer, find it in the list, open it, edit it, remove it. All stages run in **one browser session**, so each stage builds on the one before it, and a later stage reaches its page by clicking the way a user would. If the link between two pages is missing, the journey reports that as a defect instead of typing the URL.

## How journeys are found

At `/qa-my-app:init` (Phase 4.5) the `journey-author` agent reads every page analysis and proposes journeys, most valuable first, up to `max_journeys`. It looks for entity lifecycles (create, list, open, edit, delete), multi-step processes, find-then-act flows, and navigation paths. You are asked once: **write all**, **let me change the list**, or **skip journeys**.

- `/qa-my-app:scan` repeats this from scratch. Old journeys are moved into the scan's backup folder and numbering restarts at J01.
- `/qa-my-app:sync` rewrites journeys that touch a rescanned route, removes journeys whose route is gone, and proposes new journeys only for new routes, within the remaining `max_journeys`.
- To get user journeys in an existing project, run `/qa-my-app:sync` — it proposes them once. If you skip them, it does not ask again.
- `/qa-my-app:verify` rewrites and runs the journeys a change touches. It never proposes new ones.

## The journey file

`QA-tests/journeys/J01-customer-lifecycle.md` has:

- a header table with `Kind | journey`, the routes, the required role, `Creates data` and `Destructive`;
- a **Run data** section with a fixed value for every field the journey fills, so the runner never invents data;
- `### TC-NN` stages. Each names its route, what it **Depends on**, and optionally a **Carry forward** value (a URL after a redirect, an id) that a later stage uses;
- a final **Cleanup** stage that deletes what the journey created, and a **Leftover data** list for records the app cannot delete.

Only the first stage and the Cleanup stage open a URL directly. A stage whose dependency failed is reported BLOCKED rather than attempted.

## Run tags and cleanup

Every record a run creates is named with a fixed-length run tag such as `QA-1216-142211-0071` (built by the rule in `skills/run/run-tag.md`: the date, the time of the run id, the item's position in the run and the attempt). Later stages assert on that exact record. Page tasks name their records with the tag too.

Cleanup always runs, even after a failure, and deletes only records carrying the tag, through the app's own delete. A journey never edits or deletes a record it did not create, and never uses select-all or bulk delete. If the app has no delete, the result lists the records under **Leftover data**. If a journey never reports back, the run summary lists it under **Possible leftover data**, with its run tags, so you know what to look for.

## Running journeys

```text
/qa-my-app:run J01              # one journey
/qa-my-app:run-all              # page tasks first, then journeys
/qa-my-app:run-all journeys     # only journeys
/qa-my-app:run-all tasks        # only page tasks
/qa-my-app:run-all T01,J02      # exact ids
```

`run-all` works in two waves, page tasks first and journeys after, so a page task can never delete a record a journey is still using. Journeys run in parallel with each other, each with its own run tag. A run is limited to 999 items. Journey rows in the report carry a **Journey** badge, and their results go through the same schema gate and vision spot-check as task results. A stage BLOCKED because an earlier stage failed was never attempted, so the vision check looks at the stage that failed instead.

## Limits

- One role per journey. Journeys never sign up, log in or type a password: they start already signed in from a saved login, or anonymous.
- Logged-in journeys need the Playwright engine, like every other logged-in test.
- `max_journeys` (default 8) caps how many are written; existing journeys are not trimmed when you lower it. `0` turns journeys off: none are proposed, rewritten or run by `run-all` and `verify`; `/qa-my-app:run J01` still runs one, and `sync` still removes journeys whose route is gone.
- Only journeys listed in `catalog.json` run; a stray file in `QA-tests/journeys/` is ignored.
