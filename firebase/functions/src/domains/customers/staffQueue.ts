import type { Firestore } from "firebase-admin/firestore";
import { staffContact, staffText } from "./staffContact";

const millis = (value: { toMillis?: () => number } | undefined) => value?.toMillis?.() ?? null;

export async function readStaffQueue(db: Firestore, salonId: string, branchId: string) {
  const rows = await db
    .collection("chair_sessions")
    .where("salonId", "==", salonId)
    .where("branchId", "==", branchId)
    .where("status", "in", ["waiting", "serving", "pending_approval"])
    .orderBy("createdAt", "desc")
    .limit(100)
    .get();
  const now = Date.now();
  return {
    sessions: rows.docs.flatMap((doc) => {
      const d = doc.data();
      const expiresAtMs = millis(d.expiresAt);
      if (expiresAtMs !== null && expiresAtMs <= now) return [];
      const summary = d.customerSummary ?? {};
      const customerId = String(d.customerId || "");
      return [
        {
          id: doc.id,
          salonId,
          branchId,
          customerId,
          branchName: String(d.branchName || d.mirrorName || "Chi nhánh"),
          branchAddress: String(d.branchAddress || ""),
          mirrorId: String(d.mirrorId || ""),
          mirrorName: String(d.mirrorName || ""),
          status: d.status === "serving" && !d.assignedStaffId ? "pending_approval" : d.status,
          assignedStaffId: String(d.assignedStaffId || ""),
          assignedStaffName: String(d.assignedStaffName || ""),
          createdAtMs: millis(d.createdAt),
          claimedAtMs: millis(d.claimedAt),
          expiresAtMs,
          note: staffText(d.note),
          cancellationReason: staffText(d.cancellationReason),
          pointsRequested: typeof d.pointsRequested === "number" ? d.pointsRequested : null,
          approvalMode: String(d.approvalMode || ""),
          photoConsentGranted: d.photoConsentGranted === true,
          customer: {
            id: customerId,
            ...staffContact(summary),
            points: Math.max(0, Number(summary.points ?? 0)),
            allowPhoto: summary.allowPhoto === true,
          },
        },
      ];
    }),
  };
}
