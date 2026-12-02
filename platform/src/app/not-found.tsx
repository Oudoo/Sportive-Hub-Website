import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { buttonClass } from "@/components/ui";
import { pageLang } from "@/lib/lang";

export const metadata: Metadata = { title: "Page not found" };

/** Unknown links, old QR codes and typos: the brand, and a way back, in the phone's language. */
export default async function NotFound() {
  const ar = (await pageLang(undefined)) === "ar";
  return (
    <AuthShell
      dir={ar ? "rtl" : undefined}
      title={ar ? <span className="ar font-semibold">الصفحة دي مش موجودة</span> : "This page isn't here"}
      lede={ar ? <span className="ar">ممكن اللينك قديم أو فيه غلطة. اختار من هنا:</span> : "The link may be old or mistyped. Here is where you can go instead."}
      footer={ar ? <span className="ar">محتاج مساعدة؟ اسأل الاستقبال.</span> : "Need a hand? Ask the front desk."}
    >
      <div className={ar ? "ar grid gap-2" : "grid gap-2"}>
        <Link href={ar ? "/join?lang=ar" : "/join"} className={buttonClass("primary", "justify-center")}>
          {ar ? <span className="normal-case tracking-normal">انضم لمكافآت سبورتيف هب</span> : "Join Sportive Hub rewards"}
        </Link>
        <Link href="/login" className={buttonClass("secondary", "justify-center")}>
          {ar ? <span className="normal-case tracking-normal">تسجيل الدخول</span> : "Sign in"}
        </Link>
        <a href="https://sportive-hub.com" className={buttonClass("ghost", "justify-center")}>
          {ar ? <span className="normal-case tracking-normal">زور الموقع</span> : "Visit website"}
        </a>
      </div>
    </AuthShell>
  );
}
