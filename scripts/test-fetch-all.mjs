import assert from "node:assert/strict";
import { fetchAllRows } from "../src/lib/fetchAll.js";

// Mimic PostgREST's 1000-row max-rows cap: even if the client asks for more,
// at most `cap` rows are returned per request.
const rows = Array.from({ length: 1180 }, (_, i) => ({ id: i + 1 }));
const ranges = [];

function makeQuery(cap = 1000, failOnCall = -1) {
  let calls = 0;
  return {
    range(from, to) {
      ranges.push([from, to]);
      calls += 1;
      if (calls === failOnCall) return Promise.resolve({ data: null, error: { message: "boom" } });
      return Promise.resolve({ data: rows.slice(from, from + cap), error: null });
    },
  };
}

const result = await fetchAllRows(() => makeQuery());
assert.equal(result.error, null);
assert.equal(result.data.length, 1180, "all 1180 rows are returned, not just the first 1000");
assert.equal(result.data[0].id, 1);
assert.equal(result.data[1179].id, 1180);
assert.deepEqual(ranges.slice(0, 2), [[0, 999], [1000, 1999]]);

ranges.length = 0;
const failingQuery = makeQuery(500, 2);
const failed = await fetchAllRows(() => failingQuery, 500);
assert.ok(failed.error, "pagination surfaces query errors");
assert.equal(failed.data, null);

ranges.length = 0;
const exact = await fetchAllRows(() => makeQuery(1000), 1000);
assert.equal(exact.data.length, 1180, "page size 1000 still fetches the remaining 180 rows");
assert.equal(ranges.at(-1)[0], 1000, "a full first page triggers a second page");

console.log("ok  fetchAllRows returns all 1180 rows across 1000-row PostgREST cap");
console.log("ok  fetchAllRows propagates errors");
console.log("\nAll pagination tests passed.");
