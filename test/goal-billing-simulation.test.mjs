/*
 * Offline acceptance model only: no Firebase, network, credentials, or real data.
 * These tests specify desired invariants, not proof of a deployed implementation.
 * Values are fixture units, NOT an approved price/real transaction.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

const localMonth = (iso) => {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) throw new Error("invalid timestamp");
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  return (
    parts.find((p) => p.type === "year").value + "-" + parts.find((p) => p.type === "month").value
  );
};

// Pure model accepts an opaque, already-normalized fixture identity, not a phone number.
// Production must use the server's verified canonical customer identity; no raw phone in meter.
function eligible(visits, salon, month) {
  const identities = new Set();
  let unresolvedCancellation = false;
  for (const visit of visits) {
    if (visit.salon !== salon || !visit.confirmedAt || localMonth(visit.confirmedAt) !== month)
      continue;
    if (visit.cancelledAfterConfirmation) {
      unresolvedCancellation = true;
      continue;
    }
    if (!visit.canonicalCustomer) throw new Error("missing canonical identity");
    if (visit.status === "confirmed") identities.add(visit.canonicalCustomer);
  }
  return { count: identities.size, provisional: unresolvedCancellation };
}

// For the current Vietnam month boundary, explicit +07:00 timestamps avoid UTC rollover.
function completeCoverage(month, intervals, now) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/u.test(month)) throw new Error("invalid month");
  const [year, m] = month.split("-").map(Number);
  const next = m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
  const start = Date.parse(month + "-01T00:00:00+07:00");
  const end = Date.parse(next + "-01T00:00:00+07:00");
  if (!(Date.parse(now) >= end)) return false;
  let coveredUntil = start;
  for (const [from, to] of intervals
    .map(([a, b]) => [Date.parse(a), Date.parse(b)])
    .sort((a, b) => a[0] - b[0])) {
    if (!(to > from)) throw new Error("invalid coverage interval");
    if (from > coveredUntil) return false;
    coveredUntil = Math.max(coveredUntil, to);
    if (coveredUntil >= end) return true;
  }
  return false;
}

const october = "2026-10";
const v = (overrides = {}) => ({
  salon: "demo-A",
  canonicalCustomer: "opaque-fixture-1",
  confirmedAt: "2026-09-30T17:00:00Z",
  status: "confirmed",
  ...overrides,
});

function meterReport({ coverageComplete, requests, googleSent, billedCost }) {
  if (
    ![requests, googleSent, billedCost].every(
      (n) => n === null || (Number.isSafeInteger(n) && n >= 0),
    )
  )
    throw new Error("invalid aggregate");
  return {
    coverageComplete,
    requests,
    googleSent, // project-wide, not attributed to salon
    billedCost, // project-wide, after credits/taxes only if source says so
    requestToSentDifference:
      requests === null || googleSent === null ? null : googleSent - requests,
    salonActualCost: null, // no attribution without a separately approved basis and evidence
    reviewReady:
      coverageComplete && requests !== null && googleSent !== null && billedCost !== null,
  };
}

async function recordWithoutBlocking({ enabled, writeMetric, business }) {
  // This is a fixture of failure isolation, not the live login implementation.
  const result = await business();
  if (enabled) {
    try {
      await writeMetric();
    } catch {
      // Production must use bounded, redacted diagnostics; never reject the business result.
    }
  }
  return result;
}

function makePaymentFixture({ enabled = true, amount = 100, dueAt = "2026-11-10T00:00:00Z" } = {}) {
  const receipts = new Map();
  const invoice = { code: "DEMO-A-001", expected: amount, dueAt };
  const adjustments = [];
  const webhook = ({
    id,
    code,
    value,
    at = "2026-11-09T00:00:00Z",
    authenticated = true,
    fail = false,
  }) => {
    if (!enabled) return "disabled"; // no mutation, business remains independent
    if (!authenticated) return "unauthenticated"; // simulated signature verdict
    if (typeof id !== "string" || !id || !Number.isSafeInteger(value) || value <= 0)
      return "invalid";
    if (receipts.has(id)) {
      const old = receipts.get(id);
      return old.code === code && old.value === value && old.at === at ? "duplicate" : "conflict";
    }
    if (fail) throw new Error("simulated storage failure before durable commit");
    const matching = code === invoice.code;
    const late = new Date(at) > new Date(invoice.dueAt);
    receipts.set(id, { code, value, at, matching, late });
    return matching ? (late ? "late" : "matched") : "unallocated";
  };
  const snapshot = () => {
    const all = [...receipts.values()];
    const received = all.filter((r) => r.matching).reduce((total, r) => total + r.value, 0);
    return {
      received,
      outstanding: Math.max(0, invoice.expected - received),
      overpaid: Math.max(0, received - invoice.expected),
      unallocated: all.filter((r) => !r.matching).reduce((total, r) => total + r.value, 0),
      late: all.filter((r) => r.late).length,
      receipts: receipts.size,
    };
  };
  const adjust = ({ actor, reason, value }) => {
    if (!actor || !reason?.trim() || !Number.isSafeInteger(value) || value === 0)
      throw new Error("audit required");
    adjustments.push(Object.freeze({ actor, reason, value }));
    // Adjustment is a proposal/audit record; never rewrites bank receipts or pays out money.
  };
  const reconcile = (statement) => {
    const rows = new Map();
    for (const { id, value } of statement) {
      if (rows.has(id)) throw new Error("duplicate statement id");
      rows.set(id, value);
    }
    return {
      missingFromStatement: [...receipts.keys()].filter((id) => !rows.has(id)),
      missingFromLedger: [...rows.keys()].filter((id) => !receipts.has(id)),
      valueMismatch: [...receipts]
        .filter(([id, row]) => rows.has(id) && rows.get(id) !== row.value)
        .map(([id]) => id),
    };
  };
  return { webhook, snapshot, adjust, adjustments, reconcile };
}

test("calendar month uses Vietnam midnight, not UTC month", () => {
  assert.equal(localMonth("2026-09-30T16:59:59.999Z"), "2026-09");
  assert.equal(localMonth("2026-09-30T17:00:00Z"), october);
  assert.equal(localMonth("2026-10-31T16:59:59.999Z"), october);
  assert.equal(localMonth("2026-10-31T17:00:00Z"), "2026-11");
});
test("full coverage requires starting at midnight and no gaps until next month", () => {
  const start = "2026-09-30T17:00:00Z",
    end = "2026-10-31T17:00:00Z";
  const middle = "2026-10-15T00:00:00Z";
  assert.equal(completeCoverage(october, [[start, end]], end), true);
  assert.equal(
    completeCoverage(
      october,
      [
        [start, middle],
        [middle, end],
      ],
      end,
    ),
    true,
  );
  assert.equal(completeCoverage(october, [[middle, end]], end), false);
  assert.equal(
    completeCoverage(
      october,
      [
        [start, middle],
        ["2026-10-15T00:00:01Z", end],
      ],
      end,
    ),
    false,
  );
  assert.equal(completeCoverage(october, [[start, end]], middle), false);
});
test("counts only confirmed unique customer per salon and month", () => {
  const visits = [
    v(),
    v(),
    v({ salon: "demo-B" }),
    v({ canonicalCustomer: "opaque-fixture-2", status: "pending" }),
    v({ canonicalCustomer: "opaque-fixture-3", confirmedAt: "2026-10-31T17:00:00Z" }),
  ];
  assert.deepEqual(eligible(visits, "demo-A", october), { count: 1, provisional: false });
  assert.equal(eligible(visits, "demo-B", october).count, 1);
  assert.equal(eligible(visits, "demo-A", "2026-11").count, 1);
});
test("missing canonical identity fails rather than inventing a billable identity", () => {
  assert.throws(() => eligible([v({ canonicalCustomer: "" })], "demo-A", october));
});
test("cancellation after confirmation requires an explicit policy decision", () => {
  assert.equal(
    eligible([v({ cancelledAfterConfirmation: true })], "demo-A", october).provisional,
    true,
  );
});
test("three OTP layers remain distinct; project cost not assigned to salon", () => {
  const result = meterReport({
    coverageComplete: true,
    requests: 31,
    googleSent: 40,
    billedCost: 700,
  });
  assert.equal(result.requestToSentDifference, 9);
  assert.equal(result.salonActualCost, null);
  assert.equal(result.reviewReady, true);
});
test("partial month, missing SMS, or missing charge cannot qualify as complete evidence", () => {
  assert.equal(
    meterReport({ coverageComplete: false, requests: 0, googleSent: 0, billedCost: 0 }).reviewReady,
    false,
  );
  assert.equal(
    meterReport({ coverageComplete: true, requests: 2, googleSent: null, billedCost: 0 })
      .reviewReady,
    false,
  );
  assert.equal(
    meterReport({ coverageComplete: true, requests: 2, googleSent: 2, billedCost: null })
      .reviewReady,
    false,
  );
});
test("measurement disabled or failed does not change business result", async () => {
  let writes = 0;
  const business = async () => "login-or-points-ok";
  const writeMetric = async () => {
    writes++;
    throw new Error("fixture");
  };
  assert.equal(
    await recordWithoutBlocking({ enabled: false, writeMetric, business }),
    "login-or-points-ok",
  );
  assert.equal(writes, 0);
  assert.equal(
    await recordWithoutBlocking({ enabled: true, writeMetric, business }),
    "login-or-points-ok",
  );
  assert.equal(writes, 1);
});
const p = (overrides = {}) => ({ id: "fixture-1", code: "DEMO-A-001", value: 100, ...overrides });
test("exact incoming payment clears balance without conflating expected and received", () => {
  const f = makePaymentFixture();
  assert.equal(f.snapshot().received, 0);
  assert.equal(f.snapshot().outstanding, 100);
  assert.equal(f.webhook(p()), "matched");
  assert.equal(f.snapshot().outstanding, 0);
  assert.equal(f.snapshot().received, 100);
});
test("partial and overpaid amounts are separate", () => {
  const f = makePaymentFixture();
  f.webhook(p({ value: 60 }));
  assert.equal(f.snapshot().outstanding, 40);
  f.webhook(p({ id: "fixture-2", value: 50 }));
  assert.equal(f.snapshot().outstanding, 0);
  assert.equal(f.snapshot().overpaid, 10);
});
test("unknown or absent reference stays unallocated", () => {
  const f = makePaymentFixture();
  assert.equal(f.webhook(p({ code: "DEMO-B-999" })), "unallocated");
  assert.equal(f.webhook(p({ id: "fixture-2", code: undefined })), "unallocated");
  assert.equal(f.snapshot().received, 0);
  assert.equal(f.snapshot().unallocated, 200);
});
test("retry is idempotent; conflicting id is flagged, not overwritten", () => {
  const f = makePaymentFixture();
  assert.equal(f.webhook(p()), "matched");
  assert.equal(f.webhook(p()), "duplicate");
  assert.equal(f.webhook(p({ value: 200 })), "conflict");
  assert.equal(f.snapshot().received, 100);
  assert.equal(f.snapshot().receipts, 1);
});
test("late transfer is retained as late, not silently backdated", () => {
  const f = makePaymentFixture();
  assert.equal(f.webhook(p({ at: "2026-11-11T00:00:00Z" })), "late");
  assert.equal(f.snapshot().late, 1);
});
test("invalid authentication and invalid amount never mutate receipts", () => {
  const f = makePaymentFixture();
  assert.equal(f.webhook(p({ authenticated: false })), "unauthenticated");
  assert.equal(f.webhook(p({ value: -1 })), "invalid");
  assert.equal(f.webhook(p({ id: "" })), "invalid");
  assert.equal(f.snapshot().receipts, 0);
});
test("transient failure can retry safely without losing or duplicating receipt", () => {
  const f = makePaymentFixture();
  assert.throws(() => f.webhook(p({ fail: true })));
  assert.equal(f.snapshot().receipts, 0);
  assert.equal(f.webhook(p()), "matched");
  assert.equal(f.webhook(p()), "duplicate");
});
test("payment disabled makes no financial mutation", () => {
  const f = makePaymentFixture({ enabled: false });
  assert.equal(f.webhook(p()), "disabled");
  assert.equal(f.snapshot().receipts, 0);
});
test("manual adjustment requires actor, reason, amount and does not overwrite money received", () => {
  const f = makePaymentFixture();
  f.webhook(p());
  assert.throws(() => f.adjust({ actor: "operator-fixture", reason: "", value: 1 }));
  f.adjust({ actor: "operator-fixture", reason: "fixture discrepancy", value: 1 });
  assert.equal(f.adjustments.length, 1);
  assert.equal(f.snapshot().received, 100);
});
test("statement reconciliation finds missing and mismatched transfer records", () => {
  const f = makePaymentFixture();
  f.webhook(p());
  f.webhook(p({ id: "fixture-2" }));
  assert.deepEqual(
    f.reconcile([
      { id: "fixture-1", value: 99 },
      { id: "fixture-3", value: 100 },
    ]),
    {
      missingFromStatement: ["fixture-2"],
      missingFromLedger: ["fixture-3"],
      valueMismatch: ["fixture-1"],
    },
  );
  assert.throws(() =>
    f.reconcile([
      { id: "fixture-1", value: 100 },
      { id: "fixture-1", value: 100 },
    ]),
  );
});
