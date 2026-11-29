import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { JoinForm } from "@/components/auth/JoinForm";
import { getSessionUser, homeFor } from "@/lib/auth/session";
import { FOCUS_AREAS, JOIN_SOURCES, type FocusArea, type JoinSource } from "@/lib/format";
import { getSettings } from "@/lib/loyalty";
import { isBranch } from "@/lib/qr";
import { REFERRAL_CODE_PATTERN, REFERRAL_COOKIE, normalizeReferralCode } from "@/lib/referral";

export const metadata: Metadata = { title: "Join" };

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Where to go after joining: only the member's own portal, e.g. a room check-in they scanned before joining. */
function safePortalNext(value: string | undefined): string | undefined {
  if (!value || !value.startsWith("/portal/") || /\/\/|\\/.test(value)) return undefined;
  // Resolve it the way the browser will ("/portal/%2e%2e/m/x" is "/m/x") and check again.
  try {
    const url = new URL(value, "https://app.invalid");
    return url.origin === "https://app.invalid" && url.pathname.startsWith("/portal/") ? url.pathname + url.search : undefined;
  } catch {
    return undefined;
  }
}

/**
 * /join?ref=SPORT-ABC123&source=painmap&focus=knee — the passwordless sign-up.
 * The website, the pain map, the counter QR and referral links all land here.
 * Members who are already signed in go to their wallet. Staff see the page as a
 * preview (the reception QR and the "Try it" button land here), with joining turned
 * off so their staff session on this device is not replaced by a member's.
 */
export default async function JoinPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [params, cookieStore, user, settings] = await Promise.all([searchParams, cookies(), getSessionUser(), getSettings()]);
  const next = safePortalNext(one(params.next));
  if (user && user.role === "PATIENT") redirect(next ?? homeFor(user));
  const staffPreview = user ? { name: user.fullName, home: homeFor(user) } : undefined;

  const candidate = one(params.ref) ?? cookieStore.get(REFERRAL_COOKIE)?.value;
  const ref = candidate && REFERRAL_CODE_PATTERN.test(normalizeReferralCode(candidate)) ? normalizeReferralCode(candidate) : undefined;
  const sourceRaw = one(params.source);
  const source = sourceRaw && (JOIN_SOURCES as readonly string[]).includes(sourceRaw) ? (sourceRaw as JoinSource) : undefined;
  const focusRaw = one(params.focus);
  const focus = focusRaw && (FOCUS_AREAS as readonly string[]).includes(focusRaw) ? (focusRaw as FocusArea) : undefined;
  const branchRaw = one(params.branch);
  const branch = isBranch(branchRaw) ? branchRaw : undefined;
  const arabicFirst = one(params.lang) === "ar";
  // The same address with the other language, keeping every other parameter.
  const other = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const v = one(value);
    if (key !== "lang" && v) other.set(key, v);
  }
  if (!arabicFirst) other.set("lang", "ar");
  const switchHref = `/join${other.size ? `?${other.toString()}` : ""}`;
  const englishTitle = "Join Sportive Hub rewards";
  const arabicTitle = "انضم لمكافآت سبورتيف هب";
  const englishLede = "Your name and mobile number. That's it: your wallet opens right away, with points for every visit, a stamp card and partner perks.";
  const arabicLede = "اسمك ورقم موبايلك بس، ومحفظتك هتفتح على طول: نقاط مع كل زيارة، كارت أختام وخصومات من شركائنا.";

  return (
    <AuthShell
      dir={arabicFirst ? "rtl" : undefined}
      corner={
        <Link href={switchHref} className="rounded-full border border-olive/40 px-3 py-0.5 text-olive hover:bg-pastel/50" lang={arabicFirst ? "en" : "ar"}>
          {arabicFirst ? "English" : "عربي"}
        </Link>
      }
      title={
        arabicFirst ? (
          <>
            <span className="ar block font-semibold">{arabicTitle}</span>
            <span className="mt-1 block text-right text-lg" dir="ltr" lang="en">
              {englishTitle}
            </span>
          </>
        ) : (
          <>
            {englishTitle}
            <span className="ar mt-1 block text-xl font-semibold" lang="ar" dir="rtl">
              {arabicTitle}
            </span>
          </>
        )
      }
      lede={
        arabicFirst ? (
          <>
            <span className="ar block">{arabicLede}</span>
            <span className="mt-1 block text-right" dir="ltr" lang="en">
              {englishLede}
            </span>
          </>
        ) : (
          <>
            {englishLede}
            <span className="ar mt-1 block" lang="ar" dir="rtl">
              {arabicLede}
            </span>
          </>
        )
      }
      footer={
        <>
          Already a member?{" "}
          <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="underline underline-offset-4">
            Sign in
          </Link>{" "}
          or ask the front desk for your wallet link.
          <span className="ar mt-1 block" lang="ar" dir="rtl">
            عضو بالفعل؟ اطلب لينك محفظتك من الاستقبال.
          </span>
        </>
      }
    >
      <JoinForm referralCode={ref} source={source} focusArea={focus} branch={branch} next={next} staffPreview={staffPreview} arabicFirst={arabicFirst} painMapPoints={settings.painMapPoints} welcomePoints={settings.welcomePoints} />
    </AuthShell>
  );
}
