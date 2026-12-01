// Local Firestore recovery drill only. Do not point at or import any real project.
import assert from "node:assert/strict";

const project = "demo-ch-hair-recovery";
const host = process.env.FIRESTORE_EMULATOR_HOST || "";
assert.match(host, /^127\.0\.0\.1:\d+$/u);
assert.equal(process.env.GCLOUD_PROJECT, project);
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const records = [
  ["salons/restore-fixture-a", { points: 4, salon: "restore-fixture-a" }],
  ["salons/restore-fixture-b", { points: 9, salon: "restore-fixture-b" }],
  ["haircut_records/restore-a-1", { points: 1, salon: "restore-fixture-a" }],
  ["reward_history/restore-a-1", { points: 2, salon: "restore-fixture-a" }],
];
const fields = (record) =>
  Object.fromEntries(
    Object.entries(record).map(([k, v]) => [
      k,
      typeof v === "number" ? { integerValue: String(v) } : { stringValue: v },
    ]),
  );
const request = (path, init = {}) =>
  fetch(`${base}/${path}`, {
    ...init,
    headers: { authorization: "Bearer owner", "content-type": "application/json" },
    signal: AbortSignal.timeout(10000),
  });
const phase = process.argv[2];
assert.ok(["seed", "verify"].includes(phase));
for (const [path, record] of records) {
  if (phase === "seed") {
    const res = await request(path, {
      method: "PATCH",
      body: JSON.stringify({ fields: fields(record) }),
    });
    assert.equal(res.ok, true, "emulator fixture seed failed");
  }
  const res = await request(path);
  assert.equal(res.ok, true, "emulator fixture missing");
  assert.deepEqual((await res.json()).fields, fields(record));
}
console.log(
  `Recovery fixture ${phase}: ${records.length}/${records.length} records matched exactly.`,
);
