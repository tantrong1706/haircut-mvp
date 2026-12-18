export type Contact = { name?: string; phone?: string; phoneLast4?: string; phoneLast3?: string };
export function phoneTail(customer?: Contact | null) {
  const digits = (customer?.phoneLast3 || customer?.phoneLast4 || customer?.phone || "").replace(
    /\D/g,
    "",
  );
  return digits.length >= 3 ? digits.slice(-3) : "";
}

export function salonPhoneLabel(customer?: Contact | null) {
  const tail = phoneTail(customer);
  return tail ? `••• ${tail}` : "Chưa có SĐT";
}

export function salonCustomerName(customer?: Contact | null) {
  const name = customer?.name || "Khách hàng";
  const suffix = customer?.phoneLast4;
  return suffix && /^\d{4}$/.test(suffix) && name === `Khách ${suffix}`
    ? `Khách ${suffix.slice(-3)}`
    : name;
}

// A search fragment is not a customer identity. Keep the selected record's
// original four-digit contract for server-side points and gift checks.
export function matchingCustomerSuffix(customer: Contact | undefined, term?: string) {
  const stored = customer?.phoneLast4 ?? "";
  return term && /^\d{3}$/.test(term) && /^\d{4}$/.test(stored) && stored.endsWith(term)
    ? stored
    : undefined;
}
