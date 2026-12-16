import { randomInt } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  normalizeWheelSlots,
  selectWeightedWheelSlotByDraw,
  wheelConfigVersion,
} from "../../businessRules";
import { salonOwnerSwitches } from "../salons/publicContact";
import { requireRewardDocumentId } from "./customerRedemption";

export function assertWheelLookupRole(user: {
  role: string;
  canAwardPointsDirectly?: boolean;
  canRedeemRewards?: boolean;
}) {
  if (
    user.role !== "owner" &&
    !(
      user.role === "staff" &&
      (user.canAwardPointsDirectly === true || user.canRedeemRewards === true)
    )
  ) {
    throw new HttpsError("permission-denied", "Tài khoản chưa được cấp quyền tra cứu khách.");
  }
}

export function wheelPhoneVariants(term: string) {
  if (/\p{L}/u.test(term)) return null;
  const compact = term.replace(/[\s().-]/gu, "");
  if (/^\d{3}$/u.test(term.replace(/\s/g, ""))) return null;
  const national = compact.replace(/^\+?84/u, "0");
  if (!/^0[35789]\d{8}$/u.test(national)) {
    throw new HttpsError("invalid-argument", "Nhập tên, số điện thoại hoặc 3 số cuối.");
  }
  return [national, "+84" + national.slice(1), "84" + national.slice(1)];
}

// No reward, points or ledger writes. Only the server can return an eligible preview sector.
export async function checkWheelPreview(
  db: Firestore,
  salonId: string,
  input: { customerId?: unknown; spin?: unknown; configVersion?: unknown },
) {
  const customerId = requireRewardDocumentId(input.customerId);
  const [salon, customer, wheel] = await db.getAll(
    db.doc(`salons/${salonId}`),
    db.doc(`customers/${customerId}`),
    db.doc(`lucky_wheel/${salonId}`),
  );
  if (!salon.exists || !salonOwnerSwitches(salon.data()).allowWebWheel) {
    throw new HttpsError("failed-precondition", "Vòng quay đang tạm dừng.");
  }
  if (!customer.exists || customer.get("salonId") !== salonId) {
    throw new HttpsError("not-found", "Không tìm thấy khách trong salon.");
  }
  const data = wheel.data();
  const points = customer.get("points") ?? 0;
  const requiredPoints = data?.requiredPoints;
  if (
    !Number.isSafeInteger(points) ||
    points < 0 ||
    !Number.isSafeInteger(requiredPoints) ||
    requiredPoints < 1 ||
    requiredPoints > 10000 ||
    !Array.isArray(data?.slots) ||
    data.slots.length > 6
  ) {
    throw new HttpsError("failed-precondition", "Không thể xác minh điểm hoặc cấu hình vòng quay.");
  }
  let active;
  try {
    active = normalizeWheelSlots(data.slots).filter((slot) => slot.active && slot.label);
  } catch {
    throw new HttpsError("failed-precondition", "Cấu hình vòng quay không hợp lệ.");
  }
  if (!active.length) throw new HttpsError("failed-precondition", "Chưa có ô quà đang bật.");
  const configVersion = wheelConfigVersion(data.configVersion);
  let selectedSlotId: string | null = null;
  if (input.spin === true && input.configVersion === configVersion && points >= requiredPoints) {
    const total = active.reduce((sum, slot) => sum + slot.weight, 0);
    selectedSlotId = selectWeightedWheelSlotByDraw(active, randomInt(total))?.slotId ?? null;
  }
  return {
    points,
    requiredPoints,
    configVersion,
    selectedSlotId,
    slots: active.map(({ slotId, label }) => ({ slotId, label })),
  };
}
