import type { Metadata } from "next";
import Link from "next/link";
import { HOUSE_RULES, POLICY_UPDATED } from "@/lib/consent";
import { pageLang, switchLangHref } from "@/lib/lang";

export const metadata: Metadata = { title: "House rules", description: "Sportive Hub's clinic policy: appointments, cancellations, payments, your health and safety, and rewards." };

/** The clinic policy every member agrees to when they join ("By proceeding, you agree to Sportive Hub's house rules"). */
export default async function HouseRulesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const lang = await pageLang(params.lang);
  const arabic = lang === "ar";
  return (
    <div className="theme-ink flex-1">
      <main className="mx-auto w-full max-w-3xl px-4 py-10" lang={lang} dir={arabic ? "rtl" : undefined}>
        <div className="mb-8 flex items-center justify-between gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
          <img src="/brand/logo-milk.png" alt="Sportive Hub, Movement Lab" width={208} height={48} fetchPriority="high" className="h-12 w-auto" />
          <Link href={switchLangHref("/house-rules", params, lang)} className="rounded-full border border-olive/40 px-3 py-0.5 text-sm text-olive hover:bg-pastel/50" lang={arabic ? "en" : "ar"}>
            {arabic ? "English" : "عربي"}
          </Link>
        </div>
        <div className={arabic ? "ar" : undefined}>
          <h1 className={arabic ? "text-3xl font-semibold" : "text-3xl font-medium tracking-tight"}>{arabic ? "قواعد سبورتيف هب" : "House rules"}</h1>
          <p className="mt-2 text-sm text-olive">
            {arabic
              ? `سياسة العيادة اللي بتوافق عليها لما تنضم أو تحجز. آخر تحديث ${POLICY_UPDATED.ar}.`
              : `The clinic policy you agree to when you join or book with us. Last updated ${POLICY_UPDATED.en}.`}
          </p>
        </div>

        {HOUSE_RULES.map((section) => (
          <section key={section.id} id={section.id} className={arabic ? "ar border-t border-charcoal/10 py-6" : "border-t border-charcoal/10 py-6"}>
            <h2 className={arabic ? "text-lg font-semibold" : "text-lg font-medium"}>{arabic ? section.ar : section.title}</h2>
            <div className="mt-2 grid max-w-2xl gap-2 text-sm leading-relaxed text-charcoal/90">
              {(arabic ? section.arBody : section.body).map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </section>
        ))}

        <section className={arabic ? "ar border-t border-charcoal/10 py-6" : "border-t border-charcoal/10 py-6"}>
          <h2 className={arabic ? "text-lg font-semibold" : "text-lg font-medium"}>{arabic ? "الموافقة على العلاج وبياناتك" : "Treatment consent and your data"}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-charcoal/90">
            {arabic ? (
              <>
                قبل أول جلسة بتوقّع موافقة العلاج في محفظتك (أو على ورق في العيادة)، والعيادة بتراجعها وبتبلّغك. إزاي بنتعامل مع بياناتك موجود في{" "}
                <Link href={`/privacy?lang=ar`} className="underline underline-offset-4">
                  سياسة الخصوصية
                </Link>
                .
              </>
            ) : (
              <>
                Before your first session you sign the treatment consent in your wallet (or on paper at the clinic); the clinic reviews it and lets you know. How we look after your details is in our{" "}
                <Link href="/privacy?lang=en" className="underline underline-offset-4">
                  privacy notice
                </Link>
                .
              </>
            )}
          </p>
        </section>

        <p className={arabic ? "ar mt-6 flex flex-wrap gap-4 border-t border-charcoal/10 pt-6 text-sm" : "mt-6 flex flex-wrap gap-4 border-t border-charcoal/10 pt-6 text-sm"}>
          <Link href={`/join?lang=${lang}`} className="underline underline-offset-4">
            {arabic ? "انضم" : "Join"}
          </Link>
          <Link href="/portal/consent" className="underline underline-offset-4">
            {arabic ? "موافقة العلاج" : "Treatment consent"}
          </Link>
          <a href="https://sportive-hub.com" className="underline underline-offset-4">
            {arabic ? "زور الموقع" : "Visit website"}
          </a>
        </p>
      </main>
    </div>
  );
}
