import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Page not found" };

/** Unknown links, old QR codes and typos: the brand, and a way back. */
export default function NotFound() {
  return (
    <AuthShell
      title={
        <>
          This page isn&apos;t here
          <span className="ar mt-1 block text-xl font-semibold" lang="ar" dir="rtl">
            الصفحة دي مش موجودة
          </span>
        </>
      }
      lede={
        <>
          The link may be old or mistyped. Here is where you can go instead.
          <span className="ar mt-1 block" lang="ar" dir="rtl">
            ممكن اللينك قديم أو فيه غلطة. اختار من هنا:
          </span>
        </>
      }
      footer={
        <>
          Need a hand? Ask the front desk.
          <span className="ar mt-1 block" lang="ar" dir="rtl">
            محتاج مساعدة؟ اسأل الاستقبال.
          </span>
        </>
      }
    >
      <div className="grid gap-2">
        <Link href="/join" className={buttonClass("primary", "justify-center")}>
          Join Sportive Hub rewards · انضم
        </Link>
        <Link href="/login" className={buttonClass("secondary", "justify-center")}>
          Sign in · تسجيل الدخول
        </Link>
        <a href="https://sportive-hub.com" className={buttonClass("ghost", "justify-center")}>
          Visit website · الموقع
        </a>
      </div>
    </AuthShell>
  );
}
