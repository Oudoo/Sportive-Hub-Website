"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/components/api";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";
import type { Lang } from "@/lib/i18n";

const COPY = {
  en: {
    health: "Anything the clinic should know about your health?",
    healthHint: "Optional: conditions, medication, pregnancy, recent surgery or injuries. Only the clinic sees this.",
    name: "Type your full name to sign",
    agree: "I have read and agree to the treatment consent above and to Sportive Hub's house rules.",
    rulesBefore: "By proceeding, you agree to Sportive Hub's",
    rules: "house rules",
    submit: "Sign the consent",
    pending: "Signing…",
    failed: "Could not sign. Try again.",
  },
  ar: {
    health: "في حاجة عن صحتك العيادة لازم تعرفها؟",
    healthHint: "اختياري: أمراض أو أدوية أو حمل أو عملية أو إصابة حديثة. العيادة بس اللي بتشوف ده.",
    name: "اكتب اسمك بالكامل كتوقيع",
    agree: "قريت ووافقت على موافقة العلاج اللي فوق وعلى قواعد سبورتيف هب.",
    rulesBefore: "بالمتابعة، أنت موافق على",
    rules: "قواعد سبورتيف هب",
    submit: "وقّع الموافقة",
    pending: "جاري التوقيع…",
    failed: "مقدرناش نسجل توقيعك، جرب تاني.",
  },
} as const;

/** The member signs the treatment consent: optional health notes, their typed name and a tick. */
export function ConsentForm({ lang, defaultName }: { lang: Lang; defaultName: string }) {
  const router = useRouter();
  const t = COPY[lang];
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      await api("/api/me/consent", { method: "POST", body: { signedName: form.get("signedName"), healthNotes: form.get("healthNotes"), agree: form.get("agree") === "on" } });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, t.failed));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <Field label={t.health} htmlFor="healthNotes" hint={t.healthHint} error={error?.field("healthNotes")}>
        <Textarea id="healthNotes" name="healthNotes" maxLength={2000} rows={3} />
      </Field>
      <Field label={t.name} htmlFor="signedName" error={error?.field("signedName")}>
        <Input id="signedName" name="signedName" required minLength={2} maxLength={120} defaultValue={defaultName} autoComplete="name" />
      </Field>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="agree" required className="mt-0.5 size-5 shrink-0 accent-olive" />
        <span>{t.agree}</span>
      </label>
      {error && !error.field("signedName") && !error.field("healthNotes") && <Alert tone="bad">{error.message}</Alert>}
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending ? t.pending : t.submit}
      </Button>
      <p className="text-sm" data-testid="house-rules-disclaimer">
        {t.rulesBefore}{" "}
        <a href={`/house-rules?lang=${lang}`} target="_blank" rel="noopener" className="underline underline-offset-2">
          {t.rules}
        </a>
        .
      </p>
    </form>
  );
}
