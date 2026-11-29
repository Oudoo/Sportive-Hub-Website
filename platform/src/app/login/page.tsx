import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { Alert } from "@/components/ui";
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
  return (
    <AuthShell
      title="Sign in"
      lede="Staff and members use the same door."
      footer={
        <>
          New here?{" "}
          <Link href={joinHref} className="underline underline-offset-4">
            Join with your mobile number
          </Link>{" "}
          or{" "}
          <Link href="/register" className="underline underline-offset-4">
            create an account with email
          </Link>
          .
        </>
      }
    >
      {linkExpired && <Alert tone="warn">That wallet link no longer works (it expired, or a newer one was sent). Ask the front desk for a fresh link on WhatsApp, or sign in below if you set a password.</Alert>}
      {!linkExpired && checkInBranch && (
        <div className="grid gap-3">
          <Alert tone="info">
            <strong className="font-medium">Checking in for your session?</strong> This phone is not signed in to your membership yet. Open the wallet link the front desk sent you on WhatsApp and scan again, or just tell the front desk you have arrived.
            <span className="ar mt-1 block" lang="ar" dir="rtl">
              جاي لجلستك؟ الموبايل ده مش مسجل دخول لعضويتك. افتح لينك المحفظة اللي وصلك على واتساب وامسح الكود تاني، أو قول للاستقبال إنك وصلت.
            </span>
          </Alert>
          <Link href={joinHref} className="rounded-sm border border-olive/40 bg-pastel/40 px-3 py-2 text-sm text-charcoal hover:bg-pastel/70">
            <strong className="font-medium">Not a member yet?</strong> Join in 20 seconds and check in right after.
            <span className="ar mt-0.5 block" lang="ar" dir="rtl">
              لسه مش عضو؟ انضم في ٢٠ ثانية وسجل وصولك على طول.
            </span>
          </Link>
          <p className="text-xs uppercase tracking-[0.12em] text-olive">Have a password? Sign in</p>
        </div>
      )}
      {!linkExpired && !checkInBranch && memberPortal && (
        <Alert tone="info">
          Members without a password: open the wallet link the front desk sent you on WhatsApp, or ask them for a fresh one.
          <span className="ar mt-1 block" lang="ar" dir="rtl">
            لو مش عامل باسورد: افتح لينك المحفظة اللي وصلك على واتساب، أو اطلب لينك جديد من الاستقبال.
          </span>
        </Alert>
      )}
      <div className={linkExpired || checkInBranch || memberPortal ? "mt-4" : undefined}>
        <LoginForm next={next} />
      </div>
    </AuthShell>
  );
}
