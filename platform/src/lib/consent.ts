/**
 * The clinic's house rules and the treatment consent members sign, in English and Arabic.
 * One place to edit the wording: /house-rules, the consent form in the wallet and the admin
 * consent card all read from here. Changing the consent's meaning? Bump CONSENT_VERSION, so
 * every signature records which wording was signed.
 */

export const CONSENT_VERSION = "2026-12";
export const POLICY_UPDATED = { en: "8 December 2026", ar: "٨ ديسمبر ٢٠٢٦" };

export type PolicySection = { id: string; title: string; ar: string; body: string[]; arBody: string[] };

export const HOUSE_RULES: PolicySection[] = [
  {
    id: "appointments",
    title: "Appointments",
    ar: "المواعيد",
    body: [
      "Please arrive 10 minutes before your session. If you are more than 15 minutes late, we may need to shorten or move your session so the next client isn't kept waiting.",
      "Book, move or cancel on WhatsApp or at the front desk.",
    ],
    arBody: [
      "من فضلك تعال قبل ميعاد جلستك بـ١٠ دقايق. لو اتأخرت أكتر من ١٥ دقيقة، ممكن نضطر نقصّر الجلسة أو نغيّر ميعادها عشان العميل اللي بعدك ميستناش.",
      "الحجز أو التغيير أو الإلغاء على واتساب أو من الاستقبال.",
    ],
  },
  {
    id: "cancelling",
    title: "Cancelling or moving a session",
    ar: "إلغاء أو تغيير ميعاد الجلسة",
    body: [
      "Let us know at least 24 hours ahead. A late cancellation or a missed session may be charged, or counted as a used session from your course pack.",
    ],
    arBody: ["بلّغنا قبلها بـ٢٤ ساعة على الأقل. الإلغاء المتأخر أو الغياب عن الجلسة ممكن يتحاسب، أو يتحسب جلسة من باقتك."],
  },
  {
    id: "payments",
    title: "Payments and course packs",
    ar: "الدفع والباقات",
    body: [
      "Sessions are paid on the day, by cash, card or InstaPay. Course packs are paid in advance, are personal to you, and are valid for the period shown when you buy them.",
    ],
    arBody: ["الجلسات بتتدفع في نفس اليوم كاش أو كارت أو إنستاباي. الباقات بتتدفع مقدماً، وهي باسمك إنت بس، وصالحة للمدة اللي بتتقال لك وقت الشراء."],
  },
  {
    id: "health",
    title: "Your health and safety",
    ar: "صحتك وسلامتك",
    body: [
      "Before treatment, tell your practitioner about any medical condition, medication, pregnancy, recent surgery or injury, and tell us whenever something changes.",
      "If anything hurts or feels wrong during a session, say so straight away: we stop or adjust.",
    ],
    arBody: [
      "قبل العلاج، قول للمعالج عن أي حالة صحية أو أدوية أو حمل أو عملية أو إصابة حديثة، وبلّغنا لو أي حاجة اتغيرت.",
      "لو حسيت بألم أو بحاجة مش طبيعية أثناء الجلسة، قول فوراً: هنوقف أو نعدّل.",
    ],
  },
  {
    id: "clinic",
    title: "In the clinic",
    ar: "جوه العيادة",
    body: [
      "Wear comfortable clothes; we'll tell you if you need anything specific. Keep your phone on silent in treatment rooms.",
      "Respect other clients' privacy: no photos or videos in treatment areas. Please treat the team and other clients with respect; we may end a session if this isn't the case.",
      "Please don't leave valuables unattended. The clinic can't be responsible for lost items.",
    ],
    arBody: [
      "البس هدوم مريحة، وهنقولك لو محتاج حاجة معينة. خلي موبايلك صامت في غرف العلاج.",
      "احترم خصوصية العملاء التانيين: ممنوع التصوير في أماكن العلاج. من فضلك عامل الفريق والعملاء باحترام، وممكن ننهي الجلسة لو ده محصلش.",
      "متسيبش حاجاتك الثمينة من غير ما تاخد بالك منها، العيادة مش مسؤولة عن أي حاجة تضيع.",
    ],
  },
  {
    id: "under-18",
    title: "Clients under 18",
    ar: "العملاء أقل من ١٨ سنة",
    body: ["A parent or guardian comes to the first visit and signs the treatment consent on their behalf."],
    arBody: ["ولي الأمر بيحضر أول زيارة ويوقّع موافقة العلاج بالنيابة عنهم."],
  },
  {
    id: "rewards",
    title: "Rewards",
    ar: "المكافآت",
    body: [
      "Points, stamps and vouchers are personal, have no cash value and can't be exchanged for money. The clinic may update rewards and point values; your wallet always shows the current ones.",
    ],
    arBody: ["النقاط والأختام والقسائم شخصية، وملهاش قيمة نقدية ومتتبدلش بفلوس. العيادة ممكن تحدّث المكافآت وقيم النقاط، ومحفظتك دايماً بتوريك الحالي."],
  },
];

export const CONSENT_SECTIONS: PolicySection[] = [
  {
    id: "treatment",
    title: "Treatment",
    ar: "العلاج",
    body: [
      "I agree to be assessed and treated by Sportive Hub's practitioners (physiotherapy, EMS, IV therapy, cupping, lymphatic drainage, women's health and the clinic's other services), as explained to me.",
      "Some treatments, such as IV therapy, may need a doctor's assessment or a separate consent before they start.",
    ],
    arBody: [
      "أوافق على التقييم والعلاج على إيد أخصائيين سبورتيف هب (العلاج الطبيعي، الـEMS، المحاليل الوريدية، الحجامة، التصريف اللمفاوي، صحة المرأة، وباقي خدمات العيادة) زي ما اتشرح لي.",
      "بعض العلاجات زي المحاليل الوريدية ممكن تحتاج تقييم من دكتور أو موافقة منفصلة قبل ما تبدأ.",
    ],
  },
  {
    id: "informed",
    title: "Being informed",
    ar: "المعرفة بالعلاج",
    body: [
      "My practitioner explains each treatment, what it should help with, possible side effects (for example soreness, bruising after cupping, or tiredness) and the alternatives, and I can ask questions at any time.",
      "Results differ from person to person; no specific outcome is guaranteed.",
    ],
    arBody: [
      "المعالج بيشرح لي كل علاج، وفايدته، والآثار الجانبية المحتملة (زي الألم الخفيف أو الكدمات بعد الحجامة أو الإرهاق)، والبدائل، وأقدر أسأل في أي وقت.",
      "النتايج بتختلف من شخص للتاني، ومفيش نتيجة معينة مضمونة.",
    ],
  },
  {
    id: "honesty",
    title: "My health information",
    ar: "معلوماتي الصحية",
    body: ["I give accurate information about my health, medication, pregnancy, surgery and injuries, and tell the team whenever anything changes."],
    arBody: ["هدّي معلومات صحيحة عن صحتي وأدويتي والحمل والعمليات والإصابات، وهبلّغ الفريق بأي تغيير."],
  },
  {
    id: "withdraw",
    title: "Stopping",
    ar: "التوقف",
    body: ["I can stop a session, or withdraw this consent, at any time."],
    arBody: ["أقدر أوقف أي جلسة، أو أسحب الموافقة دي، في أي وقت."],
  },
  {
    id: "rules",
    title: "House rules and privacy",
    ar: "قواعد العيادة والخصوصية",
    body: ["I have read and agree to Sportive Hub's house rules and privacy notice."],
    arBody: ["قريت ووافقت على قواعد سبورتيف هب وسياسة الخصوصية."],
  },
];

/** What the member sees about their consent, in the wallet and on the consent page. */
export const CONSENT_STATUS_TEXT = {
  NONE: { en: "Not signed yet", ar: "لسه متوقعتش" },
  PENDING: { en: "Signed · waiting for the clinic's review", ar: "اتوقعت · مستنية مراجعة العيادة" },
  APPROVED: { en: "Approved by the clinic", ar: "العيادة وافقت" },
  DECLINED: { en: "The clinic asked for a change", ar: "العيادة طلبت تعديل" },
} as const;
