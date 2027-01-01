"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/components/api";

type Platform = "apple" | "android" | "other";

/**
 * "Add to Apple Wallet" on iPhones, iPads and Macs, "Add to Google Wallet" on Android:
 * each only once the clinic has set that wallet up (otherwise nothing shows).
 */
export function WalletPassButtons({ apple, google }: { apple: boolean; google: boolean }) {
  const [platform, setPlatform] = useState<Platform>("other");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ua = navigator.userAgent;
    const detected: Platform = /iPhone|iPad|iPod|Macintosh/.test(ua) ? "apple" : /Android/.test(ua) ? "android" : "other";
    if (detected !== "other") queueMicrotask(() => setPlatform(detected));
    // Android can restore the page from the back-forward cache after the save flow.
    const reset = () => setBusy(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function saveToGoogle() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await api<{ url: string }>("/api/me/wallet/google", { method: "POST" });
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not open Google Wallet. Try again.");
      setBusy(false);
    }
  }

  if (platform === "apple" && apple) {
    return (
      <a href="/api/me/wallet/apple" className="mt-4 inline-flex min-h-11 items-center gap-2.5 rounded-xl bg-[#000000] px-4 text-sm font-medium text-[#ffffff] ring-1 ring-mist/30 hover:ring-mist/60">
        <WalletIcon />
        Add to Apple Wallet
      </a>
    );
  }
  if (platform === "android" && google) {
    return (
      <div className="mt-4">
        <p className="mb-3 text-xs text-mist/70">
          Tapping below sends your name, member QR, rewards and referral code to Google to prepare your card.
        </p>
        <button type="button" onClick={saveToGoogle} disabled={busy} aria-busy={busy} className="inline-flex min-h-11 max-w-full items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4">
          <Image src="/brand/add-to-google-wallet.svg" alt="Add to Google Wallet" width={283} height={50} unoptimized className="h-auto max-w-full" />
        </button>
        {busy && <p role="status" className="mt-2 text-xs text-mist/80">Opening Google Wallet…</p>}
        {error && <p role="alert" className="mt-2 text-xs text-red-200">{error}</p>}
      </div>
    );
  }
  return null;
}

function WalletIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M3 9h18M16 14h2" />
    </svg>
  );
}
