import { deleteApp, getApps } from "firebase-admin/app";
import { Timestamp, getFirestore } from "firebase-admin/firestore";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildNameSearchPrefixes } from "../src/customerSearch";
import {
  adjustSalonCustomerPoints,
  getSalonCustomerDetails,
  listRedeemableCustomerRewards,
  lookupRewardCode,
  previewSalonWheel,
  listStaffActiveSessions,
  spinSalonWheel,
  redeemRewardCode,
  searchSalonCustomers,
} from "../src/index";
import { requireFirestoreEmulator } from "./emulatorEnvironment";

const { emulatorHost, projectId } = requireFirestoreEmulator();
const db = getFirestore();

const SALON_A = "salon-a";
const SALON_B = "salon-b";
const BRANCH_A1 = "branch-a1";
const BRANCH_A2 = "branch-a2";
const BRANCH_B1 = "branch-b1";

describe("adversarial tenant access", () => {
  beforeEach(async () => {
    const response = await fetch(
      `http://${emulatorHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      throw new Error(`Cannot clear Firestore emulator: HTTP ${response.status}`);
    }
    await seedFixture();
  });

  afterAll(async () => {
    await Promise.all(getApps().map((app) => deleteApp(app)));
  });

  describe("owner manual point adjustment", () => {
    const input = {
      salonId: SALON_A,
      customerId: "customer-a1",
      expectedPoints: 6,
      delta: 2,
      reason: "Điều chỉnh nhầm điểm",
      idempotencyKey: "fixture-point-adjustment-1",
    };

    it("adds or subtracts once, records the reason and leaves the visit cooldown unchanged", async () => {
      const customer = db.doc("customers/customer-a1");
      const nextEligible = Timestamp.fromMillis(Date.now() + 60_000);
      await customer.update({ points: 6, nextPointEligibleAt: nextEligible });
      const first = await adjustSalonCustomerPoints.run(requestFor("owner-a", input));
      expect(first).toMatchObject({
        pointsBefore: 6,
        pointsAfter: 8,
        currentPoints: 8,
        alreadyProcessed: false,
      });
      const retry = await adjustSalonCustomerPoints.run(requestFor("owner-a", input));
      expect(retry).toMatchObject({ pointsAfter: 8, currentPoints: 8, alreadyProcessed: true });
      await expect(
        adjustSalonCustomerPoints.run(requestFor("owner-a", { ...input, delta: 3 })),
      ).rejects.toMatchObject({ code: "already-exists" });
      const subtract = await adjustSalonCustomerPoints.run(
        requestFor("owner-a", {
          ...input,
          expectedPoints: 8,
          delta: -3,
          idempotencyKey: "fixture-point-adjustment-2",
        }),
      );
      expect(subtract.pointsAfter).toBe(5);
      expect((await customer.get()).data()?.nextPointEligibleAt.toMillis()).toBe(
        nextEligible.toMillis(),
      );
      const audit = await db
        .collection("audit_events")
        .where("salonId", "==", SALON_A)
        .where("action", "==", "customer.points_adjusted")
        .get();
      expect(audit.size).toBe(2);
      expect(audit.docs.map((doc) => doc.data())).toContainEqual(
        expect.objectContaining({
          targetId: "customer-a1",
          actorUid: "owner-a",
          before: { points: 6 },
          after: { points: 8 },
          metadata: { delta: 2, reason: input.reason },
        }),
      );
      expect((await db.collection("point_requests").get()).size).toBe(0);
    });

    it("blocks staff, other salons, stale balance, missing reason, and negative balance", async () => {
      await db.doc("customers/customer-a1").update({ points: 6 });
      await expect(
        adjustSalonCustomerPoints.run(requestFor("staff-a1", input)),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        adjustSalonCustomerPoints.run(
          requestFor("owner-a", { ...input, customerId: "customer-b1" }),
        ),
      ).rejects.toMatchObject({ code: "not-found" });
      await expect(
        adjustSalonCustomerPoints.run(requestFor("owner-a", { ...input, expectedPoints: 7 })),
      ).rejects.toMatchObject({ code: "failed-precondition" });
      await expect(
        adjustSalonCustomerPoints.run(requestFor("owner-a", { ...input, reason: " " })),
      ).rejects.toMatchObject({ code: "invalid-argument" });
      await expect(
        adjustSalonCustomerPoints.run(requestFor("owner-a", { ...input, delta: 101 })),
      ).rejects.toMatchObject({ code: "invalid-argument" });
      await expect(
        adjustSalonCustomerPoints.run(requestFor("owner-a", { ...input, expectedPoints: "6" })),
      ).rejects.toMatchObject({ code: "invalid-argument" });
      await expect(
        adjustSalonCustomerPoints.run(
          requestFor("owner-a", { ...input, customerId: "unsafe/path" }),
        ),
      ).rejects.toMatchObject({ code: "invalid-argument" });
      await expect(
        adjustSalonCustomerPoints.run(requestFor("owner-a", { ...input, delta: -7 })),
      ).rejects.toMatchObject({ code: "failed-precondition" });
      expect((await db.doc("customers/customer-a1").get()).data()?.points).toBe(6);
    });
  });

  describe("redeem from customer search without a code", () => {
    const selection = {
      salonId: SALON_A,
      branchId: BRANCH_A1,
      customerId: "customer-a1",
      phoneLast4: "1111",
    };
    const redemption = {
      ...selection,
      rewardId: "reward-a1",
      idempotencyKey: "direct-redemption-fixture-1",
    };

    it("validates request identifiers and can look past a page of expired rewards", async () => {
      await expect(
        listRedeemableCustomerRewards.run(
          requestFor("owner-a", { ...selection, customerId: "unsafe/path" }),
        ),
      ).rejects.toMatchObject({ code: "invalid-argument" });
      await expect(
        listRedeemableCustomerRewards.run(
          requestFor("owner-a", { ...selection, phoneLast4: "11" }),
        ),
      ).rejects.toMatchObject({ code: "invalid-argument" });
      const batch = db.batch();
      for (let n = 0; n < 25; n += 1) {
        batch.set(db.doc(`reward_history/expired-${String(n).padStart(2, "0")}`), {
          salonId: SALON_A,
          customerId: "customer-a1",
          status: "unused",
          expiresAt: Timestamp.fromMillis(Date.now() - 1000),
        });
      }
      await batch.commit();
      const first = await listRedeemableCustomerRewards.run(requestFor("owner-a", selection));
      expect(first).toEqual({ rewards: [], nextCursor: "expired-24" });
      const next = await listRedeemableCustomerRewards.run(
        requestFor("owner-a", { ...selection, cursor: first.nextCursor }),
      );
      expect(next.rewards.map((reward) => reward.id)).toContain("reward-a1");
      expect(next.nextCursor).toBeNull();
    });

    it("redeems only the chosen customer's reward, safely replays a retry and never returns its code", async () => {
      const first = await redeemRewardCode.run(requestFor("staff-a1", redemption));
      expect(first).toMatchObject({
        rewardId: "reward-a1",
        alreadyRedeemed: false,
        usedBranchId: BRANCH_A1,
      });
      expect(first.rewardCode).toBe("");
      const retry = await redeemRewardCode.run(requestFor("staff-a1", redemption));
      expect(retry).toMatchObject({ rewardId: "reward-a1", alreadyRedeemed: true });
      await expect(
        redeemRewardCode.run(
          requestFor("staff-a1", { ...redemption, idempotencyKey: "direct-redemption-fixture-2" }),
        ),
      ).rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("lists only usable gifts without codes after the customer and branch are verified", async () => {
      await db
        .doc("reward_history/reward-a1-a2")
        .update({ redemptionScope: "branches", allowedBranchIds: [BRANCH_A2] });
      await seedReward(
        "reward-expired-direct",
        SALON_A,
        BRANCH_A1,
        "customer-a1",
        "HC-EXPIRED-DIRECT",
        Timestamp.now(),
        {
          expiresAt: Timestamp.fromMillis(Date.now() - 1000),
        },
      );
      const result = await listRedeemableCustomerRewards.run(requestFor("staff-a1", selection));
      expect(result.rewards).toEqual([expect.objectContaining({ id: "reward-a1" })]);
      expect(result.rewards[0]).not.toHaveProperty("rewardCode");
      await expect(
        listRedeemableCustomerRewards.run(requestFor("staff-a1-view-only", selection)),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        listRedeemableCustomerRewards.run(
          requestFor("staff-a1", { ...selection, branchId: BRANCH_A2 }),
        ),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        listRedeemableCustomerRewards.run(
          requestFor("owner-a", { ...selection, phoneLast4: "9999" }),
        ),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        listRedeemableCustomerRewards.run(
          requestFor("owner-a", { ...selection, customerId: "customer-b1", phoneLast4: "3333" }),
        ),
      ).rejects.toMatchObject({ code: "not-found" });
    });

    it("does not redeem a different customer's reward, a wrong suffix, or a restricted reward", async () => {
      await expect(
        redeemRewardCode.run(requestFor("owner-a", { ...redemption, rewardId: "reward-a2" })),
      ).rejects.toMatchObject({ code: "failed-precondition" });
      await expect(
        redeemRewardCode.run(requestFor("staff-a1", { ...redemption, phoneLast4: "9999" })),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        redeemRewardCode.run(requestFor("staff-a1-view-only", redemption)),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        redeemRewardCode.run(
          requestFor("staff-a1", {
            ...redemption,
            customerId: "customer-a2",
            phoneLast4: "2222",
            rewardId: "reward-restricted-a2",
          }),
        ),
      ).rejects.toMatchObject({ code: "failed-precondition" });
      expect((await db.doc("reward_history/reward-a1").get()).data()?.status).toBe("unused");
    });
  });

  describe("counter wheel", () => {
    const input = {
      salonId: SALON_A,
      branchId: BRANCH_A1,
      customerId: "customer-a1",
      expectedPoints: 10,
      configVersion: 8,
      idempotencyKey: "counter-spin-fixture-one",
    };
    const customer = db.doc("customers/customer-a1");
    const wheel = db.doc(`lucky_wheel/${SALON_A}`);
    beforeEach(async () => {
      await customer.update({ points: 10 });
      await wheel.set({
        requiredPoints: 5,
        configVersion: 8,
        deductPointsAfterSpin: false,
        slots: [
          { slotId: "off", label: "Tắt", active: false, type: "reward", weight: 20 },
          { slotId: "gift", label: "Gội đầu", active: true, type: "reward", weight: 1 },
        ],
      });
    });

    it("shows the assigned counter's enabled labels before customer selection without points or draw", async () => {
      const load = (uid: string, branchId = BRANCH_A1, salonId = SALON_A) =>
        previewSalonWheel.run(requestFor(uid, { salonId, branchId, displayOnly: true }));
      const before = (await db.collection("reward_history").get()).size;
      await expect(load("staff-a1")).resolves.toEqual({
        configVersion: 8,
        requiredPoints: 5,
        slots: [{ slotId: "gift", label: "Gội đầu" }],
      });
      await expect(load("staff-a1", BRANCH_A2)).rejects.toMatchObject({
        code: "permission-denied",
      });
      await expect(load("staff-a1", BRANCH_B1, SALON_B)).rejects.toMatchObject({
        code: "permission-denied",
      });
      await expect(load("staff-a1-view-only")).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        previewSalonWheel.run(requestFor("staff-a1", { salonId: SALON_A, branchId: BRANCH_A1 })),
      ).rejects.toMatchObject({ code: "invalid-argument" });
      await db.doc(`salons/${SALON_A}`).update({ allowWebWheel: false });
      await expect(load("staff-a1")).rejects.toMatchObject({ code: "failed-precondition" });
      expect((await db.collection("reward_history").get()).size).toBe(before);
      expect((await customer.get()).get("points")).toBe(10);
    });

    it("charges once, even on concurrent retry, and issues a gift visible on the selected profile", async () => {
      const run = () => spinSalonWheel.run(requestFor("staff-a1", input));
      const [first, retry] = await Promise.all([run(), run()]);
      expect(retry).toEqual(first);
      expect(first).toMatchObject({
        pointsAfter: 5,
        isWinning: true,
        selectedSlotId: "gift",
        rewardName: "Gội đầu",
      });
      expect(first).not.toHaveProperty("rewardCode");
      const gift = await db.doc(`reward_history/${first.rewardId}`).get();
      expect(gift.data()).toMatchObject({
        salonId: SALON_A,
        customerId: "customer-a1",
        branchId: BRANCH_A1,
        operatorUid: "staff-a1",
        status: "unused",
        pointsSpent: 5,
      });
      expect(gift.get("rewardCode")).toBeTruthy();
      const list = await listRedeemableCustomerRewards.run(
        requestFor("owner-a", { ...input, phoneLast4: "1111" }),
      );
      expect(list.rewards).toContainEqual(expect.objectContaining({ id: first.rewardId }));
      await expect(
        spinSalonWheel.run(
          requestFor("staff-a1", { ...input, idempotencyKey: "counter-spin-fixture-two" }),
        ),
      ).rejects.toMatchObject({ code: "failed-precondition" });
      await expect(
        spinSalonWheel.run(requestFor("staff-a1", { ...input, expectedPoints: 5 })),
      ).rejects.toMatchObject({ code: "already-exists" });
      expect((await customer.get()).get("points")).toBe(5);
    });

    it("does not let two operators spend the same confirmed balance", async () => {
      const before = (await db.collection("reward_history").get()).size;
      const outcomes = await Promise.allSettled([
        spinSalonWheel.run(requestFor("staff-a1", input)),
        spinSalonWheel.run(
          requestFor("owner-a", { ...input, idempotencyKey: "other-counter-fixture" }),
        ),
      ]);
      expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(outcomes).toContainEqual(
        expect.objectContaining({
          status: "rejected",
          reason: expect.objectContaining({ code: "failed-precondition" }),
        }),
      );
      expect((await customer.get()).get("points")).toBe(5);
      expect((await db.collection("reward_history").get()).size).toBe(before + 1);
    });

    it("records a no-prize owner spin without issuing a gift, and permits a zero balance", async () => {
      await wheel.update({
        slots: [{ slotId: "empty", label: "Lần sau", type: "no_prize", active: true, weight: 1 }],
      });
      await customer.update({ points: 5 });
      const result = await spinSalonWheel.run(
        requestFor("owner-a", { ...input, branchId: undefined, expectedPoints: 5 }),
      );
      expect(result).toMatchObject({ pointsAfter: 0, isWinning: false });
      expect((await db.doc(`reward_history/${result.rewardId}`).get()).data()).toMatchObject({
        pointsSpent: 5,
        status: "no_prize",
        rewardCode: null,
      });
      expect((await customer.get()).get("points")).toBe(0);
    });

    it("rejects invalid identities, disabled wheels, stale versions and insufficient points without any charge", async () => {
      const size = (await db.collection("reward_history").get()).size;
      const run = (uid: string, fields: Record<string, unknown> = {}) =>
        spinSalonWheel.run(requestFor(uid, { ...input, ...fields }));
      await db.doc("users/staff-a1-view-only").update({ canAwardPointsDirectly: true });
      await expect(run("staff-a1-view-only")).rejects.toMatchObject({ code: "permission-denied" });
      await expect(run("staff-a1", { branchId: BRANCH_A2 })).rejects.toMatchObject({
        code: "permission-denied",
      });
      await expect(run("owner-a", { customerId: "customer-b1" })).rejects.toMatchObject({
        code: "not-found",
      });
      await expect(run("owner-a", { configVersion: 7 })).rejects.toMatchObject({
        code: "failed-precondition",
      });
      await expect(run("owner-a", { configVersion: undefined })).rejects.toMatchObject({
        code: "invalid-argument",
      });
      await expect(run("owner-a", { expectedPoints: undefined })).rejects.toMatchObject({
        code: "invalid-argument",
      });
      await wheel.update({ requiredPoints: 0 });
      await expect(run("owner-a")).rejects.toMatchObject({ code: "failed-precondition" });
      await wheel.update({ requiredPoints: 11 });
      await expect(run("owner-a")).rejects.toMatchObject({ code: "failed-precondition" });
      await wheel.update({ requiredPoints: 5 });
      await db.doc(`salons/${SALON_A}`).update({ allowWebWheel: false });
      await expect(run("owner-a")).rejects.toMatchObject({ code: "failed-precondition" });
      expect((await customer.get()).get("points")).toBe(10);
      expect((await db.collection("reward_history").get()).size).toBe(size);
    });
  });

  describe("private staff queue", () => {
    it("limits raw legacy data to the owner and scopes the active queue to the assigned branch", async () => {
      const data = { salonId: SALON_A, branchId: BRANCH_A1 };
      const row = {
        ...data,
        customerId: "customer-a1",
        customerSummary: {
          name: "Khách 1111",
          phone: "0900001111",
          phoneLast4: "1111",
          points: 4,
          allowPhoto: true,
        },
        note: "gọi 0900001111",
        createdAt: Timestamp.now(),
        status: "pending_approval",
        approvalMode: "staff_confirmation",
        photoConsentGranted: true,
        pointsRequested: 2,
        internal: "0900001111",
      };
      await db.doc("chair_sessions/active-private").set(row);
      await db.doc("chair_sessions/inactive-private").set({ ...row, status: "completed" });
      await db.doc("chair_sessions/other-private").set({ ...row, branchId: BRANCH_A2 });
      const response = await listStaffActiveSessions.run(requestFor("staff-a1", data));
      expect(response.sessions.find((x) => x.id === "active-private")).toMatchObject({
        customer: { name: "Khách 111", phoneLast3: "111", points: 4 },
        photoConsentGranted: true,
        pointsRequested: 2,
      });
      expect(JSON.stringify(response)).not.toMatch(
        /0900001111|Khách 1111|phoneLast4|other-private|inactive-private/,
      );
      await expect(
        listStaffActiveSessions.run(requestFor("staff-a1", { ...data, branchId: BRANCH_A2 })),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        listStaffActiveSessions.run(
          requestFor("staff-a1", { salonId: SALON_B, branchId: BRANCH_B1 }),
        ),
      ).rejects.toMatchObject({ code: "permission-denied" });
    });
  });

  describe("searchSalonCustomers", () => {
    it("projects three digits in staff search and details, but not four even in the automatic name", async () => {
      await db.doc("customers/customer-a1").update({ name: "Khách 1111", phone: "0900001111" });
      const data = { salonId: SALON_A, branchId: BRANCH_A1 };
      const result = await searchSalonCustomers.run(
        requestFor("staff-a1", { ...data, term: "111" }),
      );
      const details = await getSalonCustomerDetails.run(
        requestFor("staff-a1", { ...data, customerId: "customer-a1" }),
      );
      for (const row of [result.customers[0], details.customer]) {
        expect(row).toMatchObject({ phoneLast3: "111", name: "Khách 111" });
        expect(row).not.toHaveProperty("phone");
        expect(row).not.toHaveProperty("phoneLast4");
      }
      for (const term of ["1111", "Khách 1111", "0900001111"])
        await expect(
          searchSalonCustomers.run(requestFor("staff-a1", { ...data, term })),
        ).rejects.toMatchObject({ code: "invalid-argument" });
    });

    it("uses only a confirmed three-digit staff suffix when viewing and redeeming a specific gift", async () => {
      const picked = {
        salonId: SALON_A,
        branchId: BRANCH_A1,
        customerId: "customer-a1",
        phoneLast3: "111",
      };
      const page = await listRedeemableCustomerRewards.run(requestFor("staff-a1", picked));
      expect(page.rewards.some((r) => r.id === "reward-a1")).toBe(true);
      await expect(
        listRedeemableCustomerRewards.run(requestFor("staff-a1", { ...picked, phoneLast3: "333" })),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        listRedeemableCustomerRewards.run(requestFor("owner-a", picked)),
      ).rejects.toMatchObject({ code: "invalid-argument" });
      await db.doc("customers/customer-a1").update({ name: "Khách 1111" });
      const redeemed = await redeemRewardCode.run(
        requestFor("staff-a1", {
          ...picked,
          rewardId: "reward-a1",
          idempotencyKey: "fixture-three-digit-gift",
        }),
      );
      expect(redeemed.customerName).toBe("Khách 111");
    });

    it("returns full phones only to the owner, including wheel and short searches in their salon", async () => {
      await db.doc("customers/customer-a1").update({ phone: "+84900001111", name: "Khách 1111" });
      await db.doc("customers/customer-a2").update({ phone: "0901111111", phoneLast4: "1111" });
      await db.doc("customers/customer-b1").update({ phone: "0900001111", phoneLast4: "1111" });
      const input = { salonId: SALON_A, branchId: BRANCH_A1, wheelLookup: true };
      for (const term of ["customer a1"]) {
        const page = await searchSalonCustomers.run(requestFor("staff-a1", { ...input, term }));
        expect(page.customers).toHaveLength(1);
        expect(page.customers[0]).toMatchObject({
          id: "customer-a1",
          name: "Khách 111",
          phoneLast3: "111",
        });
        expect(page.customers[0]).not.toHaveProperty("phone");
      }
      const suffix = await searchSalonCustomers.run(
        requestFor("owner-a", { ...input, term: "111" }),
      );
      expect(suffix.customers).toHaveLength(2);
      expect(suffix.customers.map((c) => c.phone)).toEqual(["+84900001111", "0901111111"]);
      for (const uid of ["owner-a", "staff-a1"]) {
        const found = await searchSalonCustomers.run(
          requestFor(uid, { ...input, wheelLookup: false, term: "111" }),
        );
        expect(found.customers.map((c) => c.id)).toEqual(["customer-a1", "customer-a2"]);
        if (uid === "owner-a") {
          expect(found.customers.map((c) => c.phone)).toEqual(["+84900001111", "0901111111"]);
        } else {
          for (const customer of found.customers) expect(customer).not.toHaveProperty("phone");
        }
      }
      await expect(
        searchSalonCustomers.run(requestFor("staff-a1-view-only", { ...input, term: "111" })),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        searchSalonCustomers.run(requestFor("owner-a", { ...input, term: "1111" })),
      ).rejects.toMatchObject({ code: "invalid-argument" });
    });

    it("checks eligibility without ever drawing a slot or creating a reward", async () => {
      const wheel = db.doc(`lucky_wheel/${SALON_A}`);
      await wheel.set({
        configVersion: 8,
        requiredPoints: 5,
        deductPointsAfterSpin: true,
        slots: [
          { slotId: "off", label: "Tắt", active: false, type: "reward", weight: 20 },
          { slotId: "gift", label: "Gội đầu", active: true, type: "reward", weight: 1 },
        ],
      });
      const customer = db.doc("customers/customer-a1");
      const input = { salonId: SALON_A, branchId: BRANCH_A1, customerId: "customer-a1" };
      const spin = { ...input, spin: true, configVersion: 8 };
      const before = (await db.collection("reward_history").get()).size;
      const check = await previewSalonWheel.run(requestFor("staff-a1", input));
      expect(check).toMatchObject({
        points: 1,
        requiredPoints: 5,
        slots: [{ slotId: "gift", label: "Gội đầu" }],
        selectedSlotId: null,
      });
      expect(check.slots[0]).not.toHaveProperty("weight");
      await customer.update({ points: 5 });
      const result = await previewSalonWheel.run(requestFor("owner-a", spin));
      expect(result.selectedSlotId).toBeNull();
      expect((await customer.get()).get("points")).toBe(5);
      expect((await db.collection("reward_history").get()).size).toBe(before);
      await customer.update({ points: 4 });
      expect(await previewSalonWheel.run(requestFor("staff-a1", spin))).toMatchObject({
        points: 4,
        selectedSlotId: null,
      });
      await customer.update({ points: 8 });
      await wheel.update({ configVersion: 9, requiredPoints: 7 });
      expect(await previewSalonWheel.run(requestFor("owner-a", spin))).toMatchObject({
        configVersion: 9,
        selectedSlotId: null,
      });
      await expect(
        previewSalonWheel.run(requestFor("staff-a1-view-only", spin)),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        previewSalonWheel.run(requestFor("staff-a1", { ...spin, branchId: BRANCH_A2 })),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        previewSalonWheel.run(requestFor("owner-a", { ...spin, customerId: "customer-b1" })),
      ).rejects.toMatchObject({ code: "not-found" });
      await db.doc(`salons/${SALON_A}`).update({ allowWebWheel: false });
      await expect(previewSalonWheel.run(requestFor("owner-a", input))).rejects.toMatchObject({
        code: "failed-precondition",
      });
    });

    it("paginates the last three digits across prefixes without crossing salons", async () => {
      const ids = ["0", "2", "4", "5", "6", "9"];
      await Promise.all(
        ids.map((digit) =>
          db.doc(`customers/short-${digit}`).set({
            salonId: SALON_A,
            name: "Lan",
            phoneLast4: `${digit}007`,
          }),
        ),
      );
      await db.doc("customers/customer-b1").update({ phoneLast4: "5007" });
      const input = { salonId: SALON_A, branchId: BRANCH_A1, term: "007", pageSize: 5 };
      for (const uid of ["owner-a", "staff-a1"]) {
        const first = await searchSalonCustomers.run(requestFor(uid, input));
        expect(first.nextCursor).toBe("short-6");
        const last = await searchSalonCustomers.run(
          requestFor(uid, { ...input, cursor: first.nextCursor }),
        );
        expect([...first.customers, ...last.customers].map((row) => row.id)).toEqual(
          ids.map((id) => `short-${id}`),
        );
        expect(last.nextCursor).toBeNull();
        expect(first.customers[0]).not.toHaveProperty("phone");
      }
      await expect(
        searchSalonCustomers.run(requestFor("staff-a1", { ...input, branchId: BRANCH_A2 })),
      ).rejects.toMatchObject({ code: "permission-denied" });
      await expect(
        searchSalonCustomers.run(requestFor("owner-a", { ...input, term: "07" })),
      ).rejects.toMatchObject({ code: "invalid-argument" });
    });

    it("allows an owner to search customers in the authenticated salon", async () => {
      const result = await searchSalonCustomers.run(
        requestFor("owner-a", { salonId: SALON_A, term: "1111" }),
      );

      expect(result.customers).toHaveLength(1);
      expect(result.customers[0]).toMatchObject({ id: "customer-a1", phoneLast4: "1111" });
    });

    it("rejects an owner who submits another salon id", async () => {
      await expect(
        searchSalonCustomers.run(requestFor("owner-a", { salonId: SALON_B, term: "3333" })),
      ).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("does not expose a customer from another salon", async () => {
      const [ownerResult, staffResult] = await Promise.all([
        searchSalonCustomers.run(requestFor("owner-a", { salonId: SALON_A, term: "3333" })),
        searchSalonCustomers.run(
          requestFor("staff-a1", {
            salonId: SALON_A,
            branchId: BRANCH_A1,
            term: "333",
          }),
        ),
      ]);

      expect(ownerResult.customers).toEqual([]);
      expect(staffResult.customers).toEqual([]);
    });

    it("keeps a moved customer searchable while restricting branch data", async () => {
      const phoneResult = await searchSalonCustomers.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          term: "111",
        }),
      );
      const nameResult = await searchSalonCustomers.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          term: "customer a1",
        }),
      );

      for (const result of [phoneResult, nameResult]) {
        expect(result.customers).toHaveLength(1);
        expect(result.customers[0]).toMatchObject({
          id: "customer-a1",
          phoneLast3: "111",
          detailsLoaded: false,
        });
        expect(result.customers[0]).not.toHaveProperty("phone");
        expect(result.customers[0].recentRecords).toEqual([]);
        expect(result.customers[0].branchVisits).toEqual([]);
        expect(result.customers[0].rewardHistory).toEqual([]);
        expect(result.customers[0].unusedRewards).toEqual([]);
      }

      const details = await getSalonCustomerDetails.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          customerId: "customer-a1",
        }),
      );
      expect(details.customer.recentRecords).toEqual([
        expect.objectContaining({
          id: "record-a1",
          branchId: BRANCH_A1,
          note: "A1 note",
          photoUrls: [],
        }),
      ]);
      expect(details.customer.recentRecords).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ note: "A2 private note" })]),
      );
      expect(details.customer.branchVisits).toEqual([]);
      expect(details.customer.rewardHistory).toEqual([]);
      expect(details.customer.unusedRewards).toEqual([
        expect.objectContaining({ id: "reward-a1", branchId: BRANCH_A1, rewardCode: "HC-A1" }),
      ]);
      expect(details.customer.unusedRewards).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ id: "reward-a1-a2" })]),
      );
    });

    it("returns shared customer data without exposing another branch's business data", async () => {
      const result = await searchSalonCustomers.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          term: "222",
        }),
      );

      expect(result.customers).toHaveLength(1);
      expect(result.customers[0]).toMatchObject({ id: "customer-a2", phoneLast3: "222" });
      expect(result.customers[0]).not.toHaveProperty("phone");
      expect(result.customers[0].recentRecords).toEqual([]);
      expect(result.customers[0].branchVisits).toEqual([]);
      expect(result.customers[0].rewardHistory).toEqual([]);
      expect(result.customers[0].unusedRewards).toEqual([]);

      const details = await getSalonCustomerDetails.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          customerId: "customer-a2",
        }),
      );
      expect(details.customer.recentRecords).toEqual([]);
      expect(details.customer.unusedRewards).toEqual([]);
    });

    it("does not expose reward codes to staff without redemption permission", async () => {
      const result = await searchSalonCustomers.run(
        requestFor("staff-a1-view-only", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          term: "111",
        }),
      );

      expect(result.customers).toHaveLength(1);
      expect(result.customers[0].unusedRewards).toEqual([]);

      const details = await getSalonCustomerDetails.run(
        requestFor("staff-a1-view-only", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          customerId: "customer-a1",
        }),
      );
      expect(details.customer.unusedRewards).toEqual([]);
    });

    it("keeps legacy customers without lastBranchId searchable and branch-scoped", async () => {
      const result = await searchSalonCustomers.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          term: "444",
        }),
      );

      expect(result.customers).toHaveLength(1);
      expect(result.customers[0]).toMatchObject({ id: "customer-legacy", phoneLast3: "444" });
      expect(result.customers[0]).not.toHaveProperty("phone");
      expect(result.customers[0].recentRecords).toEqual([]);

      const details = await getSalonCustomerDetails.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          customerId: "customer-legacy",
        }),
      );
      expect(details.customer.recentRecords).toEqual([
        expect.objectContaining({
          id: "record-legacy-a1",
          branchId: BRANCH_A1,
          note: "Legacy A1 note",
        }),
      ]);
      expect(details.customer.recentRecords).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ note: "Legacy A2 private note" })]),
      );
      expect(details.customer.unusedRewards).toEqual([]);
    });

    it("keeps full owner history and supports branch-scoped owner views", async () => {
      const salonResult = await searchSalonCustomers.run(
        requestFor("owner-a", { salonId: SALON_A, term: "1111" }),
      );
      const branchResult = await searchSalonCustomers.run(
        requestFor("owner-a", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          term: "1111",
        }),
      );
      const salonDetails = await getSalonCustomerDetails.run(
        requestFor("owner-a", { salonId: SALON_A, customerId: "customer-a1" }),
      );
      const branchDetails = await getSalonCustomerDetails.run(
        requestFor("owner-a", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          customerId: "customer-a1",
        }),
      );

      expect(salonResult.customers).toHaveLength(1);
      expect(salonResult.customers[0].recentRecords).toEqual([]);
      expect(salonDetails.customer.recentRecords).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: "record-a1", branchId: BRANCH_A1 }),
          expect.objectContaining({ id: "record-a1-a2", branchId: BRANCH_A2 }),
        ]),
      );
      expect(salonDetails.customer.branchVisits).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ branchId: BRANCH_A1 }),
          expect.objectContaining({ branchId: BRANCH_A2 }),
        ]),
      );
      expect(salonDetails.customer.rewardHistory).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: "reward-a1", rewardCode: "HC-A1" }),
          expect.objectContaining({ id: "reward-a1-a2", rewardCode: "HC-A1-A2" }),
        ]),
      );

      expect(branchResult.customers).toHaveLength(1);
      expect(branchDetails.customer.recentRecords).toEqual([
        expect.objectContaining({ id: "record-a1", branchId: BRANCH_A1 }),
      ]);
      expect(branchDetails.customer.branchVisits).toEqual([
        expect.objectContaining({ branchId: BRANCH_A1 }),
      ]);
      expect(branchDetails.customer.rewardHistory).toEqual([
        expect.objectContaining({ id: "reward-a1", rewardCode: "HC-A1" }),
      ]);
    });

    it("rejects staff that submits an unassigned branch", async () => {
      await expect(
        searchSalonCustomers.run(
          requestFor("staff-a1", {
            salonId: SALON_A,
            branchId: BRANCH_A2,
            term: "222",
          }),
        ),
      ).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("rejects a non-manager user", async () => {
      await expect(
        searchSalonCustomers.run(
          requestFor("customer-user", {
            salonId: SALON_A,
            branchId: BRANCH_A1,
            term: "1111",
          }),
        ),
      ).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("rejects an unauthenticated caller", async () => {
      await expect(
        searchSalonCustomers.run(
          unauthenticatedRequest({ salonId: SALON_A, branchId: BRANCH_A1, term: "1111" }),
        ),
      ).rejects.toMatchObject({ code: "unauthenticated" });
    });
  });

  describe("lookupRewardCode", () => {
    it("allows staff to inspect a reward in the assigned branch", async () => {
      const result = await lookupRewardCode.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          rewardCode: "HC-A1",
        }),
      );

      expect(result).toMatchObject({
        found: true,
        rewardId: "reward-a1",
        rewardCode: "HC-A1",
      });
    });

    it("allows a salon-wide reward from another branch in the same salon", async () => {
      const result = await lookupRewardCode.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          rewardCode: "HC-A2",
        }),
      );

      expect(result).toMatchObject({
        found: true,
        status: "unused",
        sourceBranchId: BRANCH_A2,
        redemptionScope: "salon",
        redeemableAtBranch: true,
        reason: "OK",
      });
    });

    it("does not expose a reward from another salon to staff", async () => {
      const result = await lookupRewardCode.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          rewardCode: "HC-B1",
        }),
      );

      expect(result).toMatchObject({ found: false, status: "not_found" });
    });

    it("does not expose a reward from another salon to an owner", async () => {
      const result = await lookupRewardCode.run(
        requestFor("owner-a", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          rewardCode: "HC-B1",
        }),
      );

      expect(result).toMatchObject({ found: false, status: "not_found" });
    });

    it("rejects a non-manager user", async () => {
      await expect(
        lookupRewardCode.run(
          requestFor("customer-user", {
            salonId: SALON_A,
            branchId: BRANCH_A1,
            rewardCode: "HC-A1",
          }),
        ),
      ).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("rejects an unauthenticated caller", async () => {
      await expect(
        lookupRewardCode.run(
          unauthenticatedRequest({
            salonId: SALON_A,
            branchId: BRANCH_A1,
            rewardCode: "HC-A1",
          }),
        ),
      ).rejects.toMatchObject({ code: "unauthenticated" });
    });

    it("returns the same public status for an unknown and an out-of-salon code", async () => {
      const unknown = await lookupRewardCode.run(
        requestFor("owner-a", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          rewardCode: "HC-UNKNOWN",
        }),
      );
      const otherSalon = await lookupRewardCode.run(
        requestFor("owner-a", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          rewardCode: "HC-B1",
        }),
      );

      expect(pickLookupStatus(unknown)).toEqual(pickLookupStatus(otherSalon));
    });
  });

  describe("redeemRewardCode", () => {
    it("allows salon-wide redemption at another active branch in the same salon", async () => {
      const result = await redeemRewardCode.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          rewardCode: "HC-A2",
          idempotencyKey: "cross-branch-redeem-0001",
        }),
      );

      expect(result).toMatchObject({ usedBranchId: BRANCH_A1, alreadyRedeemed: false });
      expect((await db.collection("reward_history").doc("reward-a2").get()).data()).toMatchObject({
        status: "used",
        usedBranchId: BRANCH_A1,
      });
    });

    it("rejects a branch-restricted reward during lookup and redeem", async () => {
      const lookup = await lookupRewardCode.run(
        requestFor("staff-a1", {
          salonId: SALON_A,
          branchId: BRANCH_A1,
          rewardCode: "HC-RESTRICTED-A2",
        }),
      );
      expect(lookup).toMatchObject({
        found: true,
        redeemableAtBranch: false,
        reason: "WRONG_BRANCH",
      });
      await expect(
        redeemRewardCode.run(
          requestFor("staff-a1", {
            salonId: SALON_A,
            branchId: BRANCH_A1,
            rewardCode: "HC-RESTRICTED-A2",
            idempotencyKey: "restricted-redeem-0001",
          }),
        ),
      ).rejects.toMatchObject({ details: { errorCode: "INVALID_BRANCH" } });
    });

    it("keeps a repeated redemption idempotent", async () => {
      const input = {
        salonId: SALON_A,
        branchId: BRANCH_A1,
        rewardCode: "HC-A1",
        idempotencyKey: "same-redeem-request-0001",
      };
      const first = await redeemRewardCode.run(requestFor("staff-a1", input));
      const repeated = await redeemRewardCode.run(requestFor("staff-a1", input));

      expect(first.alreadyRedeemed).toBe(false);
      expect(repeated.alreadyRedeemed).toBe(true);
      expect((await db.collection("reward_history").doc("reward-a1").get()).data()).toMatchObject({
        status: "used",
        usedBranchId: BRANCH_A1,
      });
    });
  });
});

async function seedFixture() {
  const now = Timestamp.now();
  await Promise.all([
    db.collection("salons").doc(SALON_A).set({
      name: "Salon A",
      ownerId: "owner-a",
      status: "active",
      isActive: true,
    }),
    db.collection("salons").doc(SALON_B).set({
      name: "Salon B",
      ownerId: "owner-b",
      status: "active",
      isActive: true,
    }),
    seedBranch(SALON_A, BRANCH_A1),
    seedBranch(SALON_A, BRANCH_A2),
    seedBranch(SALON_B, BRANCH_B1),
    seedUser("owner-a", SALON_A, "owner", []),
    seedUser("owner-b", SALON_B, "owner", []),
    seedUser("staff-a1", SALON_A, "staff", [BRANCH_A1], true),
    seedUser("staff-a1-view-only", SALON_A, "staff", [BRANCH_A1]),
    seedUser("customer-user", SALON_A, "customer", []),
    seedCustomer("customer-a1", SALON_A, BRANCH_A2, "1111"),
    seedCustomer("customer-a2", SALON_A, BRANCH_A2, "2222"),
    seedCustomer("customer-b1", SALON_B, BRANCH_B1, "3333"),
    seedCustomer("customer-legacy", SALON_A, undefined, "4444"),
  ]);
  await Promise.all([
    seedRecord("record-a1", SALON_A, BRANCH_A1, "customer-a1", "A1 note", now),
    seedRecord(
      "record-a1-a2",
      SALON_A,
      BRANCH_A2,
      "customer-a1",
      "A2 private note",
      Timestamp.fromMillis(now.toMillis() + 1),
    ),
    seedRecord("record-a2", SALON_A, BRANCH_A2, "customer-a2", "A2 note", now),
    seedRecord("record-legacy-a1", SALON_A, BRANCH_A1, "customer-legacy", "Legacy A1 note", now),
    seedRecord(
      "record-legacy-a2",
      SALON_A,
      BRANCH_A2,
      "customer-legacy",
      "Legacy A2 private note",
      Timestamp.fromMillis(now.toMillis() + 1),
    ),
    seedReward("reward-a1", SALON_A, BRANCH_A1, "customer-a1", "HC-A1", now),
    seedReward(
      "reward-a1-a2",
      SALON_A,
      BRANCH_A2,
      "customer-a1",
      "HC-A1-A2",
      Timestamp.fromMillis(now.toMillis() + 1),
    ),
    seedReward("reward-a2", SALON_A, BRANCH_A2, "customer-a2", "HC-A2", now),
    seedReward("reward-restricted-a2", SALON_A, BRANCH_A2, "customer-a2", "HC-RESTRICTED-A2", now, {
      redemptionScope: "branches",
      allowedBranchIds: [BRANCH_A2],
    }),
    seedReward("reward-b1", SALON_B, BRANCH_B1, "customer-b1", "HC-B1", now),
    seedReward("reward-legacy-a2", SALON_A, BRANCH_A2, "customer-legacy", "HC-LEGACY-A2", now),
  ]);
}

function seedBranch(salonId: string, branchId: string) {
  return db.collection("branches").doc(branchId).set({
    salonId,
    name: branchId,
    isActive: true,
  });
}

function seedUser(
  uid: string,
  salonId: string,
  role: string,
  branchIds: string[],
  canRedeemRewards = false,
) {
  return db
    .collection("users")
    .doc(uid)
    .set({
      salonId,
      role,
      name: uid,
      isActive: true,
      branchId: branchIds[0] ?? null,
      branchIds,
      canRedeemRewards,
    });
}

function seedCustomer(
  customerId: string,
  salonId: string,
  lastBranchId: string | undefined,
  phoneLast4: string,
) {
  const name = customerId.replaceAll("-", " ");
  return db
    .collection("customers")
    .doc(customerId)
    .set({
      salonId,
      name,
      namePrefixes: buildNameSearchPrefixes(name),
      phoneLast4,
      points: 1,
      allowPhoto: false,
      ...(lastBranchId ? { lastBranchId } : {}),
      lastVisitAt: Timestamp.now(),
    });
}

function seedRecord(
  recordId: string,
  salonId: string,
  branchId: string,
  customerId: string,
  note: string,
  createdAt: Timestamp,
) {
  return db.collection("haircut_records").doc(recordId).set({
    salonId,
    branchId,
    customerId,
    note,
    staffName: "Staff",
    pointsAdded: 1,
    createdAt,
  });
}

function seedReward(
  rewardId: string,
  salonId: string,
  branchId: string,
  customerId: string,
  rewardCode: string,
  createdAt: Timestamp,
  extra: Record<string, unknown> = {},
) {
  return db
    .collection("reward_history")
    .doc(rewardId)
    .set({
      salonId,
      branchId,
      customerId,
      rewardCode,
      rewardName: "Test reward",
      status: "unused",
      createdAt,
      expiresAt: Timestamp.fromMillis(createdAt.toMillis() + 60_000),
      ...extra,
    });
}

function requestFor(uid: string, data: Record<string, unknown>) {
  return {
    data,
    auth: { uid, token: {} },
    rawRequest: { headers: {}, ip: "127.0.0.1" },
  } as never;
}

function unauthenticatedRequest(data: Record<string, unknown>) {
  return {
    data,
    auth: undefined,
    rawRequest: { headers: {}, ip: "127.0.0.1" },
  } as never;
}

function pickLookupStatus(result: { found: boolean; status: string }) {
  return { found: result.found, status: result.status };
}
