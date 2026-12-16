// change-scope.mjs maps changed files onto the catalog for /qa-my-app:verify.
// Journeys span routes, so a change to any page of a journey must select it.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { project, runJson } from "./helpers.mjs";

const routes = [
  { path: "/customers", sourceFile: "app/customers/page.tsx", tasks: ["T01-customers-list"] },
  { path: "/customers/:id", sourceFile: "app/customers/[id]/page.tsx", tasks: ["T02-customers-edit"] },
  { path: "/orders", sourceFile: "app/orders/page.tsx", tasks: ["T03-orders-list"] },
];
const journeys = [
  {
    id: "J01-customer-lifecycle",
    file: "QA-tests/journeys/J01-customer-lifecycle.md",
    role: "admin",
    routes: ["/customers", "/customers/:id"],
    sourceFiles: ["app/customers/page.tsx", "app/customers/[id]/page.tsx", "lib/customer-form.ts"],
    createsData: true,
  },
  {
    id: "J02-order-browse",
    file: "QA-tests/journeys/J02-order-browse.md",
    role: "anonymous",
    routes: ["/orders"],
    sourceFiles: ["app/orders/page.tsx"],
    createsData: false,
  },
];

describe("change-scope.mjs journeys", () => {
  test("selects a journey when one of its routes changed", () => {
    const p = project();
    p.json("QA-tests/catalog.json", { version: 3, routes, journeys });
    const { json } = runJson("change-scope.mjs", ["--files", "app/customers/[id]/page.tsx"], { cwd: p.dir });
    assert.deepEqual(json.affectedJourneys.map((j) => [j.id, j.reason]), [["J01-customer-lifecycle", "source"]]);
    assert.deepEqual(json.affectedRoutes.map((r) => r.path), ["/customers/:id"]);
    p.cleanup();
  });

  test("selects a journey by a source file no route owns, and does not report it unmatched", () => {
    const p = project();
    p.json("QA-tests/catalog.json", { version: 3, routes, journeys });
    const { json } = runJson("change-scope.mjs", ["--files", "lib/customer-form.ts"], { cwd: p.dir });
    assert.deepEqual(json.affectedJourneys.map((j) => j.id), ["J01-customer-lifecycle"]);
    assert.deepEqual(json.affectedRoutes, []);
    assert.deepEqual(json.unmatched, []);
    p.cleanup();
  });

  test("a catalog without journeys behaves as before", () => {
    const p = project();
    p.json("QA-tests/catalog.json", { version: 3, routes });
    const { json } = runJson("change-scope.mjs", ["--files", "app/orders/page.tsx"], { cwd: p.dir });
    assert.deepEqual(json.affectedJourneys, []);
    assert.deepEqual(json.affectedRoutes.map((r) => r.path), ["/orders"]);
    p.cleanup();
  });

  test("no catalog still returns the key", () => {
    const p = project();
    const { json } = runJson("change-scope.mjs", ["--files", "a.ts"], { cwd: p.dir });
    assert.equal(json.noCatalog, true);
    assert.deepEqual(json.affectedJourneys, []);
    p.cleanup();
  });

  test("tolerates malformed journey entries", () => {
    const p = project();
    p.json("QA-tests/catalog.json", {
      version: 3,
      routes,
      journeys: [
        null,
        "x",
        { id: "J9" },
        { id: "J8", routes: "/orders", sourceFiles: [null, 5] },
        journeys[1],
      ],
    });
    const r = runJson("change-scope.mjs", ["--files", "app/orders/page.tsx"], { cwd: p.dir });
    assert.equal(r.status, 0);
    assert.deepEqual(r.json.affectedRoutes.map((x) => x.path), ["/orders"]);
    assert.deepEqual(r.json.affectedJourneys.map((j) => j.id), ["J02-order-browse"]);
    p.cleanup();
  });

  test("a non-array journeys value is ignored", () => {
    const p = project();
    p.json("QA-tests/catalog.json", { version: 3, routes, journeys: "nope" });
    const r = runJson("change-scope.mjs", ["--files", "app/orders/page.tsx"], { cwd: p.dir });
    assert.equal(r.status, 0);
    assert.deepEqual(r.json.affectedJourneys, []);
    p.cleanup();
  });
});
