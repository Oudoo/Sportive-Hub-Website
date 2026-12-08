"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/components/api";
import { Alert, Badge, Button, Field, Input, Textarea } from "@/components/ui";

export type ConsentCardData = {
  id: string;
  version: string;
  signedName: string;
  method: "ONLINE" | "DESK";
  signedAt: string;
  healthNotes: string | null;
  status: "PENDING" | "APPROVED" | "DECLINED";
  reviewedAt: string | null;
  reviewNote: string | null;
  reviewedBy: string | null;
};

const STATUS = {
  PENDING: { tone: "warn", label: "Waiting for review" },
  APPROVED: { tone: "good", label: "Approved" },
  DECLINED: { tone: "bad", label: "Sent back" },
} as const;

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" });

/**
 * The patient's treatment consent on their record: its status, approve or send back (doctors and
 * admins), record a paper form signed at the desk, and WhatsApp messages that tell the member.
 * The member also sees every decision in their wallet and gets a notification on their phone.
 */
export function ConsentCard({
  patientId,
  consent,
  canReview,
  houseRulesAcceptedAt,
  whatsapp,
}: {
  patientId: string;
  consent: ConsentCardData | null;
  canReview: boolean;
  houseRulesAcceptedAt: string | null;
  /** Pre-written WhatsApp links (null when the member has no number or asked not to be messaged). */
  whatsapp: { askToSign: string | null; approved: string | null; declined: string | null };
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [showPaper, setShowPaper] = useState(false);
  const [note, setNote] = useState("");

  async function run(key: string, task: () => Promise<unknown>) {
    setPending(key);
    setError(null);
    try {
      await task();
      router.refresh();
      setShowPaper(false);
      setNote("");
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, "Something went wrong. Try again."));
    } finally {
      setPending(null);
    }
  }

  function review(decision: "APPROVED" | "DECLINED") {
    if (!consent) return;
    return run(decision, () => api(`/api/admin/consents/${consent.id}`, { method: "POST", body: { decision, note } }));
  }

  function recordPaper(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return run("paper", () => api(`/api/admin/patients/${patientId}/consent`, { method: "POST", body: { signedName: form.get("signedName"), healthNotes: form.get("healthNotes") } }));
  }

  return (
    <div className="grid gap-3 text-sm">
      {consent ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge tone={STATUS[consent.status].tone}>{STATUS[consent.status].label}</Badge>
            <span className="text-xs text-olive">version {consent.version}</span>
          </div>
          <p>
            Signed by <strong>{consent.signedName}</strong> {consent.method === "DESK" ? "on paper at the desk" : "in their wallet"}, {when(consent.signedAt)}.
          </p>
          {consent.healthNotes && (
            <div className="rounded-sm border border-charcoal/15 bg-white/50 p-3">
              <div className="text-xs uppercase tracking-[0.12em] text-olive">Health notes from the member</div>
              <p className="mt-1 whitespace-pre-line">{consent.healthNotes}</p>
            </div>
          )}
          {consent.reviewedAt && (
            <p className="text-olive">
              {consent.status === "APPROVED" ? "Approved" : "Sent back"}
              {consent.reviewedBy ? ` by ${consent.reviewedBy}` : ""} on {when(consent.reviewedAt)}
              {consent.reviewNote ? `: “${consent.reviewNote}”` : "."}
            </p>
          )}
        </>
      ) : (
        <p className="text-olive">Not signed yet. Members sign it in their wallet (Consent form); a paper form signed at the desk can be recorded below.</p>
      )}
      {houseRulesAcceptedAt && <p className="text-xs text-olive">Agreed to the house rules on {when(houseRulesAcceptedAt)}.</p>}

      {consent?.status === "PENDING" &&
        (canReview ? (
          <div className="grid gap-2 rounded-sm border border-charcoal/15 p-3">
            <Field label="Note to the member" htmlFor={`consent-note-${consent.id}`} hint="Needed when sending it back, e.g. what to add or bring">
              <Textarea id={`consent-note-${consent.id}`} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={2} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={pending !== null} onClick={() => review("APPROVED")}>
                {pending === "APPROVED" ? "Approving…" : "Approve"}
              </Button>
              <Button type="button" variant="secondary" disabled={pending !== null} onClick={() => review("DECLINED")}>
                {pending === "DECLINED" ? "Sending…" : "Send back"}
              </Button>
            </div>
            <p className="text-xs text-olive">The member sees the decision in their wallet and gets a notification on their phone.</p>
          </div>
        ) : (
          <p className="text-olive">A doctor or an admin reviews it.</p>
        ))}

      {error && <Alert tone="bad">{error.message}</Alert>}

      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {consent?.status === "APPROVED" && whatsapp.approved && (
          <a href={whatsapp.approved} target="_blank" rel="noopener" className="underline underline-offset-4">
            Send the confirmation on WhatsApp
          </a>
        )}
        {consent?.status === "DECLINED" && whatsapp.declined && (
          <a href={whatsapp.declined} target="_blank" rel="noopener" className="underline underline-offset-4">
            Tell them on WhatsApp
          </a>
        )}
        {(!consent || consent.status === "DECLINED") && whatsapp.askToSign && (
          <a href={whatsapp.askToSign} target="_blank" rel="noopener" className="underline underline-offset-4">
            Send the consent link on WhatsApp
          </a>
        )}
        {consent?.status !== "APPROVED" && (
          <button type="button" className="underline underline-offset-4" onClick={() => setShowPaper((v) => !v)}>
            {showPaper ? "Cancel" : "Record a paper form"}
          </button>
        )}
      </div>

      {showPaper && (
        <form onSubmit={recordPaper} className="grid gap-2 rounded-sm border border-charcoal/15 p-3">
          <Field label="Name as signed" htmlFor="consent-signed-name" error={error?.field("signedName")}>
            <Input id="consent-signed-name" name="signedName" required minLength={2} maxLength={120} />
          </Field>
          <Field label="Health notes on the form" htmlFor="consent-health" hint="Optional">
            <Textarea id="consent-health" name="healthNotes" maxLength={2000} rows={2} />
          </Field>
          <Button type="submit" disabled={pending !== null} className="justify-self-start">
            {pending === "paper" ? "Saving…" : canReview ? "Save as approved" : "Save for a doctor's review"}
          </Button>
        </form>
      )}
    </div>
  );
}
