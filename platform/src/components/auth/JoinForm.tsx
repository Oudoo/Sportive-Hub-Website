"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/components/api";
import { Alert, BiText, Button, Field, Input, Select, cx } from "@/components/ui";
import { BRANCH_LABELS, FOCUS_AREAS, FOCUS_AREA_LABELS, type FocusArea, type JoinSource } from "@/lib/format";

/**
 * English with its Arabic, as on the reception poster. "row": a short label, English on the
 * left and Arabic on the right. "stack": longer text, the Arabic on its own right-aligned line.
 */
function Bi({ en, ar, layout = "row" }: { en: string; ar: string; layout?: "row" | "stack" }) {
  if (layout === "stack") {
    return (
      <>
        <span className="block">{en}</span>
        <span className="ar mt-0.5 block normal-case tracking-normal" lang="ar" dir="rtl">
          {ar}
        </span>
      </>
    );
  }
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span>{en}</span>
      <span className="ar shrink-0 text-[13px] normal-case tracking-normal" lang="ar" dir="rtl">
        {ar}
      </span>
    </span>
  );
}

/**
 * Name + mobile number. The member is signed in straight away and lands on their wallet,
 * or on `next` (a room check-in they scanned before joining).
 * `staffPreview`: a staff member is signed in on this device, so joining is turned off.
 */
export function JoinForm({
  referralCode,
  source,
  focusArea: initialFocus,
  branch,
  next,
  staffPreview,
  painMapPoints,
  welcomePoints,
}: {
  referralCode?: string;
  source?: JoinSource;
  focusArea?: FocusArea;
  branch?: keyof typeof BRANCH_LABELS;
  next?: string;
  staffPreview?: { name: string; home: string };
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
      setError(err instanceof ApiError ? err : new ApiError(0, "Could not create your membership. Try again."));
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {staffPreview && (
        <Alert tone="warn">
          Preview: you are signed in as {staffPreview.name} (staff), so this is exactly what clients see, with joining turned off to keep your staff session. To try a real sign-up, open this link in a private window or on a phone that is not signed in.{" "}
          <a href={staffPreview.home} className="underline underline-offset-4">
            Back to the dashboard
          </a>
        </Alert>
      )}
      {next?.includes("checkin=") && !error && (
        <Alert tone="info">
          <BiText text="Join now and your check-in opens right after. · انضم دلوقتي وبعدها هتسجل وصولك على طول." />
        </Alert>
      )}
      {error && (error.issues.length === 0 || error.status === 409) && (
        <Alert tone="bad">
          <BiText text={error.message} />
        </Alert>
      )}
      {source === "painmap" && painMapPoints > 0 && !error && <Alert tone="good">Movement starter bonus: {painMapPoints} points land in your wallet the moment you join.</Alert>}
      {referralCode && !error && <Alert tone="good">A friend invited you: {welcomePoints} welcome points when you join.</Alert>}

      <Field label={<Bi en="Your name" ar="اسمك" />} htmlFor="fullName" error={error?.field("fullName")}>
        <Input id="fullName" name="fullName" autoComplete="name" required minLength={2} />
      </Field>
      <Field label={<Bi en="Mobile number" ar="رقم الموبايل" />} htmlFor="phone" error={error?.field("phone")} hint={<Bi layout="stack" en="The number you use on WhatsApp. Your wallet link comes there." ar="رقم الواتساب، لينك محفظتك هيوصلك عليه." />}>
        <Input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="010 1234 5678" required />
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
              className={cx("rounded-full border px-3 py-1 text-sm transition-colors", focus === area ? "border-olive bg-olive text-milk" : "border-charcoal/25 text-charcoal hover:border-olive")}
            >
              {FOCUS_AREA_LABELS[area]}
            </button>
          ))}
        </div>
      </div>

      <Field label={<Bi en="Your branch" ar="الفرع" />} htmlFor="preferredBranch" error={error?.field("preferredBranch")}>
        <Select id="preferredBranch" name="preferredBranch" defaultValue={branch ?? ""}>
          <option value="">Either · أي فرع</option>
          {Object.entries(BRANCH_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>

      {moreOpen ? (
        <div className="grid gap-4 border-t border-charcoal/10 pt-4">
          <Field label="Referral code" htmlFor="referralCode" error={error?.field("referralCode")} hint="Optional. From a friend who is already a member.">
            <Input id="referralCode" name="referralCode" defaultValue={referralCode ?? ""} placeholder="SPORT-ABC123" className="uppercase" />
          </Field>
          <Field label="Email" htmlFor="email" error={error?.field("email")} hint="Optional. Lets you sign in with a password later, too.">
            <Input id="email" name="email" type="email" autoComplete="email" />
          </Field>
        </div>
      ) : (
        <button type="button" onClick={() => setMoreOpen(true)} className="w-full text-start text-sm text-olive underline underline-offset-4">
          <Bi layout="stack" en="Have a referral code or want to add an email?" ar="معاك كود دعوة أو عايز تضيف إيميل؟" />
        </button>
      )}

      <Button type="submit" disabled={pending || !!staffPreview}>
        {pending ? (
          "Opening your wallet…"
        ) : staffPreview ? (
          "Join & open my wallet (preview)"
        ) : (
          <span className="grid gap-0.5 leading-tight">
            <span>Join &amp; open my wallet</span>
            <span className="ar text-[13px] normal-case tracking-normal" lang="ar">
              انضم وافتح محفظتك
            </span>
          </span>
        )}
      </Button>
      <p className="text-center text-xs text-olive">
        No password needed. By joining you agree to receive messages about your sessions and rewards.
        <span className="ar mt-0.5 block" lang="ar" dir="rtl">
          من غير باسورد. بانضمامك بتوافق إنك تستلم رسايل عن جلساتك ومكافآتك.
        </span>
      </p>
    </form>
  );
}
