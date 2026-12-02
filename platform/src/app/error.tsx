"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button, buttonClass } from "@/components/ui";

/** Something failed while rendering a page: say so plainly, offer a retry and a way out. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  // One language at a time: the phone's own (read after hydration, English until then).
  const [ar, setAr] = useState(false);

  useEffect(() => {
    console.error(error);
  }, [error]);
  useEffect(() => {
    const arabic = navigator.language.toLowerCase().startsWith("ar");
    if (arabic) queueMicrotask(() => setAr(true));
  }, []);

  return (
    <AuthShell
      dir={ar ? "rtl" : undefined}
      title={ar ? <span className="ar font-semibold">حصلت مشكلة عندنا</span> : "Something went wrong on our side"}
      lede={ar ? <span className="ar">مش منك. جرب تاني بعد لحظة، ولو المشكلة فضلت، الاستقبال هيساعدك.</span> : "Nothing you did. Try again in a moment; if it keeps happening, the front desk can help."}
      footer={digest ? <span className="font-mono text-xs">Reference: {digest}</span> : undefined}
    >
      <div className={ar ? "ar grid gap-2" : "grid gap-2"}>
        <Button type="button" onClick={() => retry()}>
          {ar ? <span className="normal-case tracking-normal">جرب تاني</span> : "Try again"}
        </Button>
        <Link href="/" className={buttonClass("secondary", "justify-center")}>
          {ar ? <span className="normal-case tracking-normal">الرئيسية</span> : "Go to the start"}
        </Link>
      </div>
    </AuthShell>
  );
}
