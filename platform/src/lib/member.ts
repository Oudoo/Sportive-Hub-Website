import { randomInt } from "node:crypto";

/**
 * Membership identity helpers: the member code shown as a QR at the desk,
 * partner coupon codes, and Egyptian phone numbers in one canonical form.
 */

/** No 0/O or 1/I, so codes survive being read out loud. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length: number): string {
  let code = "";
  for (let i = 0; i < length; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/** SHM-XXXXXXXX: what the member's wallet QR encodes. Identifies, never authenticates. */
export const MEMBER_CODE_PATTERN = /^SHM-[A-Z0-9]{8}$/;
export function generateMemberCode(): string {
  return "SHM-" + randomCode(8);
}

/** The QR payload staff scanners look for. */
export const MEMBER_QR_PREFIX = "SHP:";
export function memberQrPayload(memberCode: string): string {
  return MEMBER_QR_PREFIX + memberCode;
}

/** PT-XXXXXXXX: a member's coupon for a partner offer. */
export const PARTNER_CODE_PATTERN = /^PT-[A-Z0-9]{8}$/;
export function generatePartnerCode(): string {
  return "PT-" + randomCode(8);
}

/** What to show when a number does not parse. Bilingual: the reception poster is. */
export const PHONE_HELP =
  "Enter a valid mobile number, e.g. 010 1234 5678 (outside Egypt, start with + and the country code) · اكتب رقم موبايل صحيح، مثلاً \u2066010 1234 5678\u2069 (لو الرقم من بره مصر، ابدأ بـ + وكود الدولة)";

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits, as Arabic phone keyboards type them, to 0-9. */
export function westernDigits(raw: string): string {
  return raw.replace(/[٠-٩۰-۹]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/**
 * Normalises a phone number to E.164. Egyptian mobiles are the common case, however
 * they are typed: "010 1234 5678", "٠١٠ ١٢٣٤ ٥٦٧٨", "+20 10 1234 5678", "+20 010 1234 5678",
 * "0020 10 1234 5678" and "20 10 1234 5678" all become "+201012345678".
 * Other countries need their code ("+971 50…" or "00971 50…"). Anything else is null.
 */
export function normalizePhone(raw: string): string | null {
  const text = westernDigits(raw);
  let number = text.replace(/\D/g, "");
  if (!number) return null;
  // A "+" before the first digit, even after a bracket or the invisible direction marks WhatsApp pastes.
  let international = /^\D*\+/.test(text);
  if (!international && number.startsWith("00")) {
    number = number.slice(2);
    international = true;
  }
  if (number.startsWith("200") && number.length === 13) number = "20" + number.slice(3); // +20 010…: the 0 is the trunk prefix
  else if (!international && number.startsWith("0") && number.length === 11) number = "20" + number.slice(1); // 010…
  else if (!international && number.startsWith("1") && number.length === 10) number = "20" + number; // 10…
  else if (!international && !(number.startsWith("20") && number.length === 12)) return null; // no country code and not Egyptian
  if (number.length < 8 || number.length > 15) return null;
  return "+" + number;
}

/** "+201012345678" -> "+20 101 234 5678" for display. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const m = e164.match(/^\+20(\d{3})(\d{3})(\d{4})$/);
  return m ? `+20 ${m[1]} ${m[2]} ${m[3]}` : e164;
}

/** The wa.me link for a number in E.164 form, with an optional pre-filled message. */
export function whatsappLink(e164: string, message?: string): string {
  const number = e164.replace(/\D/g, "");
  return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
