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

/** What a typed phone number may contain besides digits: spaces, + - ( ) . / and the invisible direction marks WhatsApp pastes. */
const PHONE_CHARACTERS = /^[\s+\-().\/\u200E\u200F\u202A-\u202E\u2066-\u2069\d\u0660-\u0669\u06F0-\u06F9]+$/;

/**
 * True for a valid Egyptian number in E.164 digits (no "+"): a mobile is 20 + 1[0125] + 8 digits,
 * a landline 20 + area code (2-9…) + subscriber, 11 digits in all.
 */
function isEgyptian(digits: string, mobileOnly: boolean): boolean {
  if (/^201[0125]\d{8}$/.test(digits)) return true;
  return !mobileOnly && /^20[2-9]\d{8}$/.test(digits);
}

/**
 * Normalises a phone number to E.164. Egyptian numbers are the common case, however they
 * are typed: "010 1234 5678", "٠١٠ ١٢٣٤ ٥٦٧٨", "+20 10 1234 5678", "+20 010 1234 5678",
 * "+010 1234 5678", "0020 10 1234 5678" and "20 10 1234 5678" all become "+201012345678".
 * Other countries need their code ("+971 50…" or "00971 50…"). Anything else, including
 * text around the digits or an Egyptian number of the wrong length, is null.
 * `mobile`: refuse Egyptian landlines (the wallet link goes to WhatsApp).
 */
export function normalizePhone(raw: string, options: { mobile?: boolean } = {}): string | null {
  if (!PHONE_CHARACTERS.test(raw)) return null;
  const text = westernDigits(raw);
  let number = text.replace(/\D/g, "");
  if (!number) return null;
  // A "+" before the first digit, even after a bracket or a direction mark.
  let international = /^\D*\+/.test(text);
  if (number.startsWith("00")) {
    number = number.slice(2); // 0020…, +0020…
    international = true;
  } else if (international && number.startsWith("0")) {
    international = false; // "+010…": a local number with a stray plus
  }
  if (!international) {
    if (/^0\d{9,10}$/.test(number)) number = "20" + number.slice(1); // 010 1234 5678, 02 1234 5678
    else if (/^1\d{9}$/.test(number)) number = "20" + number; // 10 1234 5678
    else if (!number.startsWith("20")) return null; // no country code and not Egyptian
  }
  if (/^200\d{9,10}$/.test(number)) number = "20" + number.slice(3); // +20 010…: the 0 is the trunk prefix
  if (number.startsWith("20")) return isEgyptian(number, !!options.mobile) ? "+" + number : null;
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
