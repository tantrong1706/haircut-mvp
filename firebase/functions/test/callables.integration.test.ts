import { createHash } from "node:crypto";
import { deleteApp, getApps } from "firebase-admin/app";
import { Timestamp, getFirestore } from "firebase-admin/firestore";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSignedQrToken } from "../src/security";

// This suite verifies tenant/phone/history behavior. No signing credentials are
// available in the emulator. Real metadata/signing policy is tested separately.
vi.mock("../src/domains/photos/privatePhotoAccess", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../src/domains/photos/privatePhotoAccess")>();
  return {
    ...original,
    privatePhotoUrl: async (_bucket: unknown, path: string, expires: number) =>
      `https://storage.googleapis.com/demo-haircut.appspot.com/${path}?fixtureExpires=${expires}`,
  };
});

vi.mock("../src/zaloIdentityVerifier", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/zaloIdentityVerifier")>();
  return {
    ...original,
    createZaloIdentityVerifier: () => ({
      verify: async ({ accessToken }: { accessToken: string }) => {
        if (accessToken !== "fixture-access-token") throw new Error("Invalid test identity");
        return { zaloUserId: "fixture-customer-identity" };
      },
    }),
  };
});
import {
  acceptStaffInvite,
  registerCustomerFromZalo,
  getCustomerCheckinProfileFromZalo,
  resolveCustomerQr,
  approvePointRequest,
  cancelSessionAsSystemAdmin,
  cancelSalonDeletion,
  claimServiceSession,
  createManualCustomer,
  deleteCustomerData,
  expireStaleServiceSessions,
  getSalonCustomerDetails,
  getManagerAuditEvents,
  getSystemAdminOverview,
  getSalonDeletionStatus,
  getManagerPointRequestHistory,
  getManagerRewardHistory,
  getManagerSessionHistory,
  listStaffProfiles,
  redeemRewardCode,
  rejectPointRequest,
  requestSalonDeletion,
  restoreRewardCode,
  searchSalonCustomers,
  spinLuckyWheel,
  submitPointRequest,
  updatePendingPointRequestPhotos,
  updateLuckyWheel,
  updateStaffProfile,
  updateSystemAdminUserStatus,
  updateSystemAdminSalonStatus,
  updateSystemFeatureFlags,
} from "../src/index";
import { requireFirestoreEmulator } from "./emulatorEnvironment";

const { emulatorHost, projectId } = requireFirestoreEmulator();
const db = getFirestore();
const originalAdminWriteFlag = process.env.ADMIN_WRITE_OPERATIONS_ENABLED;

describe("callable transactions", () => {
  it("does not reset the public quota by forging forwarded headers or Express ip", async () => {
    const peer = "203.0.113.10";
    const window = Math.floor(Date.now() / 60_000) * 60_000;
    const hash = (value: string) => createHash("sha256").update(value).digest("hex");
    for (const start of [window - 60_000, window, window + 60_000]) {
      await db
        .collection("_public_rate_limits")
        .doc(hash(`resolveCustomerQr:ip:${hash(peer)}:${start}`))
        .set({ count: 180 });
    }
    for (const supplied of ["198.51.100.71", "198.51.100.72, 198.51.100.73"]) {
      await expect(
        resolveCustomerQr.run({
          data: { salonId: "missing-audit-salon", qrToken: "invalid-audit-token" },
          rawRequest: { ip: supplied, socket: { remoteAddress: peer }, get: () => supplied },
        } as never),
      ).rejects.toMatchObject({ code: "resource-exhausted" });
    }
  });
  beforeEach(async () => {
    delete process.env.ADMIN_WRITE_OPERATIONS_ENABLED;
    const response = await fetch(
      `http://${emulatorHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      throw new Error(`Không xóa được dữ liệu emulator: HTTP ${response.status}`);
    }
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (originalAdminWriteFlag === undefined) delete process.env.ADMIN_WRITE_OPERATIONS_ENABLED;
    else process.env.ADMIN_WRITE_OPERATIONS_ENABLED = originalAdminWriteFlag;
    await Promise.all(getApps().map((app) => deleteApp(app)));
  });

  it("enforce hạn mức khách trong transaction ở mốc 49/50/51", async () => {
    await seedOwner("owner-quota", "salon-quota", {
      plan: "free",
      freeCustomerLimit: 50,
      customerCount: 49,
    });

    await createManualCustomer.run(
      requestFor("owner-quota", {
        salonId: "salon-quota",
        name: "Khách thứ 50",
        allowPhoto: false,
      }),
    );

    await expect(
      createManualCustomer.run(
        requestFor("owner-quota", {
          salonId: "salon-quota",
          name: "Khách thứ 51",
          allowPhoto: false,
        }),
      ),
    ).rejects.toMatchObject({ code: "resource-exhausted" });
    await expect(db.collection("salons").doc("salon-quota").get()).resolves.toMatchObject({
      exists: true,
    });
    expect((await db.collection("salons").doc("salon-quota").get()).data()?.customerCount).toBe(50);
  });

  it("manual customer creation accepts optional phone, retries once, and protects existing profiles", async () => {
    const salonId = "salon-manual";
    const phone = "0900004321";
    await seedOwner("owner-manual", salonId);
    await seedBranch(salonId, "branch-manual");
    await db.doc("users/staff-manual").set({
      salonId,
      role: "staff",
      isActive: true,
      branchIds: ["branch-manual"],
    });
    const create = (uid: string, data: Record<string, unknown>) =>
      createManualCustomer.run(requestFor(uid, { salonId, ...data }));
    const noPhone = await create("owner-manual", {
      name: "Khách Không Số",
      operationId: "manual-no-phone-0001",
    });
    expect((await db.doc(`customers/${noPhone.customerId}`).get()).data()).toMatchObject({
      phone: null,
      phoneLast4: null,
      source: "manual",
      points: 0,
      allowPhoto: false,
    });
    const form = {
      branchId: "branch-manual",
      name: "Khách Có Số",
      phone: "+84 90 000 4321",
      operationId: "manual-with-phone-0001",
    };
    const first = await create("staff-manual", form);
    await expect(create("staff-manual", form)).resolves.toMatchObject({
      customerId: first.customerId,
    });
    const profile = await db.doc(`customers/${first.customerId}`).get();
    expect(profile.data()).toMatchObject({
      phone,
      phoneLast4: "4321",
      points: 0,
      source: "manual",
    });
    expect(profile.get("firebaseUid")).toBeUndefined();
    await expect(create("staff-manual", { ...form, name: "Khác" })).rejects.toMatchObject({
      code: "already-exists",
    });
    await expect(
      create("owner-manual", { ...form, phone, operationId: "manual-with-phone-0002" }),
    ).rejects.toMatchObject({ code: "already-exists" });
    await db.doc("customers/existing-web").set({
      salonId,
      phone: "+84900004322",
      phoneLast4: "4322",
      firebaseUid: "fixture-web",
      points: 9,
      name: "Khách OTP",
    });
    await expect(
      create("owner-manual", {
        ...form,
        phone: "0900004322",
        operationId: "manual-with-phone-0003",
      }),
    ).rejects.toMatchObject({ code: "already-exists" });
    expect((await db.doc("customers/existing-web").get()).data()).toMatchObject({
      points: 9,
      name: "Khách OTP",
    });
    const logs = (
      await db.collection("audit_events").where("salonId", "==", salonId).get()
    ).docs.map((doc) => doc.data());
    expect(logs).toHaveLength(2);
    expect(JSON.stringify(logs)).not.toMatch(/0900004321|84900004321|Khách Có Số/);
    expect((await db.doc(`salons/${salonId}`).get()).get("customerCount")).toBe(2);
  });

  it("manual customer creation rejects bad numbers and unassigned staff branches", async () => {
    await seedOwner("owner-guard", "salon-guard");
    await seedBranch("salon-guard", "branch-allowed");
    await seedBranch("salon-guard", "branch-forbidden");
    await db.doc("users/staff-guard").set({
      salonId: "salon-guard",
      role: "staff",
      isActive: true,
      branchId: "branch-allowed",
    });
    const base = {
      salonId: "salon-guard",
      name: "Khách kiểm thử",
      operationId: "manual-guard-0001",
    };
    await expect(
      createManualCustomer.run(requestFor("owner-guard", { ...base, phone: "090ABC1234" })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(
      createManualCustomer.run(
        requestFor("staff-guard", { ...base, branchId: "branch-forbidden" }),
      ),
    ).rejects.toMatchObject({ code: "permission-denied" });
    await expect(createManualCustomer.run(requestFor("staff-guard", base))).rejects.toMatchObject({
      code: "invalid-argument",
    });
    await db.doc("branches/branch-allowed").update({ isActive: false });
    await expect(
      createManualCustomer.run(requestFor("staff-guard", { ...base, branchId: "branch-allowed" })),
    ).rejects.toMatchObject({ code: "failed-precondition" });
    expect((await db.doc("salons/salon-guard").get()).get("customerCount")).toBe(0);
  });

  it("manual visit creates a pending request, saves a note, and confirms points exactly once", async () => {
    const salonId = "manual-visit-salon";
    await seedOwner("manual-visit-owner", salonId);
    await seedBranch(salonId, "manual-visit-branch");
    await db.doc("users/manual-visit-staff").set({
      salonId,
      role: "staff",
      isActive: true,
      branchIds: ["manual-visit-branch"],
      name: "Thợ mẫu",
    });
    const form = {
      salonId,
      branchId: "manual-visit-branch",
      startVisit: true,
      name: "Khách trực tiếp",
      operationId: "manual-visit-operation-0001",
      allowPhoto: false,
    };
    const result = (await createManualCustomer.run(requestFor("manual-visit-staff", form))) as {
      customerId: string;
      sessionId?: string;
    };
    expect(result.sessionId).toEqual(expect.any(String));
    expect((await db.doc(`customers/${result.customerId}`).get()).data()).toMatchObject({
      points: 0,
      phone: null,
      allowPhoto: false,
    });
    const requestId = String(result.sessionId);
    const pending = await db.doc(`point_requests/${requestId}`).get();
    expect(pending.data()).toMatchObject({
      status: "pending",
      approvalMode: "staff_confirmation",
      source: "manual_visit",
      salonId,
      branchId: form.branchId,
      customerId: result.customerId,
      photoConsentGranted: false,
      note: "",
      photoPaths: [],
    });
    expect(pending.get("expiresAt").toMillis() - pending.get("createdAt").toMillis()).toBe(
      7_200_000,
    );
    expect((await db.doc(`chair_sessions/${requestId}`).get()).data()).toMatchObject({
      status: "pending_approval",
      isOpen: true,
      photoConsentGranted: false,
    });
    await expect(
      createManualCustomer.run(requestFor("manual-visit-staff", form)),
    ).resolves.toMatchObject(result);
    expect((await db.collection("point_requests").where("salonId", "==", salonId).get()).size).toBe(
      1,
    );
    await updatePendingPointRequestPhotos.run(
      requestFor("manual-visit-staff", { salonId, requestId, note: "Giữ form cũ" }),
    );
    await approvePointRequest.run(requestFor("manual-visit-staff", { salonId, requestId }));
    await approvePointRequest.run(requestFor("manual-visit-owner", { salonId, requestId }));
    expect((await db.doc(`customers/${result.customerId}`).get()).get("points")).toBe(1);
    const records = await db.collection("haircut_records").where("salonId", "==", salonId).get();
    expect(records.size).toBe(1);
    expect(records.docs[0].data()).toMatchObject({
      note: "Giữ form cũ",
      pointsAdded: 1,
      staffId: "manual-visit-staff",
      photoUrls: [],
    });
    expect((await db.doc(`salons/${salonId}`).get()).get("customerCount")).toBe(1);
  });

  it("manual visit reuses a unique matching phone and cannot replace a QR request or bypass cooldown", async () => {
    const salonId = "manual-existing";
    await seedOwner("manual-existing-owner", salonId, { customerCount: 50 });
    await seedBranch(salonId, "manual-existing-branch");
    await db.doc("customers/existing-manual-visit").set({
      salonId,
      phone: "+84900004321",
      phoneLast4: "4321",
      name: "Tên đã đăng ký",
      points: 7,
      firebaseUid: "customer-web-fixture",
      allowPhoto: false,
    });
    const form = {
      salonId,
      branchId: "manual-existing-branch",
      startVisit: true,
      name: "Không ghi đè tên",
      phone: "0900004321",
      operationId: "manual-reuse-operation-0001",
      allowPhoto: true,
    };
    const result = (await createManualCustomer.run(requestFor("manual-existing-owner", form))) as {
      customerId: string;
      sessionId?: string;
    };
    expect(result.customerId).toBe("existing-manual-visit");
    expect(result.sessionId).toEqual(expect.any(String));
    expect((await db.doc("customers/existing-manual-visit").get()).data()).toMatchObject({
      name: "Tên đã đăng ký",
      points: 7,
      firebaseUid: "customer-web-fixture",
      allowPhoto: true,
    });
    expect((await db.doc(`point_requests/${result.sessionId}`).get()).data()).toMatchObject({
      customerSummary: { name: "Tên đã đăng ký", points: 7, allowPhoto: true },
      photoConsentGranted: true,
    });
    await expect(
      createManualCustomer.run(
        requestFor("manual-existing-owner", {
          ...form,
          operationId: "manual-reuse-operation-0002",
        }),
      ),
    ).rejects.toMatchObject({
      details: { errorCode: "ACTIVE_SESSION_EXISTS" },
    });
    await approvePointRequest.run(
      requestFor("manual-existing-owner", { salonId, requestId: result.sessionId }),
    );
    await expect(
      createManualCustomer.run(
        requestFor("manual-existing-owner", {
          ...form,
          operationId: "manual-reuse-operation-0003",
        }),
      ),
    ).rejects.toMatchObject({
      details: { errorCode: "POINT_COOLDOWN" },
    });
    expect((await db.doc(`salons/${salonId}`).get()).get("customerCount")).toBe(50);
  });

  it.each(["0900004321", "+84900004321", "84900004321"])(
    "manual visit reuses a legacy full phone without a suffix (%s)",
    async (storedPhone) => {
      const salonId = "manual-legacy-phone";
      await seedOwner("manual-legacy-owner", salonId, { customerCount: 50 });
      await seedBranch(salonId, "manual-legacy-branch");
      await db.doc("customers/legacy-phone-profile").set({
        salonId,
        phone: storedPhone,
        name: "Khách cũ",
        points: 7,
        firebaseUid: "legacy-fixture-uid",
      });
      await db
        .doc("customers/legacy-other-salon")
        .set({ salonId: "other-salon", phone: storedPhone, points: 99 });
      const form = {
        salonId,
        branchId: "manual-legacy-branch",
        startVisit: true,
        name: "Không đổi tên",
        phone: "0900004321",
        operationId: "manual-legacy-operation-0001",
      };
      const result = (await createManualCustomer.run(requestFor("manual-legacy-owner", form))) as {
        customerId: string;
      };
      expect(result.customerId).toBe("legacy-phone-profile");
      expect((await db.doc("customers/legacy-phone-profile").get()).data()).toMatchObject({
        name: "Khách cũ",
        points: 7,
        firebaseUid: "legacy-fixture-uid",
      });
      expect((await db.doc(`salons/${salonId}`).get()).get("customerCount")).toBe(50);
      await db.doc("customers/legacy-duplicate").set({ salonId, phone: "0900004321", points: 1 });
      await expect(
        createManualCustomer.run(
          requestFor("manual-legacy-owner", {
            ...form,
            operationId: "manual-legacy-operation-0002",
          }),
        ),
      ).rejects.toMatchObject({ details: { errorCode: "MANUAL_CUSTOMER_AMBIGUOUS" } });
    },
  );

  it("manual visit validates branch and explicit photo consent without leaving a partial profile", async () => {
    const salonId = "manual-visit-guards";
    await seedOwner("manual-guard-owner", salonId);
    await seedBranch(salonId, "manual-guard-branch");
    const form = {
      salonId,
      branchId: "manual-guard-branch",
      startVisit: true,
      name: "Khách mẫu",
      operationId: "manual-guard-visit-0001",
    };
    await expect(
      createManualCustomer.run(requestFor("manual-guard-owner", { ...form, branchId: undefined })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(
      createManualCustomer.run(requestFor("manual-guard-owner", { ...form, allowPhoto: "true" })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
    await db.doc("system_config/features").set({ checkinEnabled: false });
    await expect(
      createManualCustomer.run(requestFor("manual-guard-owner", form)),
    ).rejects.toMatchObject({ details: { errorCode: "FEATURE_DISABLED" } });
    expect((await db.collection("customers").where("salonId", "==", salonId).get()).empty).toBe(
      true,
    );
    expect(
      (await db.collection("point_requests").where("salonId", "==", salonId).get()).empty,
    ).toBe(true);
  });

  it("manual visit cannot overwrite an existing QR request or create two concurrent visits", async () => {
    const salonId = "manual-visit-race";
    await seedOwner("manual-race-owner", salonId);
    await seedBranch(salonId, "manual-race-branch");
    await db
      .doc("customers/race-web-customer")
      .set({ salonId, name: "Khách QR", phone: "0900004321", phoneLast4: "4321", points: 4 });
    const pointer = db.doc(
      `active_service_sessions/${activeSessionDocId(salonId, "race-web-customer")}`,
    );
    await pointer.set({
      salonId,
      customerId: "race-web-customer",
      sessionId: "qr-pending-fixture",
    });
    await db.doc("point_requests/qr-pending-fixture").set({
      salonId,
      status: "pending",
      note: "Giữ nguyên ghi chú QR",
      photoPaths: ["existing-photo-path"],
    });
    const form = {
      salonId,
      branchId: "manual-race-branch",
      startVisit: true,
      name: "Khách QR",
      phone: "0900004321",
      operationId: "manual-qr-conflict-0001",
    };
    await expect(
      createManualCustomer.run(requestFor("manual-race-owner", form)),
    ).rejects.toMatchObject({ details: { errorCode: "ACTIVE_SESSION_EXISTS" } });
    expect((await pointer.get()).get("sessionId")).toBe("qr-pending-fixture");
    expect((await db.doc("point_requests/qr-pending-fixture").get()).data()).toMatchObject({
      status: "pending",
      note: "Giữ nguyên ghi chú QR",
      photoPaths: ["existing-photo-path"],
    });
    const attempts = await Promise.allSettled(
      ["race-operation-0001", "race-operation-0002"].map((operationId) =>
        createManualCustomer.run(
          requestFor("manual-race-owner", { ...form, phone: "0900004322", operationId }),
        ),
      ),
    );
    expect(attempts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect((await db.collection("customers").where("phoneLast4", "==", "4322").get()).size).toBe(1);
    expect(
      (await db.collection("point_requests").where("source", "==", "manual_visit").get()).size,
    ).toBe(1);
    expect((await db.doc(`salons/${salonId}`).get()).get("customerCount")).toBe(1);
  }, 15_000); // Concurrent emulator transactions can retry with backoff, especially under coverage.

  it("QR chi nhánh → gửi trùng → staff xác nhận → khóa cả salon 2 giờ", async () => {
    const salonId = "salon-qr-end-to-end";
    const branchId = "branch-qr-a";
    const branchB = "branch-qr-b";
    const secret = "fixture-qr-signing-key-only-32-characters";
    vi.stubEnv("QR_SIGNING_SECRET", secret);
    vi.stubEnv("ZALO_APP_SECRET", "fixture-app-secret");
    await seedOwner("owner-qr", salonId, { pointPerVisit: 2, customerCount: 0 });
    await seedBranch(salonId, branchId);
    await seedBranch(salonId, branchB);
    await db
      .collection("users")
      .doc("staff-qr")
      .set({
        salonId,
        role: "staff",
        name: "Staff QR",
        isActive: true,
        branchIds: [branchId, branchB],
      });
    const qrToken = createSignedQrToken(secret, { kind: "branch", salonId, branchId, version: 1 });
    const input = {
      salonId,
      branchId,
      qrType: "branch",
      qrToken,
      zaloAccessToken: "fixture-access-token",
      name: "Khách fixture",
      allowPhoto: true,
      photoConsentVersion: "point-request-v1",
      phone: "0912345678",
    };
    const publicRequest = (data: Record<string, unknown>) =>
      ({ data, rawRequest: { ip: "127.0.0.1", get: () => undefined } }) as never;
    await expect(
      registerCustomerFromZalo.run(publicRequest({ ...input, phone: undefined })),
    ).rejects.toMatchObject({ code: "invalid-argument" });
    const results = await Promise.all([
      registerCustomerFromZalo.run(publicRequest(input)),
      registerCustomerFromZalo.run(publicRequest(input)),
    ]);
    expect(results[0].sessionId).toBe(results[1].sessionId);
    const sessionId = results[0].sessionId;
    expect(results[0].sessionStatus).toBe("pending_approval");
    expect((await db.collection("point_requests").get()).size).toBe(1);
    const session = (await db.collection("chair_sessions").doc(sessionId).get()).data()!;
    expect(session.expiresAt.toMillis() - session.createdAt.toMillis()).toBe(30 * 60_000);
    expect(session.photoConsentGranted).toBe(true);
    const profile = await getCustomerCheckinProfileFromZalo.run(publicRequest(input));
    expect(profile).toMatchObject({ hasPhone: true, phoneLast4: "5678" });
    expect(profile).not.toHaveProperty("phone");
    const approvals = await Promise.all([
      approvePointRequest.run(requestFor("staff-qr", { salonId, requestId: sessionId })),
      approvePointRequest.run(requestFor("staff-qr", { salonId, requestId: sessionId })),
    ]);
    expect(approvals.filter((result) => !result.alreadyProcessed)).toHaveLength(1);
    const secondQr = createSignedQrToken(secret, {
      kind: "branch",
      salonId,
      branchId: branchB,
      version: 1,
    });
    await expect(
      registerCustomerFromZalo.run(
        publicRequest({ ...input, phone: undefined, branchId: branchB, qrToken: secondQr }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "POINT_COOLDOWN" } });
    const customerId = results[0].customerId;
    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(2);
    await db
      .collection("customers")
      .doc(customerId)
      .update({
        lastVisitAt: Timestamp.fromMillis(Date.now() - 2 * 60 * 60_000 - 100),
        nextPointEligibleAt: Timestamp.fromMillis(Date.now() - 100),
      });
    const next = await registerCustomerFromZalo.run(
      publicRequest({ ...input, phone: undefined, branchId: branchB, qrToken: secondQr }),
    );
    expect(next.sessionId).not.toBe(sessionId);
    expect(next.branchId).toBe(branchB);
    expect((await db.collection("customers").doc(customerId).get()).data()?.phone).toBe(
      "0912345678",
    );
    await db
      .collection("point_requests")
      .doc(next.sessionId)
      .update({ expiresAt: Timestamp.fromMillis(Date.now() - 1) });
    await expect(
      approvePointRequest.run(requestFor("staff-qr", { salonId, requestId: next.sessionId })),
    ).rejects.toMatchObject({ code: "failed-precondition" });
    await rejectPointRequest.run(
      requestFor("staff-qr", {
        salonId,
        requestId: next.sessionId,
        reason: "Khách gửi nhầm yêu cầu",
      }),
    );
    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(2);
    const salonQr = createSignedQrToken(secret, { kind: "salon", salonId, version: 1 });
    await expect(
      resolveCustomerQr.run(publicRequest({ salonId, qrType: "salon", qrToken: salonQr })),
    ).rejects.toMatchObject({ code: "failed-precondition" });
    vi.unstubAllEnvs();
  });

  it("chạy đúng nhận khách, gửi điểm và owner duyệt một lần", async () => {
    const salonId = "salon-flow";
    const branchId = "branch-flow";
    const customerId = "customer-flow";
    const sessionId = "session-flow";
    const now = Timestamp.now();
    await seedOwner("owner-flow", salonId, { pointPerVisit: 1, customerCount: 1 });
    await seedBranch(salonId, branchId);
    await db
      .collection("users")
      .doc("staff-flow")
      .set({
        salonId,
        role: "staff",
        name: "Nhân viên Nam",
        isActive: true,
        canRedeemRewards: true,
        branchIds: [branchId],
      });
    await db.collection("customers").doc(customerId).set({
      salonId,
      name: "Anh Tân",
      points: 0,
      allowPhoto: false,
    });
    await db
      .collection("chair_sessions")
      .doc(sessionId)
      .set({
        salonId,
        branchId,
        branchName: "Chi nhánh chính",
        customerId,
        customerSummary: { name: "Anh Tân", phoneLast4: "6789", points: 0, allowPhoto: false },
        status: "waiting",
        isOpen: true,
        createdAt: now,
        expiresAt: Timestamp.fromMillis(now.toMillis() + 60 * 60 * 1000),
      });

    await claimServiceSession.run(requestFor("staff-flow", { salonId, sessionId }));
    const firstSubmit = await submitPointRequest.run(
      requestFor("staff-flow", { salonId, sessionId, note: "Fade thấp", photoUrls: [] }),
    );
    const repeatedSubmit = await submitPointRequest.run(
      requestFor("staff-flow", { salonId, sessionId, note: "Fade thấp", photoUrls: [] }),
    );
    expect(firstSubmit).toMatchObject({
      requestId: sessionId,
      alreadySubmitted: false,
      status: "pending_approval",
    });
    expect(repeatedSubmit).toMatchObject({
      requestId: sessionId,
      alreadySubmitted: true,
      status: "pending_approval",
    });

    const firstApproval = await approvePointRequest.run(
      requestFor("owner-flow", { salonId, requestId: sessionId }),
    );
    const repeatedApproval = await approvePointRequest.run(
      requestFor("owner-flow", { salonId, requestId: sessionId }),
    );
    expect(firstApproval).toMatchObject({ ok: true, alreadyProcessed: false });
    expect(repeatedApproval).toMatchObject({ ok: true, alreadyProcessed: true });

    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(1);
    expect((await db.collection("chair_sessions").doc(sessionId).get()).data()?.status).toBe(
      "completed",
    );
    expect((await db.collection("point_requests").doc(sessionId).get()).data()?.status).toBe(
      "approved",
    );
    expect(
      (await db.collection("haircut_records").where("customerId", "==", customerId).get()).size,
    ).toBe(1);
    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(1);
  });

  it("nhân viên đúng chi nhánh xác nhận yêu cầu QR đúng một lần và áp dụng cooldown 2 giờ", async () => {
    const salonId = "salon-staff-confirm";
    const branchId = "branch-staff-confirm";
    const customerId = "customer-staff-confirm";
    const sessionId = "session-staff-confirm";
    const now = Timestamp.now();
    await seedOwner("owner-staff-confirm", salonId, { pointPerVisit: 2, customerCount: 1 });
    await seedBranch(salonId, branchId);
    await Promise.all([
      db
        .collection("users")
        .doc("staff-confirm")
        .set({
          salonId,
          role: "staff",
          name: "Nhân viên xác nhận",
          isActive: true,
          branchIds: [branchId],
        }),
      db
        .collection("users")
        .doc("staff-wrong-branch")
        .set({
          salonId,
          role: "staff",
          name: "Nhân viên chi nhánh khác",
          isActive: true,
          branchIds: ["branch-other"],
        }),
      db.collection("customers").doc(customerId).set({
        salonId,
        name: "Khách QR",
        points: 3,
        phoneLast4: "6789",
        allowPhoto: true,
      }),
      db
        .collection("chair_sessions")
        .doc(sessionId)
        .set({
          salonId,
          branchId,
          branchName: "Chi nhánh QR",
          customerId,
          status: "pending_approval",
          approvalMode: "staff_confirmation",
          photoConsentGranted: true,
          isOpen: true,
          createdAt: now,
          expiresAt: Timestamp.fromMillis(now.toMillis() + 30 * 60 * 1000),
        }),
      db
        .collection("point_requests")
        .doc(sessionId)
        .set({
          salonId,
          branchId,
          branchName: "Chi nhánh QR",
          customerId,
          sessionId,
          pointsRequested: 2,
          pointsAdded: 2,
          status: "pending",
          approvalMode: "staff_confirmation",
          photoConsentGranted: true,
          photoUrls: [],
          photoPaths: [],
          createdAt: now,
          expiresAt: Timestamp.fromMillis(now.toMillis() + 30 * 60 * 1000),
        }),
    ]);

    await expect(
      approvePointRequest.run(requestFor("staff-wrong-branch", { salonId, requestId: sessionId })),
    ).rejects.toMatchObject({ code: "permission-denied" });

    const first = await approvePointRequest.run(
      requestFor("staff-confirm", { salonId, requestId: sessionId }),
    );
    const repeated = await approvePointRequest.run(
      requestFor("staff-confirm", { salonId, requestId: sessionId }),
    );

    expect(first).toMatchObject({ ok: true, alreadyProcessed: false });
    expect(repeated).toMatchObject({ ok: true, alreadyProcessed: true });
    const customer = (await db.collection("customers").doc(customerId).get()).data();
    expect(customer?.points).toBe(5);
    expect(customer?.nextPointEligibleAt.toMillis()).toBeGreaterThanOrEqual(
      now.toMillis() + 2 * 60 * 60 * 1000,
    );
    expect(
      (
        await db.collection("haircut_records").where("pointRequestId", "==", sessionId).get()
      ).docs[0]?.data(),
    ).toMatchObject({ staffId: "staff-confirm", staffName: "Nhân viên xác nhận" });

    const secondSessionId = "session-staff-confirm-cooldown";
    await Promise.all([
      db
        .collection("chair_sessions")
        .doc(secondSessionId)
        .set({
          salonId,
          branchId,
          customerId,
          status: "pending_approval",
          approvalMode: "staff_confirmation",
          photoConsentGranted: true,
          isOpen: true,
          createdAt: Timestamp.now(),
          expiresAt: Timestamp.fromMillis(Date.now() + 30 * 60 * 1000),
        }),
      db
        .collection("point_requests")
        .doc(secondSessionId)
        .set({
          salonId,
          branchId,
          customerId,
          sessionId: secondSessionId,
          pointsRequested: 2,
          pointsAdded: 2,
          status: "pending",
          approvalMode: "staff_confirmation",
          photoUrls: [],
          photoPaths: [],
          createdAt: Timestamp.now(),
          expiresAt: Timestamp.fromMillis(Date.now() + 30 * 60 * 1000),
        }),
    ]);
    await expect(
      approvePointRequest.run(requestFor("staff-confirm", { salonId, requestId: secondSessionId })),
    ).rejects.toMatchObject({ code: "failed-precondition" });
  });

  it("nhân viên tin cậy hoàn tất và cộng điểm ngay đúng một lần", async () => {
    const salonId = "salon-direct-points";
    const branchId = "branch-direct-points";
    const customerId = "customer-direct-points";
    const sessionId = "session-direct-points";
    const now = Timestamp.now();
    await seedOwner("owner-direct-points", salonId, { pointPerVisit: 2, customerCount: 1 });
    await seedBranch(salonId, branchId);
    await db
      .collection("users")
      .doc("staff-direct-points")
      .set({
        salonId,
        role: "staff",
        name: "Nhân viên tin cậy",
        isActive: true,
        canAwardPointsDirectly: true,
        branchIds: [branchId],
      });
    await db.collection("customers").doc(customerId).set({
      salonId,
      name: "Khách cộng trực tiếp",
      points: 3,
      allowPhoto: false,
    });
    await db
      .collection("chair_sessions")
      .doc(sessionId)
      .set({
        salonId,
        branchId,
        branchName: "Chi nhánh trực tiếp",
        customerId,
        customerSummary: {
          name: "Khách cộng trực tiếp",
          phoneLast4: "1234",
          points: 3,
          allowPhoto: false,
        },
        status: "serving",
        isOpen: true,
        assignedStaffId: "staff-direct-points",
        assignedStaffName: "Nhân viên tin cậy",
        createdAt: now,
        expiresAt: Timestamp.fromMillis(now.toMillis() + 60 * 60 * 1000),
      });

    const first = await submitPointRequest.run(
      requestFor("staff-direct-points", { salonId, sessionId, note: "" }),
    );
    const repeated = await submitPointRequest.run(
      requestFor("staff-direct-points", { salonId, sessionId, note: "" }),
    );

    expect(first).toMatchObject({
      requestId: sessionId,
      alreadySubmitted: false,
      status: "approved",
      pointsAdded: 2,
      pointsAfter: 5,
    });
    expect(repeated).toMatchObject({
      requestId: sessionId,
      alreadySubmitted: true,
      status: "approved",
      pointsAfter: 5,
    });
    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(5);
    expect((await db.collection("chair_sessions").doc(sessionId).get()).data()?.status).toBe(
      "completed",
    );
    expect((await db.collection("point_requests").doc(sessionId).get()).data()).toMatchObject({
      status: "approved",
      approvalMode: "staff_direct",
      approvedBy: "staff-direct-points",
      pointsBefore: 3,
      pointsAfter: 5,
    });
    expect(
      (await db.collection("haircut_records").where("pointRequestId", "==", sessionId).get()).size,
    ).toBe(1);

    const dateKey = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const counterId = createHash("sha256")
      .update(`${salonId}:staff-direct-points:${dateKey}`)
      .digest("hex");
    await db.collection("staff_daily_point_awards").doc(counterId).set({
      salonId,
      staffId: "staff-direct-points",
      dateKey,
      awards: 100,
      pointsAwarded: 200,
    });
    await db.collection("customers").doc("customer-direct-limit").set({
      salonId,
      name: "Khách vượt hạn mức",
      points: 0,
      allowPhoto: false,
    });
    await db
      .collection("chair_sessions")
      .doc("session-direct-limit")
      .set({
        salonId,
        branchId,
        branchName: "Chi nhánh trực tiếp",
        customerId: "customer-direct-limit",
        customerSummary: { name: "Khách vượt hạn mức", points: 0, allowPhoto: false },
        status: "serving",
        isOpen: true,
        assignedStaffId: "staff-direct-points",
        assignedStaffName: "Nhân viên tin cậy",
        createdAt: now,
        expiresAt: Timestamp.fromMillis(now.toMillis() + 60 * 60 * 1000),
      });

    const limited = await submitPointRequest.run(
      requestFor("staff-direct-points", {
        salonId,
        sessionId: "session-direct-limit",
        note: "",
      }),
    );
    expect(limited).toMatchObject({
      status: "pending_approval",
      approvalMode: "owner_approval",
      pointsAdded: 2,
    });
    expect(
      (await db.collection("customers").doc("customer-direct-limit").get()).data()?.points,
    ).toBe(0);
    expect(
      (await db.collection("chair_sessions").doc("session-direct-limit").get()).data()?.status,
    ).toBe("pending_approval");
  });

  it("chỉ owner cấp và đọc lại quyền cộng điểm trực tiếp của nhân viên", async () => {
    const salonId = "salon-direct-permission";
    const branchId = "branch-direct-permission";
    await seedOwner("owner-direct-permission", salonId);
    await seedBranch(salonId, branchId);
    await db
      .collection("users")
      .doc("staff-direct-permission")
      .set({
        salonId,
        role: "staff",
        name: "Nhân viên chờ cấp quyền",
        email: "staff-direct@example.com",
        isActive: true,
        canAwardPointsDirectly: false,
        branchId,
        branchIds: [branchId],
      });

    await updateStaffProfile.run(
      requestFor("owner-direct-permission", {
        salonId,
        uid: "staff-direct-permission",
        canAwardPointsDirectly: true,
      }),
    );
    const staff = await listStaffProfiles.run(requestFor("owner-direct-permission", { salonId }));
    expect(staff.staff).toContainEqual(
      expect.objectContaining({ uid: "staff-direct-permission", canAwardPointsDirectly: true }),
    );
    await expect(
      updateStaffProfile.run(
        requestFor("staff-direct-permission", {
          salonId,
          uid: "staff-direct-permission",
          canAwardPointsDirectly: false,
        }),
      ),
    ).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("bắt buộc lý do hợp lệ khi owner từ chối yêu cầu điểm", async () => {
    const salonId = "salon-reject-reason";
    const branchId = "branch-reject-reason";
    const customerId = "customer-reject-reason";
    const requestId = "request-reject-reason";
    await seedOwner("owner-reject-reason", salonId);
    await seedBranch(salonId, branchId);
    await db.collection("customers").doc(customerId).set({
      salonId,
      name: "Khách từ chối",
      points: 2,
    });
    await db.collection("chair_sessions").doc(requestId).set({
      salonId,
      branchId,
      customerId,
      status: "pending_approval",
      isOpen: true,
    });
    await db.collection("point_requests").doc(requestId).set({
      salonId,
      branchId,
      sessionId: requestId,
      customerId,
      status: "pending",
      pointsRequested: 1,
      photoUrls: [],
    });

    for (const reason of ["", "Sai"]) {
      await expect(
        rejectPointRequest.run(requestFor("owner-reject-reason", { salonId, requestId, reason })),
      ).rejects.toMatchObject({
        code: "invalid-argument",
        details: { errorCode: "INVALID_REQUEST" },
      });
    }

    await rejectPointRequest.run(
      requestFor("owner-reject-reason", {
        salonId,
        requestId,
        reason: "  Thiếu   thông tin lượt cắt  ",
      }),
    );
    expect((await db.collection("point_requests").doc(requestId).get()).data()).toMatchObject({
      status: "rejected",
      rejectionReason: "Thiếu thông tin lượt cắt",
      processedBy: "owner-reject-reason",
    });
  });

  it("chỉ owner được cập nhật ảnh của yêu cầu đang chờ duyệt", async () => {
    const salonId = "salon-owner-photo";
    const branchId = "branch-owner-photo";
    const customerId = "customer-owner-photo";
    const sessionId = "session-owner-photo";
    await seedOwner("owner-photo", salonId, { customerCount: 1 });
    await seedBranch(salonId, branchId);
    await db
      .collection("users")
      .doc("staff-photo")
      .set({
        salonId,
        role: "staff",
        name: "Nhân viên ảnh",
        isActive: true,
        branchIds: [branchId],
      });
    await db.collection("customers").doc(customerId).set({
      salonId,
      name: "Khách ảnh",
      points: 0,
      allowPhoto: true,
    });
    await db.collection("chair_sessions").doc(sessionId).set({
      salonId,
      branchId,
      customerId,
      status: "pending_approval",
    });
    await db
      .collection("point_requests")
      .doc(sessionId)
      .set({
        salonId,
        branchId,
        sessionId,
        customerId,
        status: "pending",
        photoUrls: [
          "https://firebasestorage.googleapis.com/v0/b/demo-haircut/o/" +
            encodeURIComponent(
              `salons/${salonId}/customers/${customerId}/haircuts/${sessionId}/photo-existing1234.jpg`,
            ),
        ],
        customerSummary: { name: "Khách ảnh", allowPhoto: true },
      });

    await expect(
      updatePendingPointRequestPhotos.run(
        requestFor("staff-photo", { salonId, requestId: sessionId, photoUrls: [] }),
      ),
    ).rejects.toMatchObject({ code: "permission-denied" });

    await updatePendingPointRequestPhotos.run(
      requestFor("owner-photo", { salonId, requestId: sessionId, photoUrls: [] }),
    );
    expect((await db.collection("point_requests").doc(sessionId).get()).data()?.photoUrls).toEqual(
      [],
    );
  });

  it("chỉ owner nhận số điện thoại đầy đủ khi tìm khách", async () => {
    const salonId = "salon-customer-phone";
    const branchId = "branch-customer-phone";
    const otherBranchId = "branch-customer-other";
    await seedOwner("owner-customer-phone", salonId, { customerCount: 1 });
    await Promise.all([seedBranch(salonId, branchId), seedBranch(salonId, otherBranchId)]);
    await db
      .collection("users")
      .doc("staff-customer-phone")
      .set({
        salonId,
        role: "staff",
        name: "Nhân viên",
        isActive: true,
        branchIds: [branchId],
        canRedeemRewards: true,
      });
    await db.collection("customers").doc("customer-phone").set({
      salonId,
      name: "Khách có số",
      phone: "84912345678",
      phoneLast4: "5678",
      points: 2,
      allowPhoto: true,
      lastBranchId: branchId,
    });
    await db
      .collection("haircut_records")
      .doc("record-customer-phone")
      .set({
        salonId,
        branchId,
        branchName: "Chi nhánh kiểm thử",
        customerId: "customer-phone",
        staffName: "Nhân viên",
        pointRequestId: "session-customer-phone",
        photoUrls: [
          "https://firebasestorage.googleapis.com/v0/b/demo-haircut.appspot.com/o/" +
            encodeURIComponent(
              `salons/${salonId}/customers/customer-phone/haircuts/session-customer-phone/photo-history12345.jpg`,
            ),
        ],
        pointsAdded: 1,
        createdAt: Timestamp.now(),
      });
    await db
      .collection("haircut_records")
      .doc("record-customer-other")
      .set({
        salonId,
        branchId: otherBranchId,
        branchName: "Chi nhánh khác",
        customerId: "customer-phone",
        staffName: "Nhân viên khác",
        pointRequestId: "session-customer-other",
        photoUrls: [],
        pointsAdded: 1,
        createdAt: Timestamp.fromMillis(Date.now() - 1_000),
      });
    await db.collection("reward_history").doc("reward-customer-phone").set({
      salonId,
      branchId,
      customerId: "customer-phone",
      rewardName: "Gội đầu",
      rewardCode: "PHONE-REWARD-1234",
      status: "unused",
      createdAt: Timestamp.now(),
    });
    await db
      .collection("reward_history")
      .doc("reward-customer-other")
      .set({
        salonId,
        branchId: otherBranchId,
        customerId: "customer-phone",
        rewardName: "Giảm giá",
        rewardCode: "OTHER-REWARD-5678",
        status: "unused",
        createdAt: Timestamp.fromMillis(Date.now() - 1_000),
      });

    const ownerResult = await searchSalonCustomers.run(
      requestFor("owner-customer-phone", { salonId, term: "5678" }),
    );
    const staffResult = await searchSalonCustomers.run(
      requestFor("staff-customer-phone", { salonId, branchId, term: "678" }),
    );

    expect(ownerResult.customers[0]).toMatchObject({
      phone: "84912345678",
      phoneLast4: "5678",
      detailsLoaded: false,
    });
    expect(ownerResult.customers[0].recentRecords).toEqual([]);
    expect(ownerResult.customers[0].rewardHistory).toEqual([]);
    expect(staffResult.customers[0]).toMatchObject({ phoneLast3: "678" });
    expect(staffResult.customers[0]).not.toHaveProperty("phoneLast4");
    expect(staffResult.customers[0]).not.toHaveProperty("phone");

    const ownerDetails = await getSalonCustomerDetails.run(
      requestFor("owner-customer-phone", { salonId, customerId: "customer-phone" }),
    );
    expect(ownerDetails.customer).toMatchObject({
      phone: "84912345678",
      detailsLoaded: true,
    });
    expect(ownerDetails.customer.recentRecords).toHaveLength(2);
    expect(ownerDetails.customer.recentRecords[0].photoUrls).toHaveLength(1);
    expect(ownerDetails.customer.recentRecords[0].photoUrls[0]).toMatch(
      /^https:\/\/storage\.googleapis\.com\//,
    );
    expect(ownerDetails.customer.recentRecords[0].photoUrls[0]).not.toContain(
      "firebasestorage.googleapis.com",
    );
    expect(ownerDetails.customer.branchVisits).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ branchId, branchName: "Chi nhánh kiểm thử" }),
        expect.objectContaining({ branchId: otherBranchId, branchName: "Chi nhánh khác" }),
      ]),
    );
    expect(ownerDetails.customer.rewardHistory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rewardCode: "PHONE-REWARD-1234", status: "unused" }),
        expect.objectContaining({ rewardCode: "OTHER-REWARD-5678", status: "unused" }),
      ]),
    );

    await db
      .doc("haircut_records/record-customer-phone")
      .update({ staffId: "another-staff-at-this-branch" });
    const staffDetails = await getSalonCustomerDetails.run(
      requestFor("staff-customer-phone", {
        salonId,
        branchId,
        customerId: "customer-phone",
      }),
    );
    expect(staffDetails.customer).not.toHaveProperty("phone");
    expect(staffDetails.customer.recentRecords).toHaveLength(1);
    expect(staffDetails.customer.recentRecords[0]).toMatchObject({
      branchId,
      photoUrls: [expect.stringContaining("storage.googleapis.com/")],
    });
    expect(staffDetails.customer.branchVisits).toEqual([]);
    expect(staffDetails.customer.rewardHistory).toEqual([]);
    expect(staffDetails.customer.unusedRewards).toEqual([
      expect.objectContaining({ rewardCode: "PHONE-REWARD-1234", branchId }),
    ]);
    await expect(
      getSalonCustomerDetails.run(
        requestFor("staff-customer-phone", {
          salonId,
          branchId: otherBranchId,
          customerId: "customer-phone",
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "BRANCH_ACCESS_DENIED" } });

    await seedOwner("owner-customer-other-salon", "salon-customer-other", { customerCount: 1 });
    await db.collection("customers").doc("customer-other-salon").set({
      salonId: "salon-customer-other",
      name: "Khách salon khác",
      phoneLast4: "9999",
    });
    await expect(
      getSalonCustomerDetails.run(
        requestFor("owner-customer-phone", {
          salonId,
          customerId: "customer-other-salon",
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "INVALID_REQUEST" } });
    await expect(
      getSalonCustomerDetails.run(
        requestFor("owner-customer-phone", {
          salonId: "salon-customer-other",
          customerId: "customer-other-salon",
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "FORBIDDEN" } });
  });

  it("cô lập lịch sử Manager theo salon, chi nhánh và nhân viên", async () => {
    const salonId = "salon-manager-history";
    const branchA = "branch-manager-a";
    const branchB = "branch-manager-b";
    const now = Timestamp.now();
    await seedOwner("owner-manager-history", salonId, { customerCount: 1 });
    await Promise.all([seedBranch(salonId, branchA), seedBranch(salonId, branchB)]);
    await Promise.all([
      db
        .collection("users")
        .doc("staff-manager-a")
        .set({
          salonId,
          role: "staff",
          name: "Nhân viên A",
          isActive: true,
          canRedeemRewards: true,
          branchIds: [branchA],
        }),
      db
        .collection("users")
        .doc("staff-manager-b")
        .set({
          salonId,
          role: "staff",
          name: "Nhân viên B",
          isActive: true,
          canRedeemRewards: true,
          branchIds: [branchB],
        }),
      db
        .collection("customers")
        .doc("customer-manager-history")
        .set({
          salonId,
          name: "Khách lịch sử",
          phone: "84912345678",
          phoneLast4: "5678",
          points: 4,
          allowPhoto: true,
          namePrefixes: ["kh", "khá", "khách"],
        }),
    ]);

    await Promise.all([
      db
        .collection("chair_sessions")
        .doc("session-manager-completed")
        .set({
          salonId,
          branchId: branchA,
          branchName: "Chi nhánh A",
          customerId: "customer-manager-history",
          customerSummary: { name: "Khách lịch sử", phoneLast4: "5678" },
          assignedStaffId: "staff-manager-a",
          assignedStaffName: "Nhân viên A",
          status: "completed",
          createdAt: now,
          completedAt: now,
        }),
      db
        .collection("chair_sessions")
        .doc("session-manager-no-show")
        .set({
          salonId,
          branchId: branchA,
          branchName: "Chi nhánh A",
          customerId: "customer-manager-history",
          customerSummary: { name: "Khách lịch sử", phoneLast4: "5678" },
          cancelledBy: "staff-manager-a",
          status: "cancelled",
          cancellationReason: "no_show",
          createdAt: now,
          cancelledAt: now,
        }),
      db.collection("chair_sessions").doc("session-manager-other-branch").set({
        salonId,
        branchId: branchB,
        branchName: "Chi nhánh B",
        customerId: "customer-manager-history",
        assignedStaffId: "staff-manager-b",
        status: "completed",
        createdAt: now,
        completedAt: now,
      }),
      db
        .collection("point_requests")
        .doc("request-manager-approved")
        .set({
          salonId,
          branchId: branchA,
          branchName: "Chi nhánh A",
          sessionId: "session-manager-completed",
          customerId: "customer-manager-history",
          customerSummary: { name: "Khách lịch sử", phoneLast4: "5678" },
          staffName: "Nhân viên A",
          status: "approved",
          pointsAdded: 1,
          createdAt: now,
          processedAt: now,
        }),
      db.collection("reward_history").doc("reward-manager-a").set({
        salonId,
        branchId: branchA,
        usedBranchId: branchA,
        customerId: "customer-manager-history",
        rewardName: "Gội đầu",
        rewardCode: "REWARD-A-1234",
        status: "used",
        usedBy: "staff-manager-a",
        createdAt: now,
        usedAt: now,
      }),
      db.collection("reward_history").doc("reward-manager-b").set({
        salonId,
        branchId: branchB,
        usedBranchId: branchB,
        customerId: "customer-manager-history",
        rewardName: "Sáp tóc",
        rewardCode: "REWARD-B-5678",
        status: "used",
        usedBy: "staff-manager-b",
        createdAt: now,
        usedAt: now,
      }),
    ]);

    const staffSessions = await getManagerSessionHistory.run(
      requestFor("staff-manager-a", { salonId, limit: 30 }),
    );
    expect(staffSessions.sessions.map((session) => session.id).sort()).toEqual([
      "session-manager-completed",
      "session-manager-no-show",
    ]);
    expect(staffSessions.sessions[0]?.customer).not.toHaveProperty("phone");
    expect(staffSessions.sessions[0]?.customer).not.toHaveProperty("phoneLast4");
    expect(staffSessions.sessions[0]?.customer).toHaveProperty("phoneLast3", "678");
    await expect(
      getManagerSessionHistory.run(requestFor("staff-manager-a", { salonId, branchId: branchB })),
    ).rejects.toMatchObject({ details: { errorCode: "BRANCH_ACCESS_DENIED" } });

    const ownerSessions = await getManagerSessionHistory.run(
      requestFor("owner-manager-history", { salonId, limit: 30 }),
    );
    expect(ownerSessions.sessions).toHaveLength(3);
    expect(ownerSessions.sessions[0]?.customer).toHaveProperty("phone", "84912345678");

    const approvalHistory = await getManagerPointRequestHistory.run(
      requestFor("owner-manager-history", { salonId, branchId: branchA }),
    );
    expect(approvalHistory.requests).toHaveLength(1);
    expect(approvalHistory.requests[0]).toMatchObject({ status: "approved", pointsAdded: 1 });

    const staffRewards = await getManagerRewardHistory.run(
      requestFor("staff-manager-a", { salonId, limit: 30 }),
    );
    expect(staffRewards.rewards).toHaveLength(1);
    expect(staffRewards.rewards[0]).toMatchObject({ rewardCodeLast4: "1234" });
    expect(staffRewards.rewards[0]).not.toHaveProperty("rewardCode");

    const ownerRewards = await getManagerRewardHistory.run(
      requestFor("owner-manager-history", { salonId, limit: 30 }),
    );
    expect(ownerRewards.rewards).toHaveLength(2);
    expect(ownerRewards.rewards[0]).toHaveProperty("rewardCode");
  });

  it("lọc lịch sử quà theo chi nhánh trước limit và giữ tương thích dữ liệu cũ", async () => {
    const salonId = "salon-reward-branch-filter";
    const otherSalonId = "salon-reward-other";
    const branchA = "branch-reward-filter-a";
    const branchB = "branch-reward-filter-b";
    const limit = 5;
    const baseMs = Date.now();
    await Promise.all([
      seedOwner("owner-reward-filter", salonId, { customerCount: 1 }),
      seedOwner("owner-reward-other", otherSalonId, { customerCount: 1 }),
      seedBranch(salonId, branchA),
      seedBranch(salonId, branchB),
    ]);
    await Promise.all([
      db
        .collection("users")
        .doc("staff-reward-filter")
        .set({
          salonId,
          role: "staff",
          name: "Nhân viên A",
          isActive: true,
          canRedeemRewards: true,
          branchIds: [branchA],
        }),
      db
        .collection("users")
        .doc("staff-reward-filter-other")
        .set({
          salonId,
          role: "staff",
          name: "Nhân viên khác",
          isActive: true,
          canRedeemRewards: true,
          branchIds: [branchA],
        }),
      db.collection("customers").doc("customer-reward-filter").set({
        salonId,
        name: "Khách chi nhánh A",
        points: 0,
      }),
    ]);

    const newerBranchBWrites = Array.from({ length: limit + 3 }, (_, index) =>
      db
        .collection("reward_history")
        .doc(`reward-filter-b-${index}`)
        .set({
          salonId,
          branchId: branchB,
          usedBranchId: branchB,
          customerId: "customer-reward-filter",
          rewardName: `Quà B ${index}`,
          rewardCode: `BRANCH-B-${index}`,
          status: "used",
          usedBy: "staff-reward-filter-other",
          createdAt: Timestamp.fromMillis(baseMs + index + 1_000),
          usedAt: Timestamp.fromMillis(baseMs + index + 1_000),
        }),
    );
    await Promise.all([
      ...newerBranchBWrites,
      db
        .collection("reward_history")
        .doc("reward-filter-a-current")
        .set({
          salonId,
          branchId: branchA,
          usedBranchId: branchA,
          customerId: "customer-reward-filter",
          rewardName: "Quà A mới",
          rewardCode: "BRANCH-A-CURRENT",
          status: "used",
          usedBy: "staff-reward-filter",
          createdAt: Timestamp.fromMillis(baseMs - 1_000),
          usedAt: Timestamp.fromMillis(baseMs - 1_000),
        }),
      db
        .collection("reward_history")
        .doc("reward-filter-a-legacy")
        .set({
          salonId,
          branchId: branchA,
          customerId: "customer-reward-filter",
          rewardName: "Quà A cũ",
          rewardCode: "BRANCH-A-LEGACY",
          status: "used",
          usedBy: "staff-reward-filter",
          createdAt: Timestamp.fromMillis(baseMs - 2_000),
          usedAt: Timestamp.fromMillis(baseMs - 2_000),
        }),
      ...Array.from({ length: limit }, (_, index) =>
        db
          .collection("reward_history")
          .doc(`reward-filter-a-current-older-${index}`)
          .set({
            salonId,
            branchId: branchA,
            usedBranchId: branchA,
            customerId: "customer-reward-filter",
            rewardName: `Quà A schema mới cũ hơn ${index}`,
            rewardCode: `BRANCH-A-CURRENT-OLDER-${index}`,
            status: "used",
            usedBy: "staff-reward-filter-other",
            createdAt: Timestamp.fromMillis(baseMs - 10_000 - index),
            usedAt: Timestamp.fromMillis(baseMs - 10_000 - index),
          }),
      ),
      db
        .collection("reward_history")
        .doc("reward-filter-a-other-staff")
        .set({
          salonId,
          branchId: branchA,
          usedBranchId: branchA,
          customerId: "customer-reward-filter",
          rewardName: "Quà A nhân viên khác",
          rewardCode: "BRANCH-A-OTHER",
          status: "used",
          usedBy: "staff-reward-filter-other",
          createdAt: Timestamp.fromMillis(baseMs - 3_000),
          usedAt: Timestamp.fromMillis(baseMs - 3_000),
        }),
      db
        .collection("reward_history")
        .doc("reward-filter-other-salon")
        .set({
          salonId: otherSalonId,
          branchId: branchA,
          usedBranchId: branchA,
          customerId: "customer-other-salon",
          rewardName: "Quà salon khác",
          rewardCode: "OTHER-SALON",
          status: "used",
          usedBy: "owner-reward-other",
          createdAt: Timestamp.fromMillis(baseMs + 10_000),
          usedAt: Timestamp.fromMillis(baseMs + 10_000),
        }),
    ]);

    const ownerResult = await getManagerRewardHistory.run(
      requestFor("owner-reward-filter", { salonId, branchId: branchA, limit }),
    );
    expect(ownerResult.rewards.map((reward) => reward.id)).toEqual([
      "reward-filter-a-current",
      "reward-filter-a-legacy",
      "reward-filter-a-other-staff",
      "reward-filter-a-current-older-0",
      "reward-filter-a-current-older-1",
    ]);
    expect(ownerResult.rewards.every((reward) => reward.branchId === branchA)).toBe(true);
    expect(ownerResult.rewards.some((reward) => reward.id.startsWith("reward-filter-b-"))).toBe(
      false,
    );
    expect(ownerResult.rewards).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "reward-filter-other-salon" })]),
    );

    const staffResult = await getManagerRewardHistory.run(
      requestFor("staff-reward-filter", { salonId, branchId: branchA, limit }),
    );
    expect(staffResult.rewards.map((reward) => reward.id)).toEqual([
      "reward-filter-a-current",
      "reward-filter-a-legacy",
    ]);
    expect(staffResult.rewards.every((reward) => !Object.hasOwn(reward, "rewardCode"))).toBe(true);
    await expect(
      getManagerRewardHistory.run(
        requestFor("owner-reward-filter", {
          salonId: otherSalonId,
          branchId: branchA,
          limit,
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "FORBIDDEN" } });
  });

  it("chỉ owner đọc được nhật ký rút gọn của đúng salon và chi nhánh", async () => {
    const salonId = "salon-manager-audit";
    const otherSalonId = "salon-manager-audit-other";
    const branchA = "branch-manager-audit-a";
    const branchB = "branch-manager-audit-b";
    const now = Timestamp.now();
    await Promise.all([
      seedOwner("owner-manager-audit", salonId, { customerCount: 0 }),
      seedOwner("owner-manager-audit-other", otherSalonId, { customerCount: 0 }),
      seedBranch(salonId, branchA),
      seedBranch(salonId, branchB),
    ]);
    await db
      .collection("users")
      .doc("staff-manager-audit")
      .set({
        salonId,
        role: "staff",
        name: "Nhân viên Nhật ký",
        isActive: true,
        branchIds: [branchA],
      });
    await Promise.all([
      db
        .collection("audit_events")
        .doc("audit-manager-a")
        .set({
          salonId,
          branchId: branchA,
          actorUid: "staff-manager-audit",
          actorRole: "staff",
          action: "point_request.approved",
          targetType: "point_request",
          targetId: "request-a",
          requestId: "request-audit-a",
          metadata: { privateNote: "không được trả về" },
          createdAt: now,
        }),
      db
        .collection("audit_events")
        .doc("audit-manager-b")
        .set({
          salonId,
          branchId: branchB,
          actorUid: "owner-manager-audit",
          actorRole: "owner",
          action: "session.cancelled",
          targetType: "chair_session",
          targetId: "session-b",
          requestId: "request-audit-b",
          createdAt: Timestamp.fromMillis(now.toMillis() - 1_000),
        }),
      db
        .collection("audit_events")
        .doc("audit-manager-other-salon")
        .set({
          salonId: otherSalonId,
          branchId: branchA,
          actorUid: "owner-manager-audit-other",
          actorRole: "owner",
          action: "salon.avatar_updated",
          targetType: "salon",
          targetId: otherSalonId,
          requestId: "request-audit-other",
          createdAt: Timestamp.fromMillis(now.toMillis() + 1_000),
        }),
    ]);

    const allEvents = await getManagerAuditEvents.run(
      requestFor("owner-manager-audit", { salonId, limit: 30 }),
    );
    expect(allEvents.events.map((event) => event.id)).toEqual([
      "audit-manager-a",
      "audit-manager-b",
    ]);
    expect(allEvents.events[0]).toMatchObject({
      branchId: branchA,
      actorName: "Nhân viên Nhật ký",
      action: "point_request.approved",
      requestId: "request-audit-a",
    });
    expect(allEvents.events[0]).not.toHaveProperty("metadata");

    const branchEvents = await getManagerAuditEvents.run(
      requestFor("owner-manager-audit", { salonId, branchId: branchA, limit: 30 }),
    );
    expect(branchEvents.events.map((event) => event.id)).toEqual(["audit-manager-a"]);
    await expect(
      getManagerAuditEvents.run(requestFor("staff-manager-audit", { salonId, branchId: branchA })),
    ).rejects.toMatchObject({ details: { errorCode: "FORBIDDEN" } });
    await expect(
      getManagerAuditEvents.run(
        requestFor("owner-manager-audit", { salonId: otherSalonId, branchId: branchA }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "FORBIDDEN" } });
  });

  it("quay, đổi và hoàn tác quà giữ đúng điểm và trạng thái", async () => {
    const salonId = "salon-reward";
    const customerId = "customer-reward";
    await seedOwner("owner-reward", salonId, { customerCount: 1 });
    await seedBranch(salonId, "branch-reward");
    await db
      .collection("users")
      .doc("staff-reward")
      .set({
        salonId,
        role: "staff",
        name: "Nhân viên Quà",
        isActive: true,
        canRedeemRewards: true,
        branchIds: ["branch-reward"],
      });
    await db.collection("customers").doc(customerId).set({
      salonId,
      name: "Khách nhận quà",
      points: 5,
      allowPhoto: false,
      lastBranchId: "branch-reward",
      lastBranchName: "Chi nhánh chính",
    });
    await db
      .collection("lucky_wheel")
      .doc(salonId)
      .set({
        salonId,
        requiredPoints: 5,
        rewardValidityDays: 30,
        deductPointsAfterSpin: true,
        slots: [{ label: "Gội đầu miễn phí", active: true, type: "reward" }],
      });

    const spin = await spinLuckyWheel.run(
      requestFor("owner-reward", {
        salonId,
        customerId,
        idempotencyKey: "spin-reward-test-0001",
      }),
    );
    const repeatedSpin = await spinLuckyWheel.run(
      requestFor("owner-reward", {
        salonId,
        customerId,
        idempotencyKey: "spin-reward-test-0001",
      }),
    );
    expect(spin.isWinning).toBe(true);
    expect(repeatedSpin).toEqual(spin);
    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(0);
    expect((await db.collection("reward_history").where("salonId", "==", salonId).get()).size).toBe(
      1,
    );

    const firstRedemption = await redeemRewardCode.run(
      requestFor("staff-reward", {
        salonId,
        rewardCode: spin.rewardCode,
        idempotencyKey: "redeem-reward-test-0001",
      }),
    );
    const repeatedRedemption = await redeemRewardCode.run(
      requestFor("staff-reward", {
        salonId,
        rewardCode: spin.rewardCode,
        idempotencyKey: "redeem-reward-test-0001",
      }),
    );
    expect(firstRedemption.alreadyRedeemed).toBe(false);
    expect(repeatedRedemption.alreadyRedeemed).toBe(true);
    expect(repeatedRedemption.usedAtMs).toBe(firstRedemption.usedAtMs);
    expect(repeatedRedemption.usedBy).toBe(firstRedemption.usedBy);
    expect(repeatedRedemption.usedBranchId).toBe(firstRedemption.usedBranchId);
    expect((await db.collection("reward_history").doc(spin.rewardId).get()).data()?.status).toBe(
      "used",
    );

    await expect(
      restoreRewardCode.run(
        requestFor("staff-reward", {
          salonId,
          rewardCode: spin.rewardCode,
          reason: "Staff không được hoàn tác",
        }),
      ),
    ).rejects.toMatchObject({ code: "permission-denied" });
    await restoreRewardCode.run(
      requestFor("owner-reward", {
        salonId,
        rewardCode: spin.rewardCode,
        reason: "Kiểm thử hoàn tác",
      }),
    );
    const restoredReward = (await db.collection("reward_history").doc(spin.rewardId).get()).data();
    expect(restoredReward).toMatchObject({
      status: "unused",
      restoredBy: "owner-reward",
      restoreReason: "Kiểm thử hoàn tác",
    });
    expect(restoredReward).not.toHaveProperty("usedAt");
    expect(restoredReward).not.toHaveProperty("usedBy");
    expect(restoredReward).not.toHaveProperty("usedBranchId");
    expect(restoredReward).not.toHaveProperty("redemptionIdempotencyKey");
    expect(
      (await db.collection("audit_events").where("salonId", "==", salonId).get()).size,
    ).toBeGreaterThanOrEqual(2);
  });

  it("owner không thể hoàn tác reward ngoài cửa sổ 15 phút", async () => {
    const salonId = "salon-restore-expired";
    await seedOwner("owner-restore-expired", salonId);
    await db
      .collection("reward_history")
      .doc("reward-restore-expired")
      .set({
        salonId,
        rewardCode: "HC-RESTORE-EXPIRED",
        status: "used",
        usedAt: Timestamp.fromMillis(Date.now() - 16 * 60_000),
        expiresAt: Timestamp.fromMillis(Date.now() + 60_000),
      });

    await expect(
      restoreRewardCode.run(
        requestFor("owner-restore-expired", {
          salonId,
          rewardCode: "HC-RESTORE-EXPIRED",
          reason: "Đã quá thời gian",
        }),
      ),
    ).rejects.toMatchObject({ code: "failed-precondition" });
  });

  it("mỗi lần owner lưu wheel tăng configVersion và chuẩn hóa weighted slots", async () => {
    const salonId = "salon-wheel-version";
    await seedOwner("owner-wheel-version", salonId);
    await db.collection("lucky_wheel").doc(salonId).set({ salonId, configVersion: 4 });
    const slots = Array.from({ length: 6 }, (_, index) => ({
      slotId: `slot-${index + 1}`,
      label: `Quà ${index + 1}`,
      type: index === 5 ? "no_prize" : "reward",
      active: index === 0,
      weight: index + 1,
    }));

    const first = await updateLuckyWheel.run(
      requestFor("owner-wheel-version", {
        salonId,
        requiredPoints: 5,
        rewardValidityDays: 30,
        deductPointsAfterSpin: true,
        slots,
      }),
    );
    const second = await updateLuckyWheel.run(
      requestFor("owner-wheel-version", {
        salonId,
        requiredPoints: 5,
        rewardValidityDays: 30,
        deductPointsAfterSpin: true,
        slots,
      }),
    );

    expect(first).toMatchObject({ ok: true, configVersion: 5 });
    expect(second).toMatchObject({ ok: true, configVersion: 6 });
    expect((await db.collection("lucky_wheel").doc(salonId).get()).data()).toMatchObject({
      configVersion: 6,
      slots: expect.arrayContaining([
        expect.objectContaining({ slotId: "slot-1", weight: 1 }),
        expect.objectContaining({ slotId: "slot-6", weight: 6, type: "no_prize" }),
      ]),
    });
  });

  it("reject stale config và snapshot đúng slot backend đã chọn", async () => {
    const salonId = "salon-wheel-stale";
    const branchId = "branch-wheel-stale";
    const customerId = "customer-wheel-stale";
    await seedOwner("owner-wheel-stale", salonId);
    await seedBranch(salonId, branchId);
    await db.collection("customers").doc(customerId).set({
      salonId,
      name: "Khách Wheel",
      points: 10,
      lastBranchId: branchId,
      lastBranchName: "Chi nhánh Wheel",
    });
    await db
      .collection("lucky_wheel")
      .doc(salonId)
      .set({
        salonId,
        configVersion: 3,
        requiredPoints: 5,
        rewardValidityDays: 30,
        deductPointsAfterSpin: true,
        slots: [
          {
            slotId: "only-slot",
            label: "Gội miễn phí",
            type: "reward",
            active: true,
            weight: 25,
          },
        ],
      });

    await expect(
      spinLuckyWheel.run(
        requestFor("owner-wheel-stale", {
          salonId,
          customerId,
          configVersion: 2,
          idempotencyKey: "spin-wheel-stale-0001",
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "STALE_WHEEL_CONFIG" } });
    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(10);

    const spin = await spinLuckyWheel.run(
      requestFor("owner-wheel-stale", {
        salonId,
        customerId,
        configVersion: 3,
        idempotencyKey: "spin-wheel-stale-0002",
      }),
    );
    expect(spin).toMatchObject({
      selectedIndex: 0,
      selectedSlotId: "only-slot",
      configVersion: 3,
      rewardName: "Gội miễn phí",
    });
    expect((await db.collection("reward_history").doc(spin.rewardId).get()).data()).toMatchObject({
      salonId,
      customerId,
      sourceBranchId: branchId,
      sourceBranchName: "Chi nhánh Wheel",
      sourceSlotId: "only-slot",
      wheelConfigVersion: 3,
      wheelSlotWeight: 25,
      rewardName: "Gội miễn phí",
      redemptionScope: "salon",
      status: "unused",
      pointsSpent: 5,
    });
    await updateLuckyWheel.run(
      requestFor("owner-wheel-stale", {
        salonId,
        requiredPoints: 9,
        rewardValidityDays: 7,
        deductPointsAfterSpin: true,
        slots: Array.from({ length: 6 }, (_, index) => ({
          slotId: `new-${index + 1}`,
          label: `Quà mới ${index + 1}`,
          type: "reward",
          active: index === 0,
          weight: index + 1,
        })),
      }),
    );
    expect((await db.collection("reward_history").doc(spin.rewardId).get()).data()).toMatchObject({
      sourceSlotId: "only-slot",
      wheelConfigVersion: 3,
      wheelSlotWeight: 25,
      rewardName: "Gội miễn phí",
      pointsSpent: 5,
    });
  });

  it("no_prize ghi lịch sử nhưng không tạo voucher có thể dùng", async () => {
    const salonId = "salon-wheel-no-prize";
    const customerId = "customer-wheel-no-prize";
    await seedOwner("owner-wheel-no-prize", salonId);
    await db.collection("customers").doc(customerId).set({ salonId, points: 5 });
    await db
      .collection("lucky_wheel")
      .doc(salonId)
      .set({
        salonId,
        configVersion: 1,
        requiredPoints: 5,
        deductPointsAfterSpin: true,
        slots: [
          { slotId: "none", label: "Không trúng", type: "no_prize", active: true, weight: 1 },
        ],
      });

    const spin = await spinLuckyWheel.run(
      requestFor("owner-wheel-no-prize", {
        salonId,
        customerId,
        configVersion: 1,
        idempotencyKey: "spin-no-prize-0001",
      }),
    );
    const reward = (await db.collection("reward_history").doc(spin.rewardId).get()).data();
    expect(spin).toMatchObject({ isWinning: false, rewardCode: "", selectedSlotId: "none" });
    expect(reward).toMatchObject({ status: "no_prize", rewardCode: null, isWinning: false });
  });

  it("hai spin đồng thời cùng idempotencyKey chỉ trừ điểm và phát quà một lần", async () => {
    const salonId = "salon-wheel-concurrent";
    const customerId = "customer-wheel-concurrent";
    await seedOwner("owner-wheel-concurrent", salonId);
    await db.collection("customers").doc(customerId).set({ salonId, points: 10 });
    await db
      .collection("lucky_wheel")
      .doc(salonId)
      .set({
        salonId,
        configVersion: 1,
        requiredPoints: 5,
        deductPointsAfterSpin: true,
        slots: [{ slotId: "only", label: "Quà duy nhất", type: "reward", active: true, weight: 1 }],
      });
    const input = {
      salonId,
      customerId,
      configVersion: 1,
      idempotencyKey: "spin-concurrent-same-key-0001",
    };

    const [first, second] = await Promise.all([
      spinLuckyWheel.run(requestFor("owner-wheel-concurrent", input)),
      spinLuckyWheel.run(requestFor("owner-wheel-concurrent", input)),
    ]);

    expect(second).toEqual(first);
    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(5);
    expect((await db.collection("reward_history").where("salonId", "==", salonId).get()).size).toBe(
      1,
    );
  });

  it("chặn tenant giả, document thiếu salonId, tài khoản và salon bị khóa", async () => {
    await Promise.all([
      seedOwner("owner-tenant-a", "salon-tenant-a"),
      seedOwner("owner-tenant-b", "salon-tenant-b"),
      seedBranch("salon-tenant-a", "branch-tenant-a"),
      seedBranch("salon-tenant-b", "branch-tenant-b"),
    ]);
    await db
      .collection("users")
      .doc("staff-tenant-a")
      .set({
        salonId: "salon-tenant-a",
        role: "staff",
        name: "Nhân viên A",
        isActive: true,
        branchIds: ["branch-tenant-a"],
      });
    await db
      .collection("users")
      .doc("staff-inactive")
      .set({
        salonId: "salon-tenant-a",
        role: "staff",
        name: "Nhân viên khóa",
        isActive: false,
        branchIds: ["branch-tenant-a"],
      });
    const now = Timestamp.now();
    await db
      .collection("chair_sessions")
      .doc("session-tenant-b")
      .set({
        salonId: "salon-tenant-b",
        branchId: "branch-tenant-b",
        customerId: "customer-tenant-b",
        status: "waiting",
        isOpen: true,
        createdAt: now,
        expiresAt: Timestamp.fromMillis(now.toMillis() + 60_000),
      });
    await db
      .collection("chair_sessions")
      .doc("session-missing-tenant")
      .set({
        branchId: "branch-tenant-a",
        customerId: "customer-missing-tenant",
        status: "waiting",
        isOpen: true,
        createdAt: now,
        expiresAt: Timestamp.fromMillis(now.toMillis() + 60_000),
      });

    await expect(
      claimServiceSession.run(
        requestFor("staff-tenant-a", {
          salonId: "salon-tenant-b",
          sessionId: "session-tenant-b",
        }),
      ),
    ).rejects.toMatchObject({
      code: "permission-denied",
      details: { errorCode: "FORBIDDEN" },
    });
    expect(
      (
        await db
          .collection("audit_events")
          .where("salonId", "==", "salon-tenant-a")
          .where("action", "==", "salon.cross_tenant_access_blocked")
          .get()
      ).size,
    ).toBe(1);

    await expect(
      claimServiceSession.run(
        requestFor("staff-tenant-a", {
          salonId: "salon-tenant-a",
          sessionId: "session-tenant-b",
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "INVALID_REQUEST" } });
    await expect(
      claimServiceSession.run(
        requestFor("staff-tenant-a", {
          salonId: "salon-tenant-a",
          sessionId: "session-missing-tenant",
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "INVALID_REQUEST" } });
    await expect(
      claimServiceSession.run(
        requestFor("staff-inactive", {
          salonId: "salon-tenant-a",
          sessionId: "session-missing-tenant",
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "USER_INACTIVE" } });

    await db
      .collection("salons")
      .doc("salon-tenant-a")
      .set({ status: "suspended" }, { merge: true });
    await expect(
      claimServiceSession.run(
        requestFor("staff-tenant-a", {
          salonId: "salon-tenant-a",
          sessionId: "session-missing-tenant",
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "SALON_SUSPENDED" } });
  });

  it("chặn staff sai chi nhánh và chỉ một staff nhận được khách", async () => {
    const salonId = "salon-concurrent-claim";
    const branchId = "branch-concurrent-claim";
    const otherBranchId = "branch-not-assigned";
    await seedOwner("owner-concurrent-claim", salonId);
    await Promise.all([seedBranch(salonId, branchId), seedBranch(salonId, otherBranchId)]);
    for (const uid of ["staff-claim-a", "staff-claim-b"]) {
      await db
        .collection("users")
        .doc(uid)
        .set({
          salonId,
          role: "staff",
          name: uid,
          isActive: true,
          branchIds: [branchId],
        });
    }
    const now = Timestamp.now();
    await db
      .collection("chair_sessions")
      .doc("session-wrong-branch")
      .set({
        salonId,
        branchId: otherBranchId,
        customerId: "customer-wrong-branch",
        status: "waiting",
        isOpen: true,
        createdAt: now,
        expiresAt: Timestamp.fromMillis(now.toMillis() + 60_000),
      });
    await expect(
      claimServiceSession.run(
        requestFor("staff-claim-a", { salonId, sessionId: "session-wrong-branch" }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "BRANCH_ACCESS_DENIED" } });
    expect(
      (
        await db
          .collection("audit_events")
          .where("action", "==", "staff.branch_access_denied")
          .get()
      ).size,
    ).toBe(1);

    await db
      .collection("chair_sessions")
      .doc("session-concurrent-claim")
      .set({
        salonId,
        branchId,
        customerId: "customer-concurrent-claim",
        status: "waiting",
        isOpen: true,
        createdAt: now,
        expiresAt: Timestamp.fromMillis(now.toMillis() + 60_000),
      });
    const attempts = await Promise.allSettled([
      claimServiceSession.run(
        requestFor("staff-claim-a", { salonId, sessionId: "session-concurrent-claim" }),
      ),
      claimServiceSession.run(
        requestFor("staff-claim-b", { salonId, sessionId: "session-concurrent-claim" }),
      ),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    const rejection = attempts.find((attempt) => attempt.status === "rejected");
    expect(rejection).toMatchObject({
      status: "rejected",
      reason: { details: { errorCode: "SESSION_ALREADY_CLAIMED" } },
    });
    const session = (
      await db.collection("chair_sessions").doc("session-concurrent-claim").get()
    ).data();
    expect(["staff-claim-a", "staff-claim-b"]).toContain(session?.assignedStaffId);
    expect(session?.status).toBe("serving");
    expect(
      (
        await db
          .collection("audit_events")
          .where("action", "==", "session.claimed")
          .where("targetId", "==", "session-concurrent-claim")
          .get()
      ).size,
    ).toBe(1);
  });

  it("duyệt đồng thời chỉ cộng điểm và tạo lịch sử một lần", async () => {
    const salonId = "salon-concurrent-approval";
    const branchId = "branch-concurrent-approval";
    const customerId = "customer-concurrent-approval";
    const requestId = "request-concurrent-approval";
    await seedOwner("owner-concurrent-approval", salonId);
    await seedBranch(salonId, branchId);
    await db.collection("customers").doc(customerId).set({ salonId, name: "Khách", points: 2 });
    await db.collection("chair_sessions").doc(requestId).set({
      salonId,
      branchId,
      customerId,
      status: "pending_approval",
      isOpen: true,
    });
    await db.collection("point_requests").doc(requestId).set({
      salonId,
      branchId,
      sessionId: requestId,
      customerId,
      staffId: "staff-old",
      status: "pending",
      pointsRequested: 1,
      photoUrls: [],
    });

    const results = await Promise.all([
      approvePointRequest.run(requestFor("owner-concurrent-approval", { salonId, requestId })),
      approvePointRequest.run(requestFor("owner-concurrent-approval", { salonId, requestId })),
    ]);
    expect(results.some((result) => result.alreadyProcessed === false)).toBe(true);
    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(3);
    expect(
      (await db.collection("haircut_records").where("pointRequestId", "==", requestId).get()).size,
    ).toBe(1);
    const processed = (await db.collection("point_requests").doc(requestId).get()).data();
    expect(processed).toMatchObject({
      pointsBefore: 2,
      pointsAfter: 3,
      processedBy: "owner-concurrent-approval",
    });
  });

  it("hai request đổi cùng mã quà chỉ một request thành công", async () => {
    const salonId = "salon-concurrent-reward";
    const branchId = "branch-concurrent-reward";
    const customerId = "customer-concurrent-reward";
    await seedOwner("owner-concurrent-reward", salonId);
    await seedBranch(salonId, branchId);
    await db
      .collection("users")
      .doc("staff-concurrent-reward")
      .set({
        salonId,
        role: "staff",
        name: "Nhân viên",
        isActive: true,
        canRedeemRewards: true,
        branchIds: [branchId],
      });
    await db.collection("customers").doc(customerId).set({ salonId, name: "Khách", points: 0 });
    await db
      .collection("reward_history")
      .doc("reward-concurrent")
      .set({
        salonId,
        branchId,
        customerId,
        rewardCode: "HC-CONCURRENT-1234",
        rewardName: "Gội đầu",
        status: "unused",
        expiresAt: Timestamp.fromMillis(Date.now() + 60_000),
      });

    const attempts = await Promise.allSettled([
      redeemRewardCode.run(
        requestFor("staff-concurrent-reward", {
          salonId,
          branchId,
          rewardCode: "HC-CONCURRENT-1234",
          idempotencyKey: "redeem-concurrent-key-0001",
        }),
      ),
      redeemRewardCode.run(
        requestFor("staff-concurrent-reward", {
          salonId,
          branchId,
          rewardCode: "HC-CONCURRENT-1234",
          idempotencyKey: "redeem-concurrent-key-0002",
        }),
      ),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect(attempts.find((attempt) => attempt.status === "rejected")).toMatchObject({
      reason: { details: { errorCode: "REWARD_ALREADY_REDEEMED" } },
    });
    expect(
      (await db.collection("reward_history").doc("reward-concurrent").get()).data(),
    ).toMatchObject({
      status: "used",
      usedBranchId: branchId,
    });
    const usedBeforeRetry = (
      await db.collection("reward_history").doc("reward-concurrent").get()
    ).data();
    await expect(
      redeemRewardCode.run(
        requestFor("staff-concurrent-reward", {
          salonId,
          branchId,
          rewardCode: "HC-CONCURRENT-1234",
          idempotencyKey: "redeem-after-used-0003",
        }),
      ),
    ).rejects.toMatchObject({ details: { errorCode: "REWARD_ALREADY_REDEEMED" } });
    const usedAfterRetry = (
      await db.collection("reward_history").doc("reward-concurrent").get()
    ).data();
    expect(usedAfterRetry?.usedAt?.toMillis()).toBe(usedBeforeRetry?.usedAt?.toMillis());
    expect(usedAfterRetry?.usedBy).toBe(usedBeforeRetry?.usedBy);
    expect(usedAfterRetry?.usedBranchId).toBe(usedBeforeRetry?.usedBranchId);
  });

  it("chỉ system admin đọc được tổng quan hệ thống", async () => {
    const salonId = "salon-system-admin";
    await seedOwner("owner-system-admin-target", salonId);
    await db.collection("users").doc("system-admin").set({
      role: "system_admin",
      name: "Quản trị hệ thống",
      isActive: true,
    });

    await expect(
      getSystemAdminOverview.run(requestFor("owner-system-admin-target", {})),
    ).rejects.toMatchObject({ details: { errorCode: "FORBIDDEN" } });
    await expect(getSystemAdminOverview.run(requestFor("", {}))).rejects.toMatchObject({
      details: { errorCode: "UNAUTHENTICATED" },
    });

    const overview = await getSystemAdminOverview.run(requestFor("system-admin", {}));
    expect(overview.salons.total).toBe(1);
  });

  it("khóa toàn bộ callable ghi Admin khi flag server mặc định tắt", async () => {
    const salonId = "salon-admin-read-only";
    const adminId = "system-admin-read-only";
    await seedOwner("owner-admin-read-only", salonId);
    await db.collection("users").doc(adminId).set({
      role: "system_admin",
      name: "Quản trị hệ thống",
      isActive: true,
    });

    const writeAttempts = await Promise.allSettled([
      updateSystemAdminSalonStatus.run(
        requestFor(adminId, { salonId, status: "suspended", reason: "test" }),
      ),
      updateSystemFeatureFlags.run(requestFor(adminId, { features: { maintenanceMode: true } })),
      updateSystemAdminUserStatus.run(
        requestFor(adminId, { uid: "owner-admin-read-only", isActive: false, reason: "test" }),
      ),
      cancelSessionAsSystemAdmin.run(
        requestFor(adminId, { sessionId: "session-not-used", reason: "test" }),
      ),
    ]);

    for (const attempt of writeAttempts) {
      expect(attempt).toMatchObject({
        status: "rejected",
        reason: { details: { errorCode: "ADMIN_WRITE_DISABLED" } },
      });
    }
    expect((await db.collection("salons").doc(salonId).get()).data()).toMatchObject({
      name: "HAIRCUT Test",
    });
    expect((await db.collection("salons").doc(salonId).get()).data()).not.toHaveProperty("status");
    expect((await db.collection("users").doc("owner-admin-read-only").get()).data()?.isActive).toBe(
      true,
    );
  });

  it("chỉ cho phép callable ghi khi flag server được bật rõ ràng", async () => {
    const salonId = "salon-admin-write-flag";
    const adminId = "system-admin-write-flag";
    await seedOwner("owner-admin-write-flag", salonId);
    await db.collection("users").doc(adminId).set({
      role: "system_admin",
      name: "Quản trị hệ thống",
      isActive: true,
    });
    process.env.ADMIN_WRITE_OPERATIONS_ENABLED = "true";

    try {
      await updateSystemAdminSalonStatus.run(
        requestFor(adminId, {
          salonId,
          status: "suspended",
          reason: "Kiểm thử flag",
        }),
      );
    } finally {
      delete process.env.ADMIN_WRITE_OPERATIONS_ENABLED;
    }

    expect((await db.collection("salons").doc(salonId).get()).data()?.status).toBe("suspended");
  });

  it("staff cannot request salon deletion even with a recent authenticated session", async () => {
    await seedOwner("delete-owner", "delete-salon");
    await db
      .doc("users/delete-staff")
      .set({ salonId: "delete-salon", role: "staff", isActive: true });
    await expect(
      requestSalonDeletion.run(
        recentRequestFor("delete-staff", { salonId: "delete-salon", salonName: "Salon" }),
      ),
    ).rejects.toMatchObject({ code: "permission-denied" });
    expect((await db.collection("salon_deletion_jobs").get()).size).toBe(0);
  });

  it("yêu cầu xóa salon idempotent và có thể hủy trong thời gian chờ", async () => {
    const salonId = "salon-deletion-flow";
    const ownerId = "owner-deletion-flow";
    await seedOwner(ownerId, salonId);

    const first = await requestSalonDeletion.run(
      recentRequestFor(ownerId, { salonId, salonName: "HAIRCUT Test" }),
    );
    const repeated = await requestSalonDeletion.run(
      recentRequestFor(ownerId, { salonId, salonName: "HAIRCUT Test" }),
    );
    expect(first).toMatchObject({ status: "requested", alreadyRequested: false });
    expect(repeated).toMatchObject({
      status: "requested",
      alreadyRequested: true,
      executeAfterMs: first.executeAfterMs,
    });
    expect((await db.collection("salons").doc(salonId).get()).data()?.status).toBe(
      "pending_deletion",
    );
    expect(await getSalonDeletionStatus.run(recentRequestFor(ownerId, { salonId }))).toMatchObject({
      status: "requested",
      executeAfterMs: first.executeAfterMs,
    });

    await cancelSalonDeletion.run(recentRequestFor(ownerId, { salonId }));
    expect((await db.collection("salons").doc(salonId).get()).data()).toMatchObject({
      status: "active",
      isActive: true,
    });
    expect((await db.collection("salon_deletion_jobs").doc(salonId).get()).data()?.status).toBe(
      "cancelled",
    );
  });

  it("xóa dữ liệu khách theo trang, tiếp tục sau retry và không trừ số khách hai lần", async () => {
    const salonId = "salon-customer-deletion";
    const customerId = "customer-deletion";
    const ownerId = "owner-customer-deletion";
    const recordCount = 620;
    await seedOwner(ownerId, salonId, { customerCount: 1 });
    await db.collection("customers").doc(customerId).set({
      salonId,
      name: "Khách cần xóa",
      points: 3,
      createdAt: Timestamp.now(),
    });
    await db
      .collection("photo_upload_operations")
      .doc("op-customer-deletion")
      .set({
        operationId: "op-customer-deletion",
        requestId: "request-customer-deletion",
        salonId,
        branchId: "branch-deletion",
        customerId,
        sessionId: "session-customer-deletion",
        staffUid: "staff-customer-deletion",
        storagePath:
          `salons/${salonId}/customers/${customerId}/sessions/session-customer-deletion/` +
          "op-customer-deletion.jpg",
        status: "finalized",
        createdAt: Timestamp.now(),
      });

    for (let start = 0; start < recordCount; start += 400) {
      const batch = db.batch();
      for (let index = start; index < Math.min(start + 400, recordCount); index += 1) {
        batch.set(
          db.collection("haircut_records").doc(`deletion-record-${String(index).padStart(4, "0")}`),
          {
            salonId,
            customerId,
            branchId: "branch-deletion",
            createdAt: Timestamp.fromMillis(1_700_000_000_000 + index),
          },
        );
      }
      await batch.commit();
    }

    const deletionRequest = requestFor(ownerId, { salonId, customerId });
    await expect(deleteCustomerData.run(deletionRequest)).rejects.toMatchObject({
      code: "unavailable",
    });

    const jobId = createHash("sha256")
      .update(`customer-deletion:${salonId}:${customerId}`)
      .digest("hex");
    const firstJob = (await db.collection("customer_deletion_jobs").doc(jobId).get()).data();
    expect(firstJob).toMatchObject({
      status: "partial",
      deletedRecords: 500,
      remainingDocuments: 2,
    });
    expect(firstJob?.collectionCursors?.haircut_records).toEqual(expect.any(String));
    expect((await db.collection("customers").doc(customerId).get()).exists).toBe(true);
    expect((await db.collection("salons").doc(salonId).get()).data()?.customerCount).toBe(1);

    const remainingAfterFirstAttempt = await db
      .collection("haircut_records")
      .where("salonId", "==", salonId)
      .where("customerId", "==", customerId)
      .get();
    expect(remainingAfterFirstAttempt.size).toBe(120);

    const completed = await deleteCustomerData.run(deletionRequest);
    expect(completed).toMatchObject({
      status: "completed",
      deletedRecords: recordCount,
    });
    expect((await db.collection("customers").doc(customerId).get()).exists).toBe(false);
    expect((await db.collection("salons").doc(salonId).get()).data()?.customerCount).toBe(0);
    expect(
      (await db.collection("photo_upload_operations").doc("op-customer-deletion").get()).exists,
    ).toBe(false);
    expect(
      (
        await db
          .collection("haircut_records")
          .where("salonId", "==", salonId)
          .where("customerId", "==", customerId)
          .get()
      ).empty,
    ).toBe(true);

    const repeated = await deleteCustomerData.run(deletionRequest);
    expect(repeated).toMatchObject({
      status: "completed",
      deletedRecords: recordCount,
    });
    expect((await db.collection("salons").doc(salonId).get()).data()?.customerCount).toBe(0);
  });

  it.each(["waiting", "serving"] as const)(
    "đóng lượt %s hết hạn, xóa con trỏ active và ghi audit đúng một lần",
    async (status) => {
      const salonId = `salon-expiry-${status}`;
      const branchId = `branch-expiry-${status}`;
      const customerId = `customer-expiry-${status}`;
      const sessionId = `session-expiry-${status}`;
      const now = Timestamp.now();
      const activeRef = db
        .collection("active_service_sessions")
        .doc(activeSessionDocId(salonId, customerId));

      await Promise.all([
        db
          .collection("chair_sessions")
          .doc(sessionId)
          .set({
            salonId,
            branchId,
            customerId,
            status,
            isOpen: true,
            expiresAt: Timestamp.fromMillis(now.toMillis() - 60_000),
            updatedAt: now,
          }),
        activeRef.set({
          salonId,
          branchId,
          customerId,
          sessionId,
          status,
          updatedAt: now,
        }),
      ]);

      await runExpirySweep();

      expect((await db.collection("chair_sessions").doc(sessionId).get()).data()).toMatchObject({
        status: "cancelled",
        isOpen: false,
        cancellationReason: "expired",
      });
      expect((await activeRef.get()).exists).toBe(false);
      const audits = await db
        .collection("audit_events")
        .where("action", "==", "session.expired")
        .where("targetId", "==", sessionId)
        .get();
      expect(audits.size).toBe(1);
      expect(audits.docs[0]?.data()).toMatchObject({
        salonId,
        branchId,
        actorId: "system",
        actorRole: "system",
      });
    },
  );

  it("hết hạn pending_approval đồng bộ yêu cầu điểm và chặn owner duyệt", async () => {
    const salonId = "salon-expiry-pending";
    const branchId = "branch-expiry-pending";
    const customerId = "customer-expiry-pending";
    const sessionId = "session-expiry-pending";
    const ownerId = "owner-expiry-pending";
    const now = Timestamp.now();
    const activeRef = db
      .collection("active_service_sessions")
      .doc(activeSessionDocId(salonId, customerId));

    await seedOwner(ownerId, salonId, { customerCount: 1 });
    await seedBranch(salonId, branchId);
    await Promise.all([
      db.collection("customers").doc(customerId).set({
        salonId,
        name: "Khách hết hạn",
        points: 7,
        allowPhoto: true,
      }),
      db
        .collection("chair_sessions")
        .doc(sessionId)
        .set({
          salonId,
          branchId,
          customerId,
          status: "pending_approval",
          isOpen: true,
          expiresAt: Timestamp.fromMillis(now.toMillis() - 60_000),
          updatedAt: now,
        }),
      db
        .collection("point_requests")
        .doc(sessionId)
        .set({
          salonId,
          branchId,
          customerId,
          sessionId,
          status: "pending",
          pointsRequested: 1,
          photoUrls: ["https://example.test/not-a-storage-photo.jpg"],
          createdAt: now,
          updatedAt: now,
        }),
      activeRef.set({
        salonId,
        branchId,
        customerId,
        sessionId,
        status: "pending_approval",
        updatedAt: now,
      }),
    ]);

    await runExpirySweep();

    expect((await db.collection("point_requests").doc(sessionId).get()).data()).toMatchObject({
      status: "rejected",
      rejectedBy: "system",
      processedBy: "system",
      rejectionReason: "expired",
      photoUrls: [],
    });
    expect((await db.collection("chair_sessions").doc(sessionId).get()).data()).toMatchObject({
      status: "cancelled",
      isOpen: false,
      cancellationReason: "expired",
    });
    expect((await activeRef.get()).exists).toBe(false);
    await expect(
      approvePointRequest.run(requestFor(ownerId, { salonId, requestId: sessionId })),
    ).rejects.toMatchObject({
      details: { errorCode: "REQUEST_ALREADY_PROCESSED" },
    });
    expect((await db.collection("customers").doc(customerId).get()).data()?.points).toBe(7);
    expect(
      (
        await db
          .collection("audit_events")
          .where("action", "==", "point_request.rejected")
          .where("targetId", "==", sessionId)
          .get()
      ).size,
    ).toBe(1);
  });

  it("chạy lại scheduler không ghi audit hoặc xử lý lượt hết hạn lần hai", async () => {
    const salonId = "salon-expiry-retry";
    const branchId = "branch-expiry-retry";
    const customerId = "customer-expiry-retry";
    const sessionId = "session-expiry-retry";
    const now = Timestamp.now();

    await db
      .collection("chair_sessions")
      .doc(sessionId)
      .set({
        salonId,
        branchId,
        customerId,
        status: "waiting",
        isOpen: true,
        expiresAt: Timestamp.fromMillis(now.toMillis() - 60_000),
        updatedAt: now,
      });

    await runExpirySweep();
    await runExpirySweep();

    const audits = await db
      .collection("audit_events")
      .where("action", "==", "session.expired")
      .where("targetId", "==", sessionId)
      .get();
    expect(audits.size).toBe(1);
    expect((await db.collection("chair_sessions").doc(sessionId).get()).data()).toMatchObject({
      status: "cancelled",
      isOpen: false,
    });
  });

  it("chỉ xác nhận lời mời nhân viên qua callable tường minh và idempotent", async () => {
    const salonId = "salon-staff-invite";
    const branchId = "branch-staff-invite";
    const staffId = "staff-invite";
    await seedOwner("owner-staff-invite", salonId);
    await seedBranch(salonId, branchId);
    await db
      .collection("users")
      .doc(staffId)
      .set({
        salonId,
        role: "staff",
        name: "Nhân viên được mời",
        email: "staff-invite@example.test",
        isActive: true,
        branchId,
        branchIds: [branchId],
        inviteStatus: "pending",
      });

    await expect(
      getManagerSessionHistory.run(requestFor(staffId, { salonId, branchId, limit: 10 })),
    ).rejects.toMatchObject({
      details: { errorCode: "FORBIDDEN" },
    });
    expect((await db.collection("users").doc(staffId).get()).data()?.inviteStatus).toBe("pending");

    await expect(
      acceptStaffInvite.run(requestFor(staffId, {}, { email: "another-person@example.test" })),
    ).rejects.toMatchObject({
      details: { errorCode: "FORBIDDEN" },
    });
    expect((await db.collection("users").doc(staffId).get()).data()?.inviteStatus).toBe("pending");

    const authToken = { email: "staff-invite@example.test" };
    const first = await acceptStaffInvite.run(requestFor(staffId, {}, authToken));
    const repeated = await acceptStaffInvite.run(requestFor(staffId, {}, authToken));

    expect(first).toEqual({ accepted: true, alreadyAccepted: false });
    expect(repeated).toEqual({ accepted: true, alreadyAccepted: true });
    expect((await db.collection("users").doc(staffId).get()).data()).toMatchObject({
      inviteStatus: "accepted",
      acceptedBy: staffId,
    });
    await expect(
      getManagerSessionHistory.run(requestFor(staffId, { salonId, branchId, limit: 10 })),
    ).resolves.toMatchObject({ sessions: [] });
    const audits = await db
      .collection("audit_events")
      .where("action", "==", "staff.invite_accepted")
      .where("targetId", "==", staffId)
      .get();
    expect(audits.size).toBe(1);
    expect(audits.docs[0]?.data()).toMatchObject({
      salonId,
      actorId: staffId,
      actorRole: "staff",
    });
  });
});

async function seedOwner(uid: string, salonId: string, salonPatch: Record<string, unknown> = {}) {
  await Promise.all([
    db.collection("users").doc(uid).set({
      salonId,
      role: "owner",
      name: "Chủ salon",
      isActive: true,
      branchIds: [],
    }),
    db
      .collection("salons")
      .doc(salonId)
      .set({
        name: "HAIRCUT Test",
        ownerId: uid,
        plan: "free",
        freeCustomerLimit: 50,
        pointPerVisit: 1,
        customerCount: 0,
        ...salonPatch,
      }),
  ]);
}

async function seedBranch(salonId: string, branchId: string, isActive = true) {
  await db.collection("branches").doc(branchId).set({
    salonId,
    name: "Chi nhánh kiểm thử",
    isActive,
  });
}

function activeSessionDocId(salonId: string, customerId: string) {
  return createHash("sha256").update(`${salonId}:${customerId}`).digest("hex").slice(0, 40);
}

async function runExpirySweep() {
  await expireStaleServiceSessions.run({ scheduleTime: new Date().toISOString() });
}

function requestFor(
  uid: string,
  data: Record<string, unknown>,
  token: Record<string, unknown> = {},
) {
  return {
    data,
    auth: { uid, token },
    rawRequest: { headers: {}, ip: "127.0.0.1" },
  } as never;
}

function recentRequestFor(uid: string, data: Record<string, unknown>) {
  return {
    data,
    auth: { uid, token: { auth_time: Math.floor(Date.now() / 1000) } },
    rawRequest: { headers: {}, ip: "127.0.0.1" },
  } as never;
}
