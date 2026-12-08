"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/components/api";
import { Alert, Button, Field, Input } from "@/components/ui";
import { BRANCH_LABELS, type FocusArea, type JoinSource } from "@/lib/format";
import { pickLang, type Lang } from "@/lib/i18n";

/** The form's words in each language; the page shows one language at a time. */
const COPY = {
  en: {
    name: "Your name",
    mobile: "Mobile number",
    mobileHint: "The number you use on WhatsApp. Your wallet link comes there.",
    more: "Have a referral code or want to add an email?",
    referral: "Referral code",
    referralHint: "Optional. From a friend who is already a member.",
    email: "Email",
    emailHint: "Optional. Lets you sign in with a password later, too.",
    submit: "Join & open my wallet",
    pending: "Opening your wallet…",
    checkIn: "Join now and your check-in opens right after.",
    painMap: (points: number) => `Movement starter bonus: ${points} points land in your wallet the moment you join.`,
    friend: (points: number) => `A friend invited you: ${points} welcome points when you join.`,
    failed: "Could not create your membership. Try again.",
    consent: "No password needed. By joining you agree to receive messages about your sessions and rewards, and to our",
    privacy: "privacy notice",
    rulesBefore: "By proceeding, you agree to Sportive Hub's",
    rules: "house rules",
  },
  ar: {
    name: "اسمك",
    mobile: "رقم الموبايل",
    mobileHint: "رقم الواتساب، لينك محفظتك هيوصلك عليه.",
    more: "معاك كود دعوة أو عايز تضيف إيميل؟",
    referral: "كود الدعوة",
    referralHint: "اختياري. من صاحبك اللي عضو عندنا.",
    email: "الإيميل",
    emailHint: "اختياري. علشان تقدر تدخل بباسورد بعدين.",
    submit: "انضم وافتح محفظتك",
    pending: "جاري فتح محفظتك…",
    checkIn: "انضم دلوقتي وبعدها هتسجل وصولك على طول.",
    painMap: (points: number) => `هدية البداية: ${points} نقطة في محفظتك أول ما تنضم.`,
    friend: (points: number) => `صاحبك عزمك: ${points} نقطة ترحيب أول ما تنضم.`,
    failed: "مقدرناش نعمل عضويتك، جرب تاني.",
    consent: "من غير باسورد. بانضمامك بتوافق إنك تستلم رسايل عن جلساتك ومكافآتك، وعلى",
    privacy: "سياسة الخصوصية",
    rulesBefore: "بالمتابعة، أنت موافق على",
    rules: "قواعد سبورتيف هب",
  },
} as const;

/**
 * Name + mobile number. The member is signed in straight away and lands on their wallet,
 * or on `next` (a room check-in they scanned before joining). The branch (from the reception
 * QR) and the body area (from the pain map) travel with the sign-up without being asked.
 * `staffPreview`: a staff member is signed in on this device, so joining is turned off.
 */
export function JoinForm({
  referralCode,
  source,
  focusArea,
  branch,
  next,
  staffPreview,
  lang,
  painMapPoints,
  welcomePoints,
}: {
  referralCode?: string;
  source?: JoinSource;
  focusArea?: FocusArea;
  branch?: keyof typeof BRANCH_LABELS;
  next?: string;
  staffPreview?: { name: string; home: string };
  lang: Lang;
  painMapPoints: number;
  welcomePoints: number;
}) {
  const t = COPY[lang];
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [moreOpen, setMoreOpen] = useState(!!referralCode);
  const fieldError = (path: string) => pickLang(error?.field(path), lang);
  // Arabic letters join: no letter-spacing or capitals on the Arabic labels.
  const label = (text: string) => (lang === "ar" ? <span className="text-sm normal-case tracking-normal">{text}</span> : text);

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
          focusArea: focusArea ?? undefined,
          source: source ?? "join",
        },
      });
      router.push(next ?? (result.redirectTo || "/portal/wallet"));
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, t.failed));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={lang === "ar" ? "ar grid gap-4" : "grid gap-4"} dir={lang === "ar" ? "rtl" : undefined} lang={lang}>
      {staffPreview && (
        <Alert tone="warn">
          <span dir="ltr" lang="en" className="block">
            <strong className="font-medium">This is the client sign-up page</strong>, the one clients see after scanning the reception QR code. You are signed in as {staffPreview.name} (staff), so joining is switched off here. To test a real sign-up, use a phone that is not signed in.{" "}
            <a href={staffPreview.home} className="underline underline-offset-4">
              Back to the dashboard
            </a>
          </span>
        </Alert>
      )}
      {next?.includes("checkin=") && !error && <Alert tone="info">{t.checkIn}</Alert>}
      {error && (error.issues.length === 0 || error.status === 409) && <Alert tone="bad">{pickLang(error.message, lang)}</Alert>}
      {source === "painmap" && painMapPoints > 0 && !error && <Alert tone="good">{t.painMap(painMapPoints)}</Alert>}
      {referralCode && !error && <Alert tone="good">{t.friend(welcomePoints)}</Alert>}

      {branch && <input type="hidden" name="preferredBranch" value={branch} />}

      <Field label={label(t.name)} htmlFor="fullName" error={fieldError("fullName")}>
        <Input id="fullName" name="fullName" autoComplete="name" dir="auto" required minLength={2} />
      </Field>
      <Field label={label(t.mobile)} htmlFor="phone" error={fieldError("phone")} hint={t.mobileHint}>
        <Input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" dir="ltr" placeholder="010 1234 5678" required className={lang === "ar" ? "text-right" : undefined} />
      </Field>

      {moreOpen ? (
        <div className="grid gap-4 border-t border-charcoal/10 pt-4">
          <Field label={label(t.referral)} htmlFor="referralCode" error={fieldError("referralCode")} hint={t.referralHint}>
            <Input id="referralCode" name="referralCode" dir="ltr" defaultValue={referralCode ?? ""} placeholder="SPORT-ABC123" className="uppercase" />
          </Field>
          <Field label={label(t.email)} htmlFor="email" error={fieldError("email")} hint={t.emailHint}>
            <Input id="email" name="email" type="email" dir="ltr" autoComplete="email" />
          </Field>
        </div>
      ) : (
        <button type="button" onClick={() => setMoreOpen(true)} className="w-full text-start text-sm text-olive underline underline-offset-4">
          {t.more}
        </button>
      )}

      <Button type="submit" disabled={pending || !!staffPreview}>
        {pending ? t.pending : staffPreview ? `${t.submit} (preview)` : t.submit}
      </Button>
      <p className="text-center text-sm text-charcoal" data-testid="house-rules-disclaimer">
        {t.rulesBefore}{" "}
        <a href={`/house-rules?lang=${lang}`} target="_blank" rel="noopener" className="underline underline-offset-2">
          {t.rules}
        </a>
        .
      </p>
      <p className="text-center text-xs text-olive">
        {t.consent}{" "}
        <a href={`/privacy?lang=${lang}`} target="_blank" rel="noopener" className="underline underline-offset-2">
          {t.privacy}
        </a>
        .
      </p>
    </form>
  );
}
