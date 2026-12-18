import { salonPhoneLabel, type Contact } from "../salon/customerLabel";

export function ownerPhoneLabel(customer?: Contact | null) {
  const compact = customer?.phone?.trim().replace(/[\s().-]/gu, "") ?? "";
  const domestic = compact.replace(/^\+?84(?=\d{9}$)/u, "0");
  return /^0\d{9}$/u.test(domestic) ? domestic : salonPhoneLabel(customer);
}
