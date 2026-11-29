"use client";

import { useState } from "react";
import { api, ApiError } from "@/components/api";
import { CopyButton } from "@/components/CopyButton";
import { Button, buttonClass } from "@/components/ui";

/**
 * "I lost my wallet" at the desk, in two taps: make a fresh wallet link, then open WhatsApp
 * with the member's number and the message already written. A new link does not cancel the
 * old one; "Sign out everywhere" on the member page does.
 */
export function WalletLinkButton({ memberId, phone, firstName }: { memberId: string; phone: string | null; firstName: string }) {
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ url: string }>(`/api/admin/patients/${memberId}/member-link`, { method: "POST" });
      setLink(result.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not make a link. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!link) {
    return (
      <div className="grid gap-1">
        <Button type="button" variant="secondary" className="min-h-8 justify-self-start px-3" disabled={busy} onClick={create}>
          {busy ? "Making the link…" : "Send wallet link"}
        </Button>
        {error && <p className="text-sm text-red-800">{error}</p>}
      </div>
    );
  }

  const message = `Hi ${firstName}, here is your Sportive Hub rewards wallet. Open it and show the QR at the desk on every visit: ${link}\n\nأهلاً ${firstName}، ده لينك محفظة مكافآت سبورتيف هب. افتحه ووري الكود للاستقبال في كل زيارة.`;
  const digits = phone?.replace(/\D/g, "") ?? "";
  const whatsapp = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a href={whatsapp} target="_blank" rel="noopener" className={buttonClass("primary", "min-h-8 px-3")}>
        {digits ? "Open WhatsApp to send it" : "Open WhatsApp (choose the chat)"}
      </a>
      <CopyButton value={link} label="Copy link" />
    </div>
  );
}
