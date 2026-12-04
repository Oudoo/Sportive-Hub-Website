import type { Metadata } from "next";
import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { JoinPoster, RoomCards } from "@/components/qr/Posters";
import { Card, Code, PageTitle, buttonClass, cx } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth/page";
import { BRANCH_LABELS } from "@/lib/format";
import { isBranch, joinQrUrl, printQrSvg, printableHost, roomQrUrl, type Branch } from "@/lib/qr";

export const metadata: Metadata = { title: "Print QR codes" };

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The QR codes the clinic prints: the reception sign-up poster, counter cards, and room check-in cards. */
export default async function QrPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireStaffPage("/admin/qr");
  const params = await searchParams;
  const branchRaw = one(params.branch);
  const branch: Branch | null = isBranch(branchRaw) ? branchRaw : branchRaw === "ANY" ? null : (user.preferredBranch ?? "SHEIKH_ZAYED");
  const roomBranch: Branch = branch ?? "SHEIKH_ZAYED";
  const roomCount = Math.min(30, Math.max(1, Number(one(params.rooms)) || 4));
  const joinUrl = joinQrUrl(branch);
  const branchParam = branch ?? "ANY";
  const printJoin = (layout: "poster" | "cards") => `/print/qr?kind=join&layout=${layout}${branch ? `&branch=${branch}` : ""}&auto=1`;
  const rooms = Array.from({ length: roomCount }, (_, i) => i + 1);

  const branches: Array<{ key: string; label: string }> = [...Object.entries(BRANCH_LABELS).map(([key, label]) => ({ key, label })), { key: "ANY", label: "Any branch" }];

  return (
    <>
      <PageTitle lede="Print these for the reception and the treatment rooms. Clients scan with their phone camera: no app, no password.">Print QR codes</PageTitle>

      <nav aria-label="Branch" className="mb-6 flex flex-wrap gap-1 text-xs">
        {branches.map((b) => (
          <Link key={b.key} href={{ pathname: "/admin/qr", query: { branch: b.key, rooms: roomCount } }} className={cx("rounded-full px-3 py-1", branchParam === b.key ? "bg-olive text-milk" : "text-olive hover:bg-pastel/60")}>
            {b.label}
          </Link>
        ))}
      </nav>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="1 · Reception: sign-up QR">
          <p className="text-sm text-olive">New clients scan it, type their name and mobile number, and their membership wallet opens on their phone. They are tagged “joined via QR”{branch ? ` with ${BRANCH_LABELS[branch]} as their branch` : ""}.</p>
          <div className="mt-4 grid gap-5 md:grid-cols-[auto_minmax(0,1fr)] md:items-start">
            <div className="overflow-hidden rounded-sm border border-charcoal/15 shadow-sm [zoom:0.34] min-[400px]:[zoom:0.42]" style={{ width: "210mm" }} aria-label="Poster preview">
              <JoinPoster qrSvg={printQrSvg(joinUrl)} address={`${printableHost()}/join`} branch={branch} />
            </div>
            <div className="grid content-start gap-3">
              <a href={printJoin("poster")} target="_blank" rel="noopener" className={buttonClass("primary", "justify-start")}>
                Print A4 poster
              </a>
              <a href={printJoin("cards")} target="_blank" rel="noopener" className={buttonClass("secondary", "justify-start")}>
                Print 2 counter cards (A4, cut in half)
              </a>
              <a href={`/api/admin/qr?kind=join${branch ? `&branch=${branch}` : ""}`} className={buttonClass("secondary", "justify-start")}>
                Download the QR (SVG, for a print shop)
              </a>
              <div className="mt-2 grid gap-1.5 text-sm">
                <span className="text-xs uppercase tracking-[0.12em] text-olive">The QR opens</span>
                <Code>{joinUrl}</Code>
                <div className="flex flex-wrap gap-2">
                  <CopyButton value={joinUrl} label="Copy link" />
                  <a href={joinUrl} target="_blank" rel="noopener" className={buttonClass("ghost")}>
                    Try it
                  </a>
                </div>
                <p className="text-xs text-olive">Also good for Instagram bio, WhatsApp status and the booking confirmation message.</p>
              </div>
            </div>
          </div>
        </Card>

        <Card title="2 · Treatment rooms: check-in QR">
          <p className="text-sm text-olive">One card per room. Members scan it when they arrive; the scanner&apos;s “Waiting · checked in” list shows them with the room number. Not a member yet? The card tells them to ask the desk.</p>
          <form method="get" action="/admin/qr" className="mt-4 flex flex-wrap items-end gap-2 text-sm">
            <input type="hidden" name="branch" value={branchParam} />
            <label className="grid gap-1 text-xs uppercase tracking-[0.12em] text-olive">
              Rooms at {BRANCH_LABELS[roomBranch]}
              <input name="rooms" type="number" min={1} max={30} defaultValue={roomCount} className="w-24 rounded-sm border border-olive/60 bg-milk px-3 py-2 text-base text-charcoal" />
            </label>
            <button type="submit" className={buttonClass("secondary")}>
              Update
            </button>
          </form>
          <div className="mt-4 overflow-hidden rounded-sm border border-charcoal/15 shadow-sm" style={{ width: "210mm", zoom: 0.3 }} aria-label="Room cards preview">
            <RoomCards branch={roomBranch} rooms={rooms.slice(0, 4).map((room) => ({ room, qrSvg: printQrSvg(roomQrUrl(roomBranch, room, "qr")) }))} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={`/print/qr?kind=rooms&branch=${roomBranch}&rooms=1-${roomCount}&auto=1`} target="_blank" rel="noopener" className={buttonClass("primary")}>
              Print {roomCount} room card{roomCount === 1 ? "" : "s"} ({Math.ceil(roomCount / 4)} A4 sheet{Math.ceil(roomCount / 4) === 1 ? "" : "s"})
            </a>
          </div>
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-olive underline underline-offset-4">NFC tags: the link to write on each room&apos;s tag</summary>
            <p className="mt-2 text-xs text-olive">Use any NFC writer app (e.g. “NFC Tools”), choose “Write → URL”, and paste the room&apos;s link. Tapping the tag opens the member&apos;s wallet with the check-in ready.</p>
            <ul className="mt-2 grid gap-1">
              {rooms.map((room) => (
                <li key={room} className="flex flex-wrap items-center gap-2">
                  <span className="w-16 text-olive">Room {room}</span>
                  <Code className="text-xs">{roomQrUrl(roomBranch, room, "nfc")}</Code>
                </li>
              ))}
            </ul>
          </details>
        </Card>
      </div>
    </>
  );
}
