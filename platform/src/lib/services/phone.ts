import { HttpError } from "@/lib/http";
import { PHONE_HELP, normalizePhone } from "@/lib/member";

/**
 * A phone number from a form or the API in its one stored form ("+201012345678"), or a 422
 * the form shows next to the field. Nothing stores a number as typed: the scanner lookup,
 * the duplicate check and the WhatsApp links all rely on the canonical form.
 */
export function phoneOr422(raw: string, options: { mobile?: boolean } = {}): string {
  const phone = normalizePhone(raw, options);
  if (!phone) throw new HttpError(422, "Validation failed", [{ path: "phone", message: PHONE_HELP }]);
  return phone;
}

/** For optional fields: undefined leaves the number unchanged, null or "" clears it. */
export function optionalPhoneOr422(raw: string | null | undefined): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw.trim() === "") return null;
  return phoneOr422(raw);
}
