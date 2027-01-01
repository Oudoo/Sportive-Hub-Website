import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CLINIC_WHATSAPP } from "@/lib/format";
import { pageLang, switchLangHref, type Lang } from "@/lib/lang";

export const metadata: Metadata = { title: "Privacy" };

const WHATSAPP_DISPLAY = "+20 103 555 5380";
const UPDATED = "1 January 2027";

/** One section, in the page's language only. */
function Section({ lang, title, ar, children, arBody }: { lang: Lang; title: string; ar: string; children: ReactNode; arBody: ReactNode }) {
  const arabic = lang === "ar";
  return (
    <section className={arabic ? "ar border-t border-charcoal/10 py-6" : "border-t border-charcoal/10 py-6"} lang={lang} dir={arabic ? "rtl" : undefined}>
      <h2 className={arabic ? "text-lg font-semibold" : "text-lg font-medium"}>{arabic ? ar : title}</h2>
      <div className="mt-2 grid max-w-2xl gap-2 text-sm leading-relaxed text-charcoal/90">{arabic ? arBody : children}</div>
    </section>
  );
}

/** The privacy notice for Sportive Hub rewards members, linked from the join and sign-up forms. */
export default async function PrivacyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const lang = await pageLang(params.lang);
  const arabic = lang === "ar";
  const whatsapp = `https://wa.me/${CLINIC_WHATSAPP}`;
  return (
    <div className="theme-ink flex-1">
    <main className="mx-auto w-full max-w-3xl px-4 py-10" lang={lang} dir={arabic ? "rtl" : undefined}>
      <div className="mb-8 flex items-center justify-between gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
        <img src="/brand/logo-milk.png" alt="Sportive Hub, Movement Lab" width={208} height={48} fetchPriority="high" className="h-12 w-auto" />
        <Link href={switchLangHref("/privacy", params, lang)} className="rounded-full border border-olive/40 px-3 py-0.5 text-sm text-olive hover:bg-pastel/50" lang={arabic ? "en" : "ar"}>
          {arabic ? "English" : "عربي"}
        </Link>
      </div>
      {arabic ? (
        <div className="ar">
          <h1 className="text-3xl font-semibold">خصوصيتك</h1>
          <p className="mt-2 text-sm text-olive">إزاي سبورتيف هب بتتعامل مع البيانات اللي بتدّيها لنا لعضويتك. آخر تحديث ١ يناير ٢٠٢٧.</p>
        </div>
      ) : (
        <div>
          <h1 className="text-3xl font-medium tracking-tight">Your privacy</h1>
          <p className="mt-2 text-sm text-olive">How Sportive Hub (Movement Lab) handles the details you give us for your membership. Last updated {UPDATED}.</p>
        </div>
      )}

      <Section
        lang={lang}
        title="What we keep"
        ar="بنحتفظ بإيه"
        arBody={
          <>
            <p>لما تنضم: اسمك ورقم موبايلك، ولو حبيت: إيميلك، والجزء اللي بتشتغل عليه في جسمك، وفرعك، وكود الدعوة.</p>
            <p>وإنت بتستخدم العضوية: زياراتك وجلساتك (التاريخ، النوع، الفرع، المعالج، حالة الدفع، والملاحظات اللي بيكتبها الفريق)، ونقاطك وأختامك وقسائمك وباقاتك، وعروض الشركاء اللي بتاخدها، وتسجيل وصولك (الفرع والغرفة والوقت).</p>
            <p>لو وقّعت موافقة العلاج: الاسم اللي وقّعت بيه، والتاريخ، وأي ملاحظات صحية بتختار تكتبها، ومين في العيادة راجعها. الملاحظات الصحية بيشوفها فريق العيادة بس.</p>
            <p>بيانات تقنية: ملف دخول (كوكي) على موبايلك، وسجل أمان لعمليات الدخول والتعديلات (الوقت وعنوان الـIP ونوع المتصفح). ولو فعّلت الإشعارات أو طلبت كارت Google Wallet: عنوان الإشعارات ورقم الكارت.</p>
          </>
        }
      >
        <p>When you join: your name and mobile number, and if you choose: your email, the body area you are working on, your branch and a referral code.</p>
        <p>As you use your membership: your visits and sessions (date, type, branch, therapist, payment status, and notes the team adds), your points, stamps, vouchers and course packs, partner offers you claim, and your check-ins (branch, room, time).</p>
        <p>If you sign the treatment consent: the name you signed with, the date, any health notes you choose to add, and who at the clinic reviewed it. Only the clinic&rsquo;s team sees your health notes.</p>
        <p>Technical details: a sign-in cookie on your phone, and a security log of sign-ins and changes (time, IP address, browser). If you turn on notifications or request a Google Wallet card: the notification address and the pass id.</p>
      </Section>

      <Section
        lang={lang}
        title="Why"
        ar="ليه"
        arBody={
          <>
            <p>علشان نشغّل عضويتك: النقاط والمكافآت وتسجيل الوصول، وعلشان الاستقبال يعرفك، وعلشان نبعتلك لينك محفظتك ورسايل عن جلساتك ومكافآتك على واتساب، وعلشان نحمي حسابك من أي استخدام غلط.</p>
            <p>مش بنبيع بياناتك ومش بنستخدمها في إعلانات.</p>
          </>
        }
      >
        <p>To run your membership (points, rewards, check-ins), so the front desk recognises you, to send your wallet link and messages about your sessions and rewards on WhatsApp, and to protect your account against misuse.</p>
        <p>We do not sell your data and do not use it for advertising.</p>
      </Section>

      <Section
        lang={lang}
        title="Who can see it"
        ar="مين يقدر يشوفها"
        arBody={
          <p>فريق سبورتيف هب (الاستقبال والمعالجين والإدارة)، كل واحد بحسابه. شركة الاستضافة (Hostinger) بتخزّن البيانات لحسابنا. ولو العيادة ربطت نظام الحجز بتاعها، بيانات العضوية والجلسات بتتنقل له عن طريق وصلة مؤمّنة.</p>
        }
      >
        <p>Sportive Hub&apos;s team (front desk, therapists, management), each with their own account. Our hosting provider (Hostinger) stores the data on our behalf. If the clinic connects its booking system, membership and session details are shared with it over a secured link.</p>
      </Section>

      <Section
        lang={lang}
        title="Optional wallet cards"
        ar="كروت المحفظة الاختيارية"
        arBody={
          <p>كارت Apple Wallet فيه اسمك وكود العضوية ورمز QR. لما تدوس على زر إضافة الكارت لـ Google Wallet، بنبعت لجوجل اسمك وكود العضوية ورمز QR ونقاطك ومستواك وأختامك والمكافأة الجاية وكود الدعوة علشان نجهّز الكارت، حتى لو ما كمّلتش الحفظ. بنحدّث الكارت لما رصيدك يتغيّر. ملاحظات العلاج مش موجودة على أي كارت.</p>
        }
      >
        <p>Your Apple Wallet card contains your name, member code and QR. When you tap Add to Google Wallet, we send Google your name, member code, QR, points, tier, stamps, next reward and referral code to prepare the card, even if you cancel before saving. We update the Google card as your balance changes. Both cards exclude treatment notes.</p>
      </Section>

      <Section
        lang={lang}
        title="How long"
        ar="لحد إمتى"
        arBody={
          <p>طول ما إنت عضو. لو طلبت نمسح بياناتك، خلال ٣٠ يوم بنمسح اسمك ورقمك وإيميلك وملاحظات جلساتك وبيانات جهازك، ونقفل محفظتك، ونبلّغ نظام الحجز المربوط يمسح نسخته. بنفضل محتفظين بأرقام الزيارات والمدفوعات من غير اسم، علشان حسابات العيادة.</p>
        }
      >
        <p>For as long as you are a member. If you ask us to delete your data, within 30 days we erase your name, number, email, session notes and device details, close your wallet, and tell any connected booking system to delete its copy. We keep the visit and payment totals, without your name, for the clinic&apos;s accounts.</p>
      </Section>

      <Section
        lang={lang}
        title="Your choices"
        ar="حقوقك"
        arBody={
          <>
            <p>تقدر تشوف بياناتك في محفظتك، أو تطلب نسخة منها من الاستقبال. تقدر تصحّحها من صفحة حسابك أو من الاستقبال.</p>
            <p>توقّف الرسايل في أي وقت: علّم على &quot;ما تبعتوليش رسايل واتساب أو إعلانات&quot; في صفحة حسابك، أو قول للاستقبال. وتقدر تقفل الإشعارات من إعدادات موبايلك.</p>
            <p>تقدر تطلب مسح بياناتك في أي وقت.</p>
            <p>
              كلّمنا على واتساب{" "}
              <a href={whatsapp} className="underline underline-offset-4">
                <bdi dir="ltr">{WHATSAPP_DISPLAY}</bdi>
              </a>
              ، أو ابعت إيميل على{" "}
              <a href="mailto:info@sportive-hub.com" className="underline underline-offset-4">
                <bdi dir="ltr">info@sportive-hub.com</bdi>
              </a>
              ، أو اسأل الاستقبال.
            </p>
          </>
        }
      >
        <p>See your details in your wallet, or ask the front desk for a copy. Correct them on your account page or at the desk.</p>
        <p>Stop messages at any time: tick &quot;Don&apos;t send me WhatsApp messages or announcements&quot; on your account page, or tell the desk. Turn notifications off in your phone&apos;s settings.</p>
        <p>Ask us to delete your data at any time.</p>
        <p>
          Message us on WhatsApp at{" "}
          <a href={whatsapp} className="underline underline-offset-4">
            {WHATSAPP_DISPLAY}
          </a>
          , email{" "}
          <a href="mailto:info@sportive-hub.com" className="underline underline-offset-4">
            info@sportive-hub.com
          </a>{" "}
          or ask the front desk.
        </p>
      </Section>

      <Section lang={lang} title="The law" ar="القانون" arBody={<p>بنتعامل مع بياناتك وفقاً لقانون حماية البيانات الشخصية المصري رقم ١٥١ لسنة ٢٠٢٠.</p>}>
        <p>We handle your data in line with Egypt&apos;s Personal Data Protection Law (Law No. 151 of 2020).</p>
      </Section>

      <p className={arabic ? "ar mt-6 flex flex-wrap gap-4 border-t border-charcoal/10 pt-6 text-sm" : "mt-6 flex flex-wrap gap-4 border-t border-charcoal/10 pt-6 text-sm"}>
        <Link href={`/join?lang=${lang}`} className="underline underline-offset-4">
          {arabic ? "انضم" : "Join"}
        </Link>
        <Link href="/login" className="underline underline-offset-4">
          {arabic ? "تسجيل الدخول" : "Sign in"}
        </Link>
        <a href="https://sportive-hub.com" className="underline underline-offset-4">
          {arabic ? "زور الموقع" : "Visit website"}
        </a>
      </p>
    </main>
    </div>
  );
}
