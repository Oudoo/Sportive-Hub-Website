"use client";

import { useEffect } from "react";
import "./globals.css";

/** The root layout itself failed: this replaces it, so it brings its own document and styles. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col bg-milk font-sans text-charcoal">
        <title>Something went wrong · Sportive Hub</title>
        <main className="flex flex-1 items-center justify-center px-4 py-10">
          <div className="w-full max-w-md text-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
            <img src="/logo.png" alt="Sportive Hub, Movement Lab" className="mx-auto mb-8 h-12 w-auto" />
            <div className="rounded-sm border border-charcoal/15 bg-white/60 p-6 md:p-8">
              <h1 className="text-2xl font-medium tracking-tight">Something went wrong on our side</h1>
              <p className="ar mt-1 text-xl font-semibold" lang="ar" dir="rtl">
                حصلت مشكلة عندنا
              </p>
              <p className="mt-3 text-sm text-olive">Try again in a moment; if it keeps happening, the front desk can help.</p>
              <button type="button" onClick={() => retry()} className="mt-6 w-full rounded-sm bg-olive px-4 py-2.5 text-sm font-medium text-milk">
                Try again · جرب تاني
              </button>
            </div>
            {digest && <p className="mt-4 font-mono text-xs text-olive">Reference: {digest}</p>}
          </div>
        </main>
      </body>
    </html>
  );
}
