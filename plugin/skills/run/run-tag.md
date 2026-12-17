# Make a run tag

Makes the run tag for one dispatched task or journey. Every record a run creates is named with this tag, so later steps can find that exact record and a journey's cleanup can remove only what the run created. Tags have a fixed length, so no tag is ever a substring of another.

## Inputs

- `runId` — the run id, shaped `YYYY-MM-DDTHH-MM-SSZ` (for example `2026-12-16T14-22-11Z`).
- `seq` — the item's 1-based position in this run's work list, a whole number from 1 to 999.
- `attempt` — the attempt number, a whole number from 1 to 9. Default `1`.

## Steps

1. Check `runId`. It must be exactly four digits, `-`, two digits (month), `-`, two digits (day), `T`, two digits (hour), `-`, two digits (minute), `-`, two digits (second), `Z`. If it is not, stop with the error `run-tag: run id must look like 2026-12-16T14-22-11Z, got "<runId>"`.
2. Check `seq`. It must be a whole number (digits only) from 1 to 999. If it is not, stop with the error `run-tag: seq must be an integer from 1 to 999`.
3. Check `attempt`. It must be a whole number (digits only) from 1 to 9. If it is not, stop with the error `run-tag: attempt must be an integer from 1 to 9`.
4. Take the month `MM` and day `DD` (the two-digit groups after the year), and the hour `hh`, minute `mm` and second `ss`. The year is not used.
5. Write `seq` as exactly three digits, padded with leading zeros (`7` becomes `007`), and `attempt` as a single digit. Join them with nothing between: `<seq3><attempt>`.
6. The tag is `QA-` + `MM` + `DD` + `-` + `hh` + `mm` + `ss` + `-` + `<seq3><attempt>`. The lowercase tag is the same text in lowercase.

Worked example: `runId` `2026-12-16T14-22-11Z`, `seq` 7, `attempt` 1 gives month `12`, day `16`, time `142211`, seq `007`, attempt `1`, so the tag is `QA-1216-142211-0071`.

## Output

```json
{"runTag":"QA-1216-142211-0071","runTagLower":"qa-1216-142211-0071"}
```
