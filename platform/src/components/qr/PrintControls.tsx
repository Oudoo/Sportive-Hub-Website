"use client";

import { useEffect } from "react";
import { buttonClass } from "@/components/ui";

/** Opens the print dialog once fonts and the logo have loaded (when the page was opened with ?auto=1). */
export function AutoPrint() {
  useEffect(() => {
    let cancelled = false;
    const images = Array.from(document.images).map((img) => (img.complete ? Promise.resolve() : new Promise((done) => img.addEventListener("load", done, { once: true }))));
    Promise.all([document.fonts?.ready, ...images]).then(() => {
      if (!cancelled) window.setTimeout(() => window.print(), 300);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}

export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("primary")}>
      {label}
    </button>
  );
}
