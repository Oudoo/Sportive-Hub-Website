"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, type FormEvent } from "react";
import { api, ApiError } from "@/components/api";
import { Alert, BiText, Button, Field, Input, Select, cx } from "@/components/ui";
import { BRANCH_LABELS, FOCUS_AREAS, FOCUS_AREA_LABELS, type FocusArea, type JoinSource } from "@/lib/format";

/** The body areas in Arabic, for the Arabic-first page. */
const FOCUS_AREA_AR: Record<FocusArea, string> = {
  neck: "الرقبة",
  shoulder: "الكتف",
  "upper-back": "أعلى الظهر",
  "lower-back": "أسفل الظهر",
  core: "البطن والحوض",
  elbow: "الكوع",
  wrist: "الرسغ واليد",
  hip: "الورك",
  knee: "الركبة",
  ankle: "الكاحل والقدم",
};

/** True on /join?lang=ar: Arabic leads, the page reads right to left. */
const ArabicFirst = createContext(false);

/**
 * English with its Arabic, as on the reception poster. "row": a short label, the two side by
 * side. "stack": longer text, one language per line. The Arabic-first page puts Arabic first.
 */
function Bi({ en, ar, layout = "row" }: { en: string; ar: string; layout?: "row" | "stack" }) {
  const arabicFirst = useContext(ArabicFirst);
  const arabic = (extra: string) => (
    <span className={cx("ar normal-case tracking-normal", extra)} lang="ar" dir="rtl">
      {ar}
    </span>
  );
  const english = (extra: string) => (
    <span className={extra} lang="en" dir="ltr">
      {en}
    </span>
  );
  if (layout === "stack") {
    return arabicFirst ? (
      <>
        {arabic("block")}
        {english("mt-0.5 block text-right text-[0.92em]")}
      </>
    ) : (
      <>
        {english("block")}
        {arabic("mt-0.5 block")}
      </>
    );
  }
  return (
    <span className="flex items-baseline justify-between gap-3">
      {arabicFirst ? (
        <>
          {arabic("shrink-0 text-sm font-medium")}
          {english("min-w-0 text-left text-[11px]")}
        </>
      ) : (
        <>
          {english("")}
          {arabic("shrink-0 text-[13px]")}
        </>
      )}
    </span>
  );
}

/**
 * Name + mobile number. The member is signed in straight away and lands on their wallet,
 * or on `next` (a room check-in they scanned before joining).
 * `staffPreview`: a staff member is signed in on this device, so joining is turned off.
 * `arabicFirst`: /join?lang=ar, the same form with Arabic leading and right-to-left layout.
 */
export function JoinForm({
  referralCode,
  source,
  focusArea: initialFocus,
  branch,
  next,
  staffPreview,
  arabicFirst = false,
  painMapPoints,
  welcomePoints,
}: {
  referralCode?: string;
  source?: JoinSource;
  focusArea?: FocusArea;
  branch?: keyof typeof BRANCH_LABELS;
  next?: string;
  staffPreview?: { name: string; home: string };
  arabicFirst?: boolean;
  painMapPoints: number;
  welcomePoints: number;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [focus, setFocus] = useState<FocusArea | null>(initialFocus ?? null);
  const [moreOpen, setMoreOpen] = useState(!!referralCode);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (staffPreview) return;
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{ redirectTo: string }>("/api/loyalty/join", {
        method: "POST",
        body: {
          fullName: form.get("fullName"),
          phone: form.get("phone"),
          email: form.get("email") || undefined,
          referralCode: form.get("referralCode") || undefined,
          preferredBranch: form.get("preferredBranch") || undefined,
          focusArea: focus ?? undefined,
          source: source ?? "join",
        },
      });
      router.push(next ?? (result.redirectTo || "/portal/wallet"));
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, "Could not create your membership. Try again. · مقدرناش نعمل عضويتك، جرب تاني."));
      setPending(false);
    }
  }

  const consentEn = (
    <span className="block" dir="ltr" lang="en">
      No password needed. By joining you agree to receive messages about your sessions and rewards, and to our{" "}
      <a href="/privacy" target="_blank" rel="noopener" className="underline underline-offset-2">
        privacy notice
      </a>
      .
    </span>
  );
  const consentAr = (
    <span className="ar block" lang="ar" dir="rtl">
      من غير باسورد. بانضمامك بتوافق إنك تستلم رسايل عن جلساتك ومكافآتك، وعلى{" "}
      <a href="/privacy" target="_blank" rel="noopener" className="underline underline-offset-2">
        سياسة الخصوصية
      </a>
      .
    </span>
  );

  return (
    <ArabicFirst.Provider value={arabicFirst}>
      <form onSubmit={onSubmit} className="grid gap-4" dir={arabicFirst ? "rtl" : undefined} lang={arabicFirst ? "ar" : undefined}>
        {staffPreview && (
          <Alert tone="warn">
            <span dir="ltr" lang="en" className="block">
              Preview: you are signed in as {staffPreview.name} (staff), so this is exactly what clients see, with joining turned off to keep your staff session. To try a real sign-up, open this link in a private window or on a phone that is not signed in.{" "}
              <a href={staffPreview.home} className="underline underline-offset-4">
                Back to the dashboard
              </a>
            </span>
          </Alert>
        )}
        {next?.includes("checkin=") && !error && (
          <Alert tone="info">
            <Bi layout="stack" en="Join now and your check-in opens right after." ar="انضم دلوقتي وبعدها هتسجل وصولك على طول." />
          </Alert>
        )}
        {error && (error.issues.length === 0 || error.status === 409) && (
          <Alert tone="bad">
            <BiText text={error.message} />
          </Alert>
        )}
        {source === "painmap" && painMapPoints > 0 && !error && (
          <Alert tone="good">
            <Bi layout="stack" en={`Movement starter bonus: ${painMapPoints} points land in your wallet the moment you join.`} ar={`هدية البداية: ${painMapPoints} نقطة في محفظتك أول ما تنضم.`} />
          </Alert>
        )}
        {referralCode && !error && (
          <Alert tone="good">
            <Bi layout="stack" en={`A friend invited you: ${welcomePoints} welcome points when you join.`} ar={`صاحبك عزمك: ${welcomePoints} نقطة ترحيب أول ما تنضم.`} />
          </Alert>
        )}

        <Field label={<Bi en="Your name" ar="اسمك" />} htmlFor="fullName" error={error?.field("fullName")}>
          <Input id="fullName" name="fullName" autoComplete="name" dir="auto" required minLength={2} />
        </Field>
        <Field label={<Bi en="Mobile number" ar="رقم الموبايل" />} htmlFor="phone" error={error?.field("phone")} hint={<Bi layout="stack" en="The number you use on WhatsApp. Your wallet link comes there." ar="رقم الواتساب، لينك محفظتك هيوصلك عليه." />}>
          <Input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" dir="ltr" placeholder="010 1234 5678" required className={arabicFirst ? "text-right" : undefined} />
        </Field>

        <div className="grid gap-1.5">
          <span className="text-xs uppercase tracking-[0.12em] text-olive">
            <Bi en="What are you working on? (optional)" ar="بتشتغل على إيه؟ (اختياري)" />
          </span>
          <div className="flex flex-wrap gap-1.5">
            {FOCUS_AREAS.map((area) => (
              <button
                key={area}
                type="button"
                aria-pressed={focus === area}
                onClick={() => setFocus(focus === area ? null : area)}
                className={cx("min-h-9 rounded-full border px-3 py-1 text-sm transition-colors", focus === area ? "border-olive bg-olive text-milk" : "border-charcoal/40 text-charcoal hover:border-olive")}
              >
                {arabicFirst ? FOCUS_AREA_AR[area] : FOCUS_AREA_LABELS[area]}
              </button>
            ))}
          </div>
        </div>

        <Field label={<Bi en="Your branch" ar="الفرع" />} htmlFor="preferredBranch" error={error?.field("preferredBranch")}>
          <Select id="preferredBranch" name="preferredBranch" defaultValue={branch ?? ""}>
            <option value="">{arabicFirst ? "أي فرع · Either" : "Either · أي فرع"}</option>
            {Object.entries(BRANCH_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>

        {moreOpen ? (
          <div className="grid gap-4 border-t border-charcoal/10 pt-4">
            <Field label={<Bi en="Referral code" ar="كود الدعوة" />} htmlFor="referralCode" error={error?.field("referralCode")} hint={<Bi layout="stack" en="Optional. From a friend who is already a member." ar="اختياري. من صاحبك اللي عضو عندنا." />}>
              <Input id="referralCode" name="referralCode" dir="ltr" defaultValue={referralCode ?? ""} placeholder="SPORT-ABC123" className="uppercase" />
            </Field>
            <Field label={<Bi en="Email" ar="الإيميل" />} htmlFor="email" error={error?.field("email")} hint={<Bi layout="stack" en="Optional. Lets you sign in with a password later, too." ar="اختياري. علشان تقدر تدخل بباسورد بعدين." />}>
              <Input id="email" name="email" type="email" dir="ltr" autoComplete="email" />
            </Field>
          </div>
        ) : (
          <button type="button" onClick={() => setMoreOpen(true)} className="w-full text-start text-sm text-olive underline underline-offset-4">
            <Bi layout="stack" en="Have a referral code or want to add an email?" ar="معاك كود دعوة أو عايز تضيف إيميل؟" />
          </button>
        )}

        <Button type="submit" disabled={pending || !!staffPreview}>
          {pending ? (
            arabicFirst ? "جاري فتح محفظتك…" : "Opening your wallet…"
          ) : staffPreview ? (
            "Join & open my wallet (preview)"
          ) : arabicFirst ? (
            <span className="grid gap-0.5 leading-tight">
              <span className="ar text-sm normal-case tracking-normal" lang="ar">
                انضم وافتح محفظتك
              </span>
              <span lang="en" className="text-[11px]">
                Join &amp; open my wallet
              </span>
            </span>
          ) : (
            <span className="grid gap-0.5 leading-tight">
              <span>Join &amp; open my wallet</span>
              <span className="ar text-[13px] normal-case tracking-normal" lang="ar">
                انضم وافتح محفظتك
              </span>
            </span>
          )}
        </Button>
        <p className="grid gap-0.5 text-center text-xs text-olive">
          {arabicFirst ? (
            <>
              {consentAr}
              {consentEn}
            </>
          ) : (
            <>
              {consentEn}
              {consentAr}
            </>
          )}
        </p>
      </form>
    </ArabicFirst.Provider>
  );
}
