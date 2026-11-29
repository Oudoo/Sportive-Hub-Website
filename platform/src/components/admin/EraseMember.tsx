"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/components/api";
import { Alert, Button, Field, Input } from "@/components/ui";

/** Admin-only: erase a member who asked for their data to be deleted (see /privacy). */
export function EraseMember({ patientId, memberCode, name }: { patientId: string; memberCode: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api(`/api/admin/patients/${patientId}/erase`, { method: "POST", body: { confirm: new FormData(event.currentTarget).get("confirm") } });
      setDone(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, "Could not erase the member. Try again."));
    } finally {
      setPending(false);
    }
  }

  if (done) return <Alert tone="good">Erased. The name, number, email, session notes and device details are gone and every wallet link stopped working.</Alert>;

  return (
    <div className="grid gap-3 text-sm">
      <p className="text-olive">
        When {name} asks for their data to be deleted: removes their name, mobile, email, session notes and device details, closes the account and stops every wallet link. Visits, points and payments stay as anonymous rows so the clinic&apos;s totals still add up. This cannot be undone.
      </p>
      {!open ? (
        <Button type="button" variant="secondary" className="justify-self-start border-red-800 text-red-800 hover:bg-red-50" onClick={() => setOpen(true)}>
          Erase this member…
        </Button>
      ) : (
        <form onSubmit={onSubmit} className="grid gap-3">
          {error && error.issues.length === 0 && <Alert tone="bad">{error.message}</Alert>}
          <Field label={`Type ${memberCode} to confirm`} htmlFor="confirm" error={error?.field("confirm")}>
            <Input id="confirm" name="confirm" autoComplete="off" required className="font-mono uppercase" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending} className="border-red-800 bg-red-800 hover:border-red-900 hover:bg-red-900">
              {pending ? "Erasing…" : "Erase for good"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
