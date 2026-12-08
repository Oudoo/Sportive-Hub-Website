import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, Empty, PageTitle, Table, Td, Th } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth/page";
import { formatDateTime } from "@/lib/format";
import { canReviewConsent, listConsents } from "@/lib/services/consents";

export const metadata: Metadata = { title: "Consent forms" };

const FILTERS = [
  { key: "PENDING", label: "To review" },
  { key: "APPROVED", label: "Approved" },
  { key: "DECLINED", label: "Sent back" },
  { key: "ALL", label: "All" },
] as const;

const TONE = { PENDING: "warn", APPROVED: "good", DECLINED: "bad" } as const;
const LABEL = { PENDING: "Waiting for review", APPROVED: "Approved", DECLINED: "Sent back" } as const;

/** Treatment consents members signed in their wallet or on paper. Doctors and admins approve them on the patient's page. */
export default async function ConsentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireStaffPage("/admin/consents", { doctors: true });
  const raw = (await searchParams).status;
  const status = FILTERS.find((f) => f.key === raw)?.key ?? "PENDING";
  const items = await listConsents(status);
  return (
    <>
      <PageTitle
        lede={
          canReviewConsent(viewer.role)
            ? "Members sign the treatment consent and agree to the house rules in their wallet. Open one to approve it or send it back; the member sees the decision in their wallet and gets a notification."
            : "Members sign the treatment consent and agree to the house rules in their wallet. A doctor or an admin approves each one; paper forms signed at the desk can be recorded on the patient's page."
        }
      >
        Consent forms
      </PageTitle>
      <Card
        title={`${items.length} form${items.length === 1 ? "" : "s"}`}
        action={
          <nav aria-label="Filter" className="flex flex-wrap gap-1 text-xs">
            {FILTERS.map((f) => (
              <Link key={f.key} href={{ pathname: "/admin/consents", query: { status: f.key } }} className={"rounded-full px-3 py-1 " + (status === f.key ? "bg-olive text-milk" : "text-olive hover:bg-pastel/60")}>
                {f.label}
              </Link>
            ))}
          </nav>
        }
      >
        {items.length === 0 ? (
          <Empty>{status === "PENDING" ? "Nothing to review." : "Nothing here yet."}</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Signed</Th>
                <Th>Member</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <Td className="whitespace-nowrap">
                    {formatDateTime(c.signedAt)}
                    <div className="text-xs text-olive">{c.method === "DESK" ? "Paper, at the desk" : "In the wallet"}</div>
                  </Td>
                  <Td>
                    <Link href={`/admin/patients/${c.user.id}`} className="underline underline-offset-4">
                      {c.user.fullName}
                    </Link>
                    <div className="text-xs text-olive">
                      signed as {c.signedName}
                      {c.healthNotes ? " · has health notes" : ""}
                    </div>
                  </Td>
                  <Td>
                    <Badge tone={TONE[c.status]}>{LABEL[c.status]}</Badge>
                    {c.reviewedBy && <div className="text-xs text-olive">by {c.reviewedBy.fullName}</div>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
