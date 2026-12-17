// Shared fixture for the repo's tooling tests: a throwaway project directory.
//
// Pure stdlib — no test framework to install.

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** Create a temp project dir. Returns { dir, file, json, cleanup }. */
export function project() {
  const dir = mkdtempSync(join(tmpdir(), "qa-my-app-test-"));
  const file = (rel, contents) => {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, contents);
    return abs;
  };
  return {
    dir,
    file,
    json: (rel, obj) => file(rel, JSON.stringify(obj, null, 2)),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}
