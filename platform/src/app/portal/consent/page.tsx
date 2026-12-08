import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ConsentForm } from "@/components/portal/ConsentForm";
import { getSessionUser } from "@/lib/auth/session";
import { CONSENT_SECTIONS, CONSENT_STATUS_TEXT, CONSENT_VERSION } from "@/lib/consent";
import { pageLang, switchLangHref } from "@/lib/lang";
import { latestConsent } from "@/lib/services/consents";

export const metadata: Metadata = { title: "Treatment consent" };

const date = (value: Date, lang: "en" | "ar") => new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Cairo" }).format(value);

/**
 * The treatment consent: the member reads it, signs with their typed name, and sees the clinic's
 * decision here and in the wallet (with a phone notification when they allowed them).
 */
export default async function ConsentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/portal/consent");
  const params = await searchParams;
  const lang = await pageLang(params.lang);
  const arabic = lang === "ar";
  const consent = await latestConsent(user.id);
  const current = consent && consent.version === CONSENT_VERSION && consent.status !== "DECLINED" ? consent : null;
  const canSign = user.role === "PATIENT" && !current;
  const status = consent ? CONSENT_STATUS_TEXT[consent.status] : CONSENT_STATUS_TEXT.NONE;

  return (
    <div lang={lang} dir={arabic ? "rtl" : undefined} className={arabic ? "ar" : undefined}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className={arabic ? "text-3xl font-semibold" : "text-3xl font-medium tracking-tight md:text-4xl"}>{arabic ? "موافقة العلاج" : "Treatment consent"}</h1>
          <p className="mt-2 max-w-2xl text-olive">
            {arabic ? "بتوقّعها مرة واحدة قبل أول جلسة، والعيادة بتراجعها وبتبلّغك هنا وفي محفظتك." : "You sign it once before your first session. The clinic reviews it and you'll see the decision here and in your wallet."}
          </p>
        </div>
        <Link href={switchLangHref("/portal/consent", params, lang)} className="shrink-0 rounded-full border border-olive/40 px-3 py-0.5 text-sm text-olive" lang={arabic ? "en" : "ar"}>
          {arabic ? "English" : "عربي"}
        </Link>
      </div>

      <section className="mt-6 rounded-2xl border border-mist/15 bg-mist/[0.05] p-5" data-testid="consent-page-status">
        <div className="text-xs uppercase tracking-[0.14em] text-olive">{arabic ? "الحالة" : "Status"}</div>
        <div className="mt-1 text-lg font-medium">
          {consent?.status === "APPROVED" ? "✓ " : ""}
          {arabic ? status.ar : status.en}
        </div>
        {consent && (
          <p className="mt-1 text-sm text-olive">
            {arabic ? `اتوقعت باسم ${consent.signedName} يوم ${date(consent.signedAt, "ar")}` : `Signed as ${consent.signedName} on ${date(consent.signedAt, "en")}`}
            {consent.reviewedAt ? (arabic ? ` · اتراجعت يوم ${date(consent.reviewedAt, "ar")}` : ` · reviewed on ${date(consent.reviewedAt, "en")}`) : ""}
          </p>
        )}
        {consent?.reviewNote && <p className="mt-2 text-sm">{arabic ? `ملاحظة العيادة: ${consent.reviewNote}` : `The clinic's note: ${consent.reviewNote}`}</p>}
      </section>

      <div className="mt-6 grid gap-1">
        {CONSENT_SECTIONS.map((section) => (
          <section key={section.id} className="border-t border-mist/10 py-4">
            <h2 className={arabic ? "text-base font-semibold" : "text-base font-medium"}>{arabic ? section.ar : section.title}</h2>
            <div className="mt-1 grid max-w-2xl gap-2 text-sm leading-relaxed text-mist/85">
              {(arabic ? section.arBody : section.body).map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </section>
        ))}
        <p className="border-t border-mist/10 pt-4 text-sm">
          <Link href={`/house-rules?lang=${lang}`} className="underline underline-offset-4">
            {arabic ? "اقرا قواعد سبورتيف هب" : "Read Sportive Hub's house rules"}
          </Link>
          {" · "}
          <Link href={`/privacy?lang=${lang}`} className="underline underline-offset-4">
            {arabic ? "سياسة الخصوصية" : "Privacy notice"}
          </Link>
        </p>
      </div>

      {canSign && (
        <div className="mt-6 rounded-2xl border border-mist/15 bg-mist/[0.05] p-5">
          <ConsentForm lang={lang} defaultName={user.fullName} />
        </div>
      )}
    </div>
  );
}
