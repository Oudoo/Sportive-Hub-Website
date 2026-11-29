"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button, buttonClass } from "@/components/ui";

/** Something failed while rendering a page: say so plainly, offer a retry and a way out. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <AuthShell
      title={
        <>
          Something went wrong on our side
          <span className="ar mt-1 block text-xl font-semibold" lang="ar" dir="rtl">
            حصلت مشكلة عندنا
          </span>
        </>
      }
      lede={
        <>
          Nothing you did. Try again in a moment; if it keeps happening, the front desk can help.
          <span className="ar mt-1 block" lang="ar" dir="rtl">
            مش منك. جرب تاني بعد لحظة، ولو المشكلة فضلت، الاستقبال هيساعدك.
          </span>
        </>
      }
      footer={digest ? <span className="font-mono text-xs">Reference: {digest}</span> : undefined}
    >
      <div className="grid gap-2">
        <Button type="button" onClick={() => retry()}>
          Try again · جرب تاني
        </Button>
        <Link href="/" className={buttonClass("secondary", "justify-center")}>
          Go to the start · الرئيسية
        </Link>
      </div>
    </AuthShell>
  );
}
