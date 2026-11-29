import type { Metadata } from "next";
import Link from "next/link";
import { JoinCards, JoinPoster, RoomCards } from "@/components/qr/Posters";
import { AutoPrint, PrintButton } from "@/components/qr/PrintControls";
import { requireStaffPage } from "@/lib/auth/page";
import { isBranch, joinQrUrl, printableHost, qrSvg, roomQrUrl } from "@/lib/qr";

export const metadata: Metadata = { title: "Print QR codes" };

type Params = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Parses "1-6" or "1,2,5" into room numbers (1–30). */
function parseRooms(raw: string | undefined): number[] {
  const rooms = new Set<number>();
  for (const part of (raw ?? "1-4").split(",")) {
    const [a, b] = part.split("-").map((n) => Number(n.trim()));
    if (!Number.isInteger(a)) continue;
    const end = Number.isInteger(b) ? b : a;
    for (let n = Math.max(1, Math.min(a, end)); n <= Math.min(30, Math.max(a, end)); n++) rooms.add(n);
  }
  return [...rooms].sort((x, y) => x - y).slice(0, 30);
}

/**
 * /print/qr?kind=join&layout=poster|cards&branch=SHEIKH_ZAYED&auto=1
 * /print/qr?kind=rooms&branch=SHEIKH_ZAYED&rooms=1-6&auto=1
 * Print-ready A4 sheets, outside the admin frame so nothing but the posters prints.
 */
export default async function PrintQrPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireStaffPage("/admin/qr");
  const params = await searchParams;
  const kind = one(params.kind) === "rooms" ? "rooms" : "join";
  const layout = one(params.layout) === "cards" ? "cards" : "poster";
  const branchRaw = one(params.branch);
  const branch = isBranch(branchRaw) ? branchRaw : null;
  const auto = one(params.auto) === "1";
  const address = `${printableHost()}/join`;

  return (
    <div className="print-root">
      <style>{`
        @page { size: A4 portrait; margin: 0; }
        html, body { background: #d9d4c8 !important; }
        .print-root .sheet { margin: 12px auto; box-shadow: 0 8px 30px rgba(0,0,0,.18); }
        @media print {
          html, body { background: #ffffff !important; }
          .print-root .sheet { margin: 0; box-shadow: none; break-after: page; page-break-after: always; }
          .print-root .sheet:last-child { break-after: auto; page-break-after: auto; }
          .print-toolbar { display: none !important; }
        }
      `}</style>
      <div className="print-toolbar sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 bg-milk/95 px-4 py-3 shadow">
        <Link href="/admin/qr" className="text-sm text-olive underline underline-offset-4">
          ← Back to QR codes
        </Link>
        <div className="flex items-center gap-3 text-sm text-olive">
          <span className="hidden sm:inline">A4, no margins. In the print dialog choose “Background graphics” on.</span>
          <PrintButton />
        </div>
      </div>

      {kind === "join" && layout === "poster" && <JoinPoster qrSvg={qrSvg(joinQrUrl(branch), 8, "Q")} address={address} branch={branch} />}
      {kind === "join" && layout === "cards" && <JoinCards qrSvg={qrSvg(joinQrUrl(branch), 8, "Q")} address={address} branch={branch} />}
      {kind === "rooms" && <RoomCards branch={branch ?? "SHEIKH_ZAYED"} rooms={parseRooms(one(params.rooms)).map((room) => ({ room, qrSvg: qrSvg(roomQrUrl(branch ?? "SHEIKH_ZAYED", room, "qr"), 8, "Q") }))} />}
      {auto && <AutoPrint />}
    </div>
  );
}
