import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { JoinForm } from "@/components/auth/JoinForm";
import { getSessionUser, homeFor } from "@/lib/auth/session";
import { FOCUS_AREAS, JOIN_SOURCES, type FocusArea, type JoinSource } from "@/lib/format";
import { getSettings } from "@/lib/loyalty";
import { pageLang, switchLangHref } from "@/lib/lang";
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
  const lang = await pageLang(params.lang);
  const ar = lang === "ar";
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";

  return (
    <AuthShell
      dir={ar ? "rtl" : undefined}
      corner={
        <Link href={switchLangHref("/join", params, lang)} className="rounded-full border border-olive/40 px-3 py-0.5 text-olive hover:bg-pastel/50" lang={ar ? "en" : "ar"}>
          {ar ? "English" : "عربي"}
        </Link>
      }
      title={ar ? <span className="ar font-semibold">انضم لمكافآت سبورتيف هب</span> : "Join Sportive Hub rewards"}
      lede={
        ar ? (
          <span className="ar">اسمك ورقم موبايلك بس، ومحفظتك هتفتح على طول: نقاط مع كل زيارة، كارت أختام وخصومات من شركائنا.</span>
        ) : (
          "Your name and mobile number. That's it: your wallet opens right away, with points for every visit, a stamp card and partner perks."
        )
      }
      footer={
        ar ? (
          <span className="ar" dir="rtl">
            عضو بالفعل؟{" "}
            <Link href={loginHref} className="underline underline-offset-4">
              سجل دخول
            </Link>{" "}
            أو اطلب لينك محفظتك من الاستقبال.
          </span>
        ) : (
          <>
            Already a member?{" "}
            <Link href={loginHref} className="underline underline-offset-4">
              Sign in
            </Link>{" "}
            or ask the front desk for your wallet link.
          </>
        )
      }
    >
      <JoinForm referralCode={ref} source={source} focusArea={focus} branch={branch} next={next} staffPreview={staffPreview} lang={lang} painMapPoints={settings.painMapPoints} welcomePoints={settings.welcomePoints} />
    </AuthShell>
  );
}
