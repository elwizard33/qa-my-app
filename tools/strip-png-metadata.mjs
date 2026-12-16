// Dev tool (not shipped): rewrite PNGs keeping only image chunks. Removes text,
// EXIF and C2PA (caBX) metadata, whose bytes can read as shell words to a scanner.
// Usage: node tools/strip-png-metadata.mjs <file.png>...
import { readFileSync, writeFileSync } from "node:fs";

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "pHYs"]);

for (const file of process.argv.slice(2)) {
  const buf = readFileSync(file);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) {
    console.error(`not a PNG: ${file}`);
    process.exit(1);
  }
  const parts = [SIG];
  let removed = 0;
  for (let i = 8; i < buf.length; ) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString("ascii", i + 4, i + 8);
    const end = i + 12 + len;
    if (end > buf.length) {
      console.error(`truncated PNG: ${file}`);
      process.exit(1);
    }
    if (KEEP.has(type)) parts.push(buf.subarray(i, end));
    else removed++;
    i = end;
  }
  writeFileSync(file, Buffer.concat(parts));
  console.log(`stripped ${file}: removed ${removed} chunk(s)`);
}
