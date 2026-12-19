import { HttpsError } from "firebase-functions/v2/https";

type Contact = { name?: unknown; phone?: unknown; phoneLast4?: unknown };

// Always build a new allowlisted object. Stored and legacy summaries are never
// passed through to staff, including when opening a session predating this API.
export function staffContact(customer: Contact) {
  const digits = String(customer.phoneLast4 || customer.phone || "").replace(/\D/g, "");
  const phoneLast3 = digits.length >= 3 ? digits.slice(-3) : "";
  const name = String(customer.name || "Khách hàng").trim();
  return {
    name: /^Khách\s+\d{4,}$/iu.test(name)
      ? "Khách " + (phoneLast3 || name.slice(-3))
      : staffText(name).replace(/\d{4,}/gu, (value) => "••• " + value.slice(-3)),
    phoneLast3,
  };
}

export function staffText(value: unknown) {
  return String(value ?? "").replace(
    /(?:\+?84|0)(?:[ .()-]*\d){9,10}(?!\d)/gu,
    (phone) => "••• " + phone.replace(/\D/g, "").slice(-3),
  );
}

export type PhoneConfirmation = { phoneLast3?: unknown; phoneLast4?: unknown };

// The customer ID and caller's verified membership determine the record.
// Never validate a staff guess against the hidden fourth digit, even on old clients.
export function confirmedDigits(input: PhoneConfirmation, staff: boolean) {
  const { phoneLast3, phoneLast4 } = input;
  if (
    staff &&
    phoneLast4 === undefined &&
    typeof phoneLast3 === "string" &&
    /^\d{3}$/u.test(phoneLast3)
  )
    return phoneLast3;
  if (phoneLast3 === undefined && typeof phoneLast4 === "string" && /^\d{4}$/u.test(phoneLast4))
    return staff ? phoneLast4.slice(-3) : phoneLast4;
  throw new HttpsError(
    "invalid-argument",
    staff ? "Nhập đúng 3 số cuối điện thoại." : "Nhập đúng 4 số cuối điện thoại.",
  );
}
export function matchesDigits(stored: unknown, expected: string) {
  return typeof stored === "string" && /^\d{4}$/u.test(stored) && stored.endsWith(expected);
}
