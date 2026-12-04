"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/components/api";
import { Alert, Button, Field, Input } from "@/components/ui";

type LoginResponse = { redirectTo?: string; twoFactorRequired?: boolean; challenge?: string };

const COPY = {
  en: {
    email: "Email",
    password: "Password",
    submit: "Sign in",
    pending: "Signing in…",
    forgot: "Forgot your password? Ask the front desk for a new sign-in link.",
    codeIntro: "Enter the 6-digit code from your authenticator app, or one of your recovery codes.",
    code: "Code",
    codeSubmit: "Continue",
    codePending: "Checking…",
    back: "Back",
    failed: "Could not sign in. Try again.",
  },
  ar: {
    email: "الإيميل",
    password: "الباسورد",
    submit: "تسجيل الدخول",
    pending: "جاري الدخول…",
    forgot: "نسيت الباسورد؟ اطلب من الاستقبال لينك دخول جديد.",
    codeIntro: "اكتب الكود المكوّن من ٦ أرقام من تطبيق المصادقة، أو واحد من أكواد الاسترجاع.",
    code: "الكود",
    codeSubmit: "متابعة",
    codePending: "جاري التحقق…",
    back: "رجوع",
    failed: "مقدرناش ندخلك. جرب تاني.",
  },
} as const;

/** Arabic for the messages members can meet here; anything else keeps the server's wording. */
function arabicError(err: ApiError): string {
  if (err.status === 401) return "الإيميل أو الباسورد غلط.";
  if (err.status === 423 || /locked/i.test(err.message)) return "الحساب مقفول مؤقتاً بعد محاولات كتير. جرب بعد شوية أو اسأل الاستقبال.";
  if (err.status === 429) return "محاولات كتير. استنى شوية وجرب تاني.";
  if (/expired/i.test(err.message)) return "الكود انتهى. ابدأ من الأول بالإيميل والباسورد.";
  if (/code/i.test(err.message)) return "الكود مش صحيح.";
  return "مقدرناش ندخلك. جرب تاني.";
}

/** Email + password (and a two-factor code when set up). `lang`: a member's page in Arabic. */
export function LoginForm({ next, lang = "en" }: { next?: string; lang?: "en" | "ar" }) {
  const t = COPY[lang];
  const message = (err: unknown) => (err instanceof ApiError ? (lang === "ar" ? arabicError(err) : err.message) : t.failed);
  const label = (text: string) => (lang === "ar" ? <span className="text-sm normal-case tracking-normal">{text}</span> : text);
  const formClass = lang === "ar" ? "ar grid gap-4" : "grid gap-4";
  const dir = lang === "ar" ? "rtl" : undefined;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<string | null>(null);

  function go(redirectTo: string) {
    router.push(next ?? redirectTo);
    router.refresh();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<LoginResponse>("/api/auth/login", {
        method: "POST",
        body: { email: form.get("email"), password: form.get("password") },
      });
      if (result.twoFactorRequired && result.challenge) {
        setChallenge(result.challenge);
        setPending(false);
        return;
      }
      go(result.redirectTo ?? "/");
    } catch (err) {
      setError(message(err));
      setPending(false);
    }
  }

  async function onCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<LoginResponse>("/api/auth/login/2fa", {
        method: "POST",
        body: { challenge, code: form.get("code") },
      });
      go(result.redirectTo ?? "/");
    } catch (err) {
      setError(message(err));
      // An expired challenge means starting over with the password.
      if (err instanceof ApiError && /expired/i.test(err.message)) setChallenge(null);
      setPending(false);
    }
  }

  if (challenge) {
    return (
      <form onSubmit={onCode} className={formClass} dir={dir}>
        {error && <Alert tone="bad">{error}</Alert>}
        <p className="text-sm text-olive">{t.codeIntro}</p>
        <Field label={label(t.code)} htmlFor="code">
          <Input id="code" name="code" autoComplete="one-time-code" inputMode="numeric" minLength={6} maxLength={16} required autoFocus className="font-mono text-lg tracking-widest" />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? t.codePending : t.codeSubmit}
        </Button>
        <button type="button" onClick={() => setChallenge(null)} className="text-sm text-olive underline underline-offset-4">
          {t.back}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={onSubmit} className={formClass} dir={dir}>
      {error && <Alert tone="bad">{error}</Alert>}
      <Field label={label(t.email)} htmlFor="email">
        <Input id="email" name="email" type="email" dir="ltr" autoComplete="email" required />
      </Field>
      <Field label={label(t.password)} htmlFor="password">
        <Input id="password" name="password" type="password" dir="ltr" autoComplete="current-password" required />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? t.pending : t.submit}
      </Button>
      <p className="text-center text-xs text-olive">{t.forgot}</p>
    </form>
  );
}
