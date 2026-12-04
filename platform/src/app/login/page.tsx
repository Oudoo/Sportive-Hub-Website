import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { Alert } from "@/components/ui";
import { clinicWhatsappLink } from "@/lib/format";
import { pageLang, switchLangHref } from "@/lib/lang";
import { isBranch } from "@/lib/qr";

export const metadata: Metadata = { title: "Sign in" };

/** Only allow same-site paths as a post-login destination, so `?next=` cannot send people elsewhere. */
function safeNext(value: string | string[] | undefined): string | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate && candidate.startsWith("/") && !candidate.startsWith("//") ? candidate : undefined;
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const linkExpired = params.link === "expired";
  const next = safeNext(params.next);
  // A room QR or NFC tag scanned on a phone that is not signed in: most members have no
  // password, so point them at their wallet link or the desk, and let new clients join
  // and land straight on the check-in.
  const checkIn = next?.startsWith("/portal/wallet") ? new URLSearchParams(next.split("?")[1] ?? "").get("checkin") : null;
  const checkInBranch = isBranch(checkIn) ? checkIn : null;
  const memberPortal = !!next?.startsWith("/portal");
  const joinHref = checkInBranch
    ? `/join?source=qr&branch=${checkInBranch}&next=${encodeURIComponent(next ?? "")}`
    : memberPortal
      ? `/join?next=${encodeURIComponent(next ?? "")}`
      : "/join";
  // One language at a time: the switch link, else the phone's language. Members get their
  // own words first (most have no password); the email form is for staff and members who added one.
  const lang = await pageLang(params.lang);
  const ar = lang === "ar";
  const joinLink = `${joinHref}${joinHref.includes("?") ? "&" : "?"}lang=${lang}`;
  const askForLink = clinicWhatsappLink(ar ? "أهلاً سبورتيف هب، ممكن تبعتولي لينك محفظة المكافآت بتاعتي؟" : "Hi Sportive Hub, please send me my rewards wallet link.");
  return (
    <AuthShell
      dir={ar ? "rtl" : undefined}
      title={ar ? <span className="ar font-semibold">تسجيل الدخول</span> : "Sign in"}
      lede={ar ? <span className="ar">الأعضاء مش محتاجين باسورد.</span> : "Members don't need a password."}
      corner={
        <Link href={switchLangHref("/login", params, lang)} className="rounded-full border border-olive/40 px-3 py-0.5 text-olive hover:bg-pastel/50" lang={ar ? "en" : "ar"}>
          {ar ? "English" : "عربي"}
        </Link>
      }
      footer={
        ar ? (
          <span className="ar" dir="rtl">
            جديد؟{" "}
            <Link href={joinLink} className="underline underline-offset-4">
              انضم برقم موبايلك
            </Link>
            .
          </span>
        ) : (
          <>
            New here?{" "}
            <Link href={joinLink} className="underline underline-offset-4">
              Join with your mobile number
            </Link>
            .
          </>
        )
      }
    >
      <div className={ar ? "ar grid gap-3" : "grid gap-3"} lang={lang} dir={ar ? "rtl" : undefined}>
        {linkExpired && (
          <Alert tone="warn">
            {ar
              ? "لينك المحفظة ده مبقاش شغال (انتهى، أو اتبعت لينك أحدث). اطلب لينك جديد من الاستقبال أو على واتساب."
              : "That wallet link no longer works (it expired, or a newer one was sent). Ask for a fresh one at the front desk or on WhatsApp."}
          </Alert>
        )}
        {checkInBranch ? (
          <>
            <Alert tone="info">
              {ar ? (
                <>
                  <strong className="font-semibold">جاي لجلستك؟</strong> الموبايل ده مش مسجل دخول لعضويتك. افتح لينك المحفظة اللي وصلك على واتساب وامسح الكود تاني، أو قول للاستقبال إنك وصلت.
                </>
              ) : (
                <>
                  <strong className="font-medium">Checking in for your session?</strong> This phone is not signed in to your membership yet. Open the wallet link the front desk sent you on WhatsApp and scan again, or just tell the front desk you have arrived.
                </>
              )}
            </Alert>
            <Link href={joinLink} className="rounded-sm border border-olive/40 bg-pastel/40 px-3 py-2 text-sm text-charcoal hover:bg-pastel/70">
              {ar ? (
                <>
                  <strong className="font-semibold">لسه مش عضو؟</strong> انضم في ٢٠ ثانية وسجل وصولك على طول.
                </>
              ) : (
                <>
                  <strong className="font-medium">Not a member yet?</strong> Join in 20 seconds and check in right after.
                </>
              )}
            </Link>
          </>
        ) : (
          <div className="rounded-sm border border-olive/40 bg-pastel/40 p-4 text-sm text-charcoal">
            <p>
              {ar ? (
                <>
                  <strong className="font-semibold">أعضاء المكافآت:</strong> مفيش باسورد. محفظتك بتفتح لوحدها على الموبايل اللي انضميت منه. على موبايل جديد أو كمبيوتر، افتح لينك المحفظة اللي وصلك على واتساب.
                </>
              ) : (
                <>
                  <strong className="font-medium">Rewards members:</strong> there is no password. Your wallet opens by itself on the phone you joined with. On a new phone or a computer, open the wallet link we sent you on WhatsApp.
                </>
              )}
            </p>
            <a href={askForLink} target="_blank" rel="noopener" className="mt-3 inline-flex min-h-10 items-center rounded-sm border border-charcoal/40 px-4 text-xs font-medium uppercase tracking-[0.12em] text-charcoal hover:border-charcoal">
              {ar ? <span className="normal-case tracking-normal">ابعتولي لينك محفظتي على واتساب</span> : "Send me my wallet link on WhatsApp"}
            </a>
          </div>
        )}
        <p className={ar ? "ar mt-2 text-sm text-olive" : "mt-2 text-xs uppercase tracking-[0.12em] text-olive"}>{ar ? "الفريق، أو عضو عامل باسورد:" : "Staff, or members who added a password"}</p>
      </div>
      <div className="mt-3">
        <LoginForm next={next} lang={lang} />
      </div>
    </AuthShell>
  );
}
