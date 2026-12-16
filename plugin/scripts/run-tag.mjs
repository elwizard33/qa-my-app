// Prints the run tag for one dispatched task or journey. Pure stdlib.
// Every record a run creates is named with this tag, so later steps can find that
// exact record and a journey's cleanup can remove only what the run created.
//
// Usage: node run-tag.mjs <runId> <seq> [--attempt N]
//   <runId>  the run id, shaped YYYY-MM-DDTHH-MM-SSZ
//   <seq>    the item's 1-based position in this run's work list (1-999)
//   N        the attempt number (1-9, default 1)
// Output: {"runTag":"QA-1216-142211-0071","runTagLower":"qa-1216-142211-0071"}
// Tags are fixed-length, so no tag is ever a substring of another.

const argv = process.argv.slice(2);

function fail(msg) {
  process.stderr.write(`run-tag: ${msg}\n`);
  process.exit(1);
}

const attemptIdx = argv.indexOf("--attempt");
const attemptRaw = attemptIdx === -1 ? "1" : argv[attemptIdx + 1];
const positional = attemptIdx === -1 ? argv : argv.filter((_, i) => i !== attemptIdx && i !== attemptIdx + 1);
const stray = positional.length > 2 ? positional[2] : positional.find((a) => a.startsWith("--"));
if (stray !== undefined) fail(`unexpected argument "${stray}"`);
const [runId, seqRaw] = positional;

const m = /^\d{4}-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})Z$/.exec(runId ?? "");
if (!m) fail(`run id must look like 2026-12-16T14-22-11Z, got "${runId ?? ""}"`);

const isInt = (s) => /^\d+$/.test(s ?? "");
if (!isInt(seqRaw) || Number(seqRaw) < 1 || Number(seqRaw) > 999) fail("seq must be an integer from 1 to 999");
if (!isInt(attemptRaw) || Number(attemptRaw) < 1 || Number(attemptRaw) > 9) fail("attempt must be an integer from 1 to 9");

const runTag = `QA-${m[1]}${m[2]}-${m[3]}${m[4]}${m[5]}-${String(Number(seqRaw)).padStart(3, "0")}${Number(attemptRaw)}`;
process.stdout.write(JSON.stringify({ runTag, runTagLower: runTag.toLowerCase() }));
