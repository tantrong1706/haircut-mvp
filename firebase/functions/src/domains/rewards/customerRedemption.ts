import { Timestamp, type DocumentData } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { confirmedDigits, matchesDigits, type PhoneConfirmation } from "../customers/staffContact";
import {
  effectiveRewardStatus,
  normalizeAllowedBranchIds,
  normalizeRedemptionScope,
  rewardLookupReason,
} from "../../businessRules";

export function requireRewardDocumentId(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new HttpsError("invalid-argument", "Thông tin khách hoặc quà không hợp lệ.");
  }
  return value;
}

export function parseRewardCustomerIdentity(
  input: ({ customerId?: unknown } & PhoneConfirmation) | undefined,
  staff = false,
) {
  const customerId = requireRewardDocumentId(input?.customerId);
  return { customerId, suffix: confirmedDigits(input ?? {}, staff) };
}

export function assertRewardCustomerPhone(customer: DocumentData | undefined, suffix: string) {
  if (!matchesDigits(customer?.phoneLast4, suffix)) {
    throw new HttpsError("permission-denied", "Số cuối không khớp khách đã chọn.");
  }
}

export function redeemableCustomerGift(
  id: string,
  reward: DocumentData,
  salonId: string,
  branchId: string,
  nowMs: number,
) {
  const expiresAtMs = reward.expiresAt instanceof Timestamp ? reward.expiresAt.toMillis() : null;
  if (
    rewardLookupReason({
      found: true,
      requestSalonId: salonId,
      rewardSalonId: String(reward.salonId || ""),
      branchId,
      branchSalonId: salonId,
      branchActive: true,
      status: effectiveRewardStatus(reward.status, expiresAtMs, nowMs),
      redemptionScope: normalizeRedemptionScope(reward.redemptionScope),
      allowedBranchIds: normalizeAllowedBranchIds(reward.allowedBranchIds),
    }) !== "OK"
  )
    return [];
  return [{ id, rewardName: String(reward.rewardName || "Quà"), expiresAtMs }];
}
