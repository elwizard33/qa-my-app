import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { project } from "./helpers.mjs";

const TOOL = resolve(dirname(fileURLToPath(import.meta.url)), "..", "tools", "strip-png-metadata.mjs");
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const chunk = (type, data = Buffer.alloc(0)) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
};
const types = (buf) => {
  const out = [];
  for (let i = 8; i < buf.length; ) {
    const n = buf.readUInt32BE(i);
    out.push(buf.toString("ascii", i + 4, i + 8));
    i += 12 + n;
  }
  return out;
};

test("strips caBX/tEXt/iTXt and keeps image chunks", () => {
  const p = project();
  const file = p.file(
    "x.png",
    Buffer.concat([
      SIG,
      chunk("IHDR", Buffer.alloc(13)),
      chunk("tEXt", Buffer.from("Software\0curl")),
      chunk("caBX", Buffer.from("c2pa curl url")),
      chunk("iTXt", Buffer.from("x")),
      chunk("pHYs", Buffer.alloc(9)),
      chunk("IDAT", Buffer.from([1, 2, 3])),
      chunk("IEND"),
    ]),
  );
  const out = execFileSync("node", [TOOL, file], { encoding: "utf8" });
  assert.match(out, /removed 3 chunk\(s\)/);
  const buf = readFileSync(file);
  assert.ok(buf.subarray(0, 8).equals(SIG));
  assert.deepEqual(types(buf), ["IHDR", "pHYs", "IDAT", "IEND"]);
  p.cleanup();
});

test("rejects a non-PNG", () => {
  const p = project();
  const file = p.file("y.png", "not a png");
  assert.throws(() => execFileSync("node", [TOOL, file], { stdio: "pipe" }));
  p.cleanup();
});

test("rejects a truncated PNG and leaves the file unchanged", () => {
  const p = project();
  const bytes = Buffer.concat([SIG, chunk("IHDR", Buffer.alloc(13))]);
  bytes.writeUInt32BE(5000, 8);
  const file = p.file("z.png", bytes);
  assert.throws(() => execFileSync("node", [TOOL, file], { stdio: "pipe" }));
  assert.ok(readFileSync(file).equals(bytes));
  p.cleanup();
});
