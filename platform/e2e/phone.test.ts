// Phone number normalisation: every way Egyptians type the same mobile. Run: npx tsx e2e/phone.test.ts
import { normalizePhone } from "../src/lib/member";
const cases: Array<[string, string | null]> = [
  ["01012345678", "+201012345678"],
  ["010 1234 5678", "+201012345678"],
  ["010-1234-5678", "+201012345678"],
  ["+20 10 1234 5678", "+201012345678"],
  ["+201012345678", "+201012345678"],
  ["201012345678", "+201012345678"],
  ["00201012345678", "+201012345678"],
  ["0020 101 234 5678", "+201012345678"],
  ["+20 010 1234 5678", "+201012345678"],
  ["1012345678", "+201012345678"],
  ["٠١٠١٢٣٤٥٦٧٨", "+201012345678"],
  ["٠١٠ ١٢٣٤ ٥٦٧٨", "+201012345678"],
  ["+٢٠ ١٠ ١٢٣٤ ٥٦٧٨", "+201012345678"],
  ["۰۱۰۱۲۳۴۵۶۷۸", "+201012345678"],
  ["+971 50 123 4567", "+971501234567"],
  ["+44 7700 900123", "+447700900123"],
  ["12345", null],
  ["12345678", null],
  ["971501234567", null],
  ["00971 50 123 4567", "+971501234567"],
  ["+1 650 555 1234", "+16505551234"],
  ["\u200f+20 10 1234 5678", "+201012345678"],
  ["(+20) 10 1234 5678", "+201012345678"],
  [" 010 1234 5678 ", "+201012345678"],
  ["٠٠٢٠١٠١٢٣٤٥٦٧٨", "+201012345678"],
  ["abc", null],
  // review round 2
  ["+010 1234 5678", "+201012345678"],
  ["+00 20 10 1234 5678", "+201012345678"],
  ["+0020 10 1234 5678", "+201012345678"],
  ["010.1234.5678", "+201012345678"],
  ["+20 10 1234 567", null],
  ["+2010123456789", null],
  ["01312345678", null],
  ["1x0x1x2x3x4x5x6x7x8", null],
  ["call 01012345678 now", null],
  ["02 1234 5678", "+20212345678"],
  ["+20 2 1234 5678", "+20212345678"],
  ["040 1234567", "+20401234567"],
];
const mobileOnly: Array<[string, string | null]> = [
  ["010 1234 5678", "+201012345678"],
  ["02 1234 5678", null],
  ["+20 2 1234 5678", null],
  ["+971 50 123 4567", "+971501234567"],
];
let bad = 0;
for (const [input, want] of mobileOnly) {
  const got = normalizePhone(input, { mobile: true });
  const ok = got === want;
  if (!ok) bad++;
  console.log((ok ? "ok   " : "FAIL ") + ("mobile " + JSON.stringify(input)).padEnd(26) + " -> " + String(got).padEnd(16) + (ok ? "" : " want " + want));
}
for (const [input, want] of cases) {
  const got = normalizePhone(input);
  const ok = got === want;
  if (!ok) bad++;
  console.log((ok ? "ok   " : "FAIL ") + JSON.stringify(input).padEnd(26) + " -> " + String(got).padEnd(16) + (ok ? "" : " want " + want));
}
console.log(bad ? `${bad} failing` : `all ${cases.length + mobileOnly.length} pass`);
if (bad) process.exit(1);
