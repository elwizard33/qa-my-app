// Verifies a single test-runner result.md against the canonical schema.
// Called by the /qa-my-app:run-all dispatch loop after a runner reports back,
// so the supervisor can confirm the task was ACTUALLY completed before marking
// it done in the task-queue index.
//
// Usage:
//   node verify-result.mjs <runDir>/<taskId>
// Exits 0 on valid, 1 on invalid. Always prints a single-line JSON verdict to stdout:
//   {"taskId":"T03-...","valid":true,"issues":[],"parsed":{...}}

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, join, resolve } from "node:path";

const target = process.argv[2];
if (!target) {
  process.stdout.write(JSON.stringify({ valid: false, issues: ["missing target dir argument"] }));
  process.exit(1);
}

const dir = resolve(target);
const taskId = basename(dir);
const issues = [];
const parsed = {
  result: null,
  taskFile: null,
  route: null,
  date: null,
  runId: null,
  durationSec: null,
  tcCount: 0,
  passCount: 0,
  failCount: 0,
  blockedCount: 0,
  screenshotsClaimed: 0,
  screenshotsOnDisk: 0,
  consoleErrors: null,
  networkFailures: null,
  defects: [],
  browserEngine: null,
  kind: "task",
  leftovers: 0,
};

const resultPath = join(dir, "result.md");
if (!existsSync(resultPath)) {
  process.stdout.write(JSON.stringify({ taskId, valid: false, issues: ["result.md missing"], parsed }));
  process.exit(1);
}

const md = readFileSync(resultPath, "utf8");

// --- 1. Header table fields (required) ---------------------------------------
const headerFields = {
  Result: /^\|\s*Result\s*\|\s*([^|]+?)\s*\|/m,
  "Task file": /^\|\s*Task file\s*\|\s*([^|]+?)\s*\|/m,
  Route: /^\|\s*Route\s*\|\s*([^|]+?)\s*\|/m,
  "Date \\(UTC\\)": /^\|\s*Date \(UTC\)\s*\|\s*([^|]+?)\s*\|/m,
  "Run id": /^\|\s*Run id\s*\|\s*([^|]+?)\s*\|/m,
  "Duration \\(s\\)": /^\|\s*Duration \(s\)\s*\|\s*([^|]+?)\s*\|/m,
  Screenshots: /^\|\s*Screenshots\s*\|\s*([^|]+?)\s*\|/m,
  "Console errors": /^\|\s*Console errors\s*\|\s*([^|]+?)\s*\|/m,
  "Network failures": /^\|\s*Network failures\s*\|\s*([^|]+?)\s*\|/m,
};
for (const [label, rx] of Object.entries(headerFields)) {
  const m = md.match(rx);
  if (!m) issues.push(`header field missing: ${label.replace(/\\\(/g, "(").replace(/\\\)/g, ")")}`);
}
parsed.result = (md.match(headerFields.Result) || [, null])[1];
parsed.taskFile = (md.match(headerFields["Task file"]) || [, null])[1];
parsed.route = (md.match(headerFields.Route) || [, null])[1];
parsed.date = (md.match(headerFields["Date \\(UTC\\)"]) || [, null])[1];
parsed.runId = (md.match(headerFields["Run id"]) || [, null])[1];
parsed.durationSec = Number((md.match(headerFields["Duration \\(s\\)"]) || [, "0"])[1]) || 0;
parsed.screenshotsClaimed = Number((md.match(headerFields.Screenshots) || [, "0"])[1]) || 0;
parsed.consoleErrors = Number((md.match(headerFields["Console errors"]) || [, "0"])[1]) || 0;
parsed.networkFailures = Number((md.match(headerFields["Network failures"]) || [, "0"])[1]) || 0;
// Optional row — older results and some fixtures omit it. Used only to gate the
// screenshot-evidence warnings below (only engines that capture images get them).
parsed.browserEngine =
  (md.match(/^\|\s*Browser engine\s*\|\s*([^|]+?)\s*\|/im) || [, null])[1]?.trim() || null;
// Optional row — journey results carry `| Kind | journey |`.
parsed.kind = /^\|\s*Kind\s*\|\s*journey\s*\|/im.test(md) ? "journey" : "task";
// Optional section — records a journey created and could not remove.
const leftoverBlock = (md.split(/^##\s+Leftover data\s*$/im)[1] || "").split(/^##\s+/m)[0];
parsed.leftovers = (leftoverBlock.match(/^\s*[-*]\s+(?!none\b)\S/gim) || []).length;

// --- 2. Top-level Result must be PASS|FAIL|BLOCKED ---------------------------
const verdict = (parsed.result || "").toUpperCase();
if (!["PASS", "FAIL", "BLOCKED"].includes(verdict)) {
  issues.push(`top-level Result is "${parsed.result}" (expected PASS|FAIL|BLOCKED)`);
}
parsed.result = verdict || parsed.result;

// --- 3. Per-TC sections: each must end with a verdict suffix -----------------
const tcRegex = /^###\s+(TC-\d+)[^\n]*?—\s*(PASS|FAIL|BLOCKED)\s*$/gim;
const tcs = [...md.matchAll(tcRegex)];
parsed.tcCount = tcs.length;
parsed.passCount = tcs.filter(([, , v]) => v.toUpperCase() === "PASS").length;
parsed.failCount = tcs.filter(([, , v]) => v.toUpperCase() === "FAIL").length;
parsed.blockedCount = tcs.filter(([, , v]) => v.toUpperCase() === "BLOCKED").length;
if (parsed.tcCount === 0) issues.push("no `### TC-NN ... — PASS|FAIL|BLOCKED` headers found");

// --- 4. Verdict consistency: any TC FAIL → top-level should be FAIL/BLOCKED --
if (parsed.failCount > 0 && parsed.result === "PASS") {
  issues.push(`top-level Result is PASS but ${parsed.failCount} TC(s) failed`);
}
if (parsed.tcCount > 0 && parsed.passCount === parsed.tcCount && parsed.result !== "PASS") {
  issues.push(`all ${parsed.tcCount} TCs passed but top-level Result is ${parsed.result}`);
}

// --- 5. Screenshot references resolve to files on disk -----------------------
const imgRegex = /!\[[^\]]*\]\(([^)]+\.(?:png|jpg|jpeg|webp))\)/gi;
const refs = [...md.matchAll(imgRegex)].map((m) => m[1].trim());
const missing = [];
for (const r of refs) {
  // Resolve relative to the result.md location (the runDir/taskId folder)
  const abs = resolve(dir, r);
  if (!existsSync(abs)) missing.push(r);
}
if (missing.length) issues.push(`screenshot file(s) missing on disk: ${missing.join(", ")}`);

// Count actual screenshot files in the task dir
let onDisk = 0;
try {
  for (const e of readdirSync(dir)) {
    if (/\.(png|jpg|jpeg|webp)$/i.test(e)) onDisk++;
  }
} catch { /* ignore */ }
parsed.screenshotsOnDisk = onDisk;

if (parsed.screenshotsClaimed > 0 && refs.length === 0) {
  issues.push(`Screenshots header claims ${parsed.screenshotsClaimed} but result.md has no ![](...) references`);
} else if (refs.length > 0 && refs.length < parsed.screenshotsClaimed) {
  issues.push(`Screenshots header claims ${parsed.screenshotsClaimed} but result.md embeds only ${refs.length}`);
}
if (parsed.screenshotsClaimed > 0 && onDisk < parsed.screenshotsClaimed) {
  issues.push(`Screenshots header claims ${parsed.screenshotsClaimed} but only ${onDisk} image file(s) exist on disk`);
}

// --- 6. Defects section parsing ----------------------------------------------
const defectsBlock = md.split(/^##\s+Defects Found\s*$/im)[1] || "";
const defectIds = [...defectsBlock.matchAll(/\b(DEF-[A-Za-z0-9._-]+|ERR-[A-Za-z0-9._-]+)\b/g)].map((m) => m[1]);
parsed.defects = [...new Set(defectIds)];
if (parsed.result === "FAIL" && parsed.defects.length === 0 && !/^\s*-\s*none\b/im.test(defectsBlock)) {
  issues.push("Result is FAIL but Defects Found section has no DEF-/ERR- ids and is not explicitly 'None'");
}

// --- 7. Suspicious-verdict signals (warnings — non-blocking) ----------------
// These do NOT flip `valid`: they are deterministic precursors that tell the
// supervisor which results the vision spot-check must review first
// (see agents/result-reviewer.md → "Spot-check contract").
const warnings = [];
const engineCaptures = /playwright|chrome-devtools/i.test(parsed.browserEngine || "");
if (parsed.kind === "journey") {
  // A stage blocked by a dependency points at an earlier stage: review that one first.
  const sections = md.split(/^(?=###\s+TC-\d+)/m).filter((s) => /^###\s+TC-\d+/.test(s));
  for (const s of sections) {
    const head = /^###\s+(TC-\d+)[^\n]*?—\s*(PASS|FAIL|BLOCKED)\s*$/im.exec(s);
    if (head && head[2].toUpperCase() === "BLOCKED" && /depends on TC-\d+/i.test(s.split(/^##\s+/m)[0])) {
      warnings.push(`${head[1]} blocked by a dependency — review the stage it depends on first`);
    }
  }
  const createdData = /^##\s+Carried values\s*$/im.test(md);
  const hasCleanup = /^###\s+TC-\d+:\s*Cleanup\b/im.test(md);
  const hasLeftoverSection = /^##\s+Leftover data\s*$/im.test(md);
  if (createdData && !hasCleanup && !hasLeftoverSection) {
    warnings.push("journey created data but has no Cleanup stage and no Leftover data section");
  }
}
if (verdict === "PASS" && parsed.consoleErrors > 0) {
  warnings.push(
    `top-level PASS with ${parsed.consoleErrors} console error(s) — prioritize in the vision spot-check`,
  );
}
if (engineCaptures && verdict === "PASS" && parsed.screenshotsClaimed === 0 && onDisk === 0) {
  warnings.push(
    `PASS with zero screenshots on the ${parsed.browserEngine} engine — no visual evidence to confirm`,
  );
}
if (engineCaptures && verdict === "FAIL" && onDisk === 0) {
  warnings.push(
    `FAIL with no screenshot evidence on the ${parsed.browserEngine} engine — vision spot-check cannot confirm`,
  );
}
const existingRefs = [];
for (const r of refs) {
  const abs = resolve(dir, r);
  if (existsSync(abs)) existingRefs.push({ r, abs });
}
for (const { r, abs } of existingRefs) {
  let size = 0;
  try { size = statSync(abs).size; } catch { /* ignore */ }
  if (size < 1024) {
    warnings.push(`screenshot ${r} is suspiciously small (${size} bytes) — may be blank`);
  }
}
if (existingRefs.length >= 3) {
  const hashes = new Set();
  for (const { abs } of existingRefs) {
    try { hashes.add(createHash("sha1").update(readFileSync(abs)).digest("hex")); } catch { /* ignore */ }
  }
  if (hashes.size === 1) {
    warnings.push(
      `all ${existingRefs.length} embedded screenshots are byte-identical — capture may be stale`,
    );
  }
}

// --- 8. Final verdict --------------------------------------------------------
const valid = issues.length === 0;
process.stdout.write(JSON.stringify({ taskId, valid, issues, warnings, parsed }));
process.exit(valid ? 0 : 1);
