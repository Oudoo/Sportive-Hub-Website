import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CLINIC_WHATSAPP } from "@/lib/format";

export const metadata: Metadata = { title: "Privacy" };

const WHATSAPP_DISPLAY = "+20 103 555 5380";
const UPDATED = "29 November 2026";

/** One section in both languages: English on the left (or top), Arabic right to left beside it. */
function Section({ title, ar, children, arBody }: { title: string; ar: string; children: ReactNode; arBody: ReactNode }) {
  return (
    <section className="grid gap-4 border-t border-charcoal/10 py-6 md:grid-cols-2 md:gap-8">
      <div>
        <h2 className="text-lg font-medium">{title}</h2>
        <div className="mt-2 grid gap-2 text-sm leading-relaxed text-charcoal/90">{children}</div>
      </div>
      <div className="ar" lang="ar" dir="rtl">
        <h2 className="text-lg font-semibold">{ar}</h2>
        <div className="mt-2 grid gap-2 text-sm leading-relaxed text-charcoal/90">{arBody}</div>
      </div>
    </section>
  );
}

/** The privacy notice for Sportive Hub rewards members, linked from the join and sign-up forms. */
export default function PrivacyPage() {
  const whatsapp = `https://wa.me/${CLINIC_WHATSAPP}`;
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
      {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
      <img src="/logo.png" alt="Sportive Hub, Movement Lab" className="mb-8 h-12 w-auto" />
      <div className="grid gap-2 md:grid-cols-2 md:gap-8">
        <div>
          <h1 className="text-3xl font-medium tracking-tight">Your privacy</h1>
          <p className="mt-2 text-sm text-olive">How Sportive Hub (Movement Lab) handles the details you give us for your membership. Last updated {UPDATED}.</p>
        </div>
        <div className="ar" lang="ar" dir="rtl">
          <h1 className="text-3xl font-semibold">خصوصيتك</h1>
          <p className="mt-2 text-sm text-olive">إزاي سبورتيف هب بتتعامل مع البيانات اللي بتدّيها لنا لعضويتك. آخر تحديث ٢٩ نوفمبر ٢٠٢٦.</p>
        </div>
      </div>

      <Section
        title="What we keep"
        ar="بنحتفظ بإيه"
        arBody={
          <>
            <p>لما تنضم: اسمك ورقم موبايلك، ولو حبيت: إيميلك، والجزء اللي بتشتغل عليه في جسمك، وفرعك، وكود الدعوة.</p>
            <p>وإنت بتستخدم العضوية: زياراتك وجلساتك (التاريخ، النوع، الفرع، المعالج، حالة الدفع، والملاحظات اللي بيكتبها الفريق)، ونقاطك وأختامك وقسائمك وباقاتك، وعروض الشركاء اللي بتاخدها، وتسجيل وصولك (الفرع والغرفة والوقت).</p>
            <p>بيانات تقنية: ملف دخول (كوكي) على موبايلك، وسجل أمان لعمليات الدخول والتعديلات (الوقت وعنوان الـIP ونوع المتصفح). ولو فعّلت الإشعارات أو حفظت الكارت في Google Wallet: عنوان الإشعارات ورقم الكارت.</p>
          </>
        }
      >
        <p>When you join: your name and mobile number, and if you choose: your email, the body area you are working on, your branch and a referral code.</p>
        <p>As you use your membership: your visits and sessions (date, type, branch, therapist, payment status, and notes the team adds), your points, stamps, vouchers and course packs, partner offers you claim, and your check-ins (branch, room, time).</p>
        <p>Technical details: a sign-in cookie on your phone, and a security log of sign-ins and changes (time, IP address, browser). If you turn on notifications or save your card to Google Wallet: the notification address and the pass id.</p>
      </Section>

      <Section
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
        title="Who can see it"
        ar="مين يقدر يشوفها"
        arBody={
          <p>فريق سبورتيف هب (الاستقبال والمعالجين والإدارة)، كل واحد بحسابه. شركة الاستضافة (Hostinger) بتخزّن البيانات لحسابنا. ولو العيادة ربطت نظام الحجز بتاعها، بيانات العضوية والجلسات بتتنقل له عن طريق وصلة مؤمّنة.</p>
        }
      >
        <p>Sportive Hub&apos;s team (front desk, therapists, management), each with their own account. Our hosting provider (Hostinger) stores the data on our behalf. If the clinic connects its booking system, membership and session details are shared with it over a secured link.</p>
      </Section>

      <Section
        title="How long"
        ar="لحد إمتى"
        arBody={
          <p>طول ما إنت عضو. لو طلبت نمسح بياناتك، خلال ٣٠ يوم بنمسح اسمك ورقمك وإيميلك وملاحظات جلساتك وبيانات جهازك، ونقفل محفظتك، ونبلّغ نظام الحجز المربوط يمسح نسخته. بنفضل محتفظين بأرقام الزيارات والمدفوعات من غير اسم، علشان حسابات العيادة.</p>
        }
      >
        <p>For as long as you are a member. If you ask us to delete your data, within 30 days we erase your name, number, email, session notes and device details, close your wallet, and tell any connected booking system to delete its copy. We keep the visit and payment totals, without your name, for the clinic&apos;s accounts.</p>
      </Section>

      <Section
        title="Your choices"
        ar="حقوقك"
        arBody={
          <>
            <p>تقدر تشوف بياناتك في محفظتك، أو تطلب نسخة منها من الاستقبال. تقدر تصحّحها من صفحة حسابك أو من الاستقبال.</p>
            <p>توقّف الرسايل في أي وقت: علّم على &quot;ما تبعتوليش رسايل واتساب أو إعلانات&quot; في صفحة حسابك، أو قول للاستقبال. وتقدر تقفل الإشعارات من محفظتك.</p>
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
        <p>Stop messages at any time: tick &quot;Don&apos;t send me WhatsApp messages or announcements&quot; on your account page, or tell the desk. Turn notifications off in your wallet.</p>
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

      <Section title="The law" ar="القانون" arBody={<p>بنتعامل مع بياناتك وفقاً لقانون حماية البيانات الشخصية المصري رقم ١٥١ لسنة ٢٠٢٠.</p>}>
        <p>We handle your data in line with Egypt&apos;s Personal Data Protection Law (Law No. 151 of 2020).</p>
      </Section>

      <p className="mt-6 flex flex-wrap gap-4 border-t border-charcoal/10 pt-6 text-sm">
        <Link href="/join" className="underline underline-offset-4">
          Join · انضم
        </Link>
        <Link href="/login" className="underline underline-offset-4">
          Sign in · تسجيل الدخول
        </Link>
        <a href="https://sportive-hub.com" className="underline underline-offset-4">
          Visit website · الموقع
        </a>
      </p>
    </main>
  );
}
