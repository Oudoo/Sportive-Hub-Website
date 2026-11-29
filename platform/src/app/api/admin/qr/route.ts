import { requireStaff } from "@/lib/auth/session";
import { HttpError, route } from "@/lib/http";
import { isBranch, joinQrUrl, qrSvgFile, roomQrUrl } from "@/lib/qr";

/**
 * GET /api/admin/qr?kind=join&branch=SHEIKH_ZAYED          → the reception QR as an SVG file
 * GET /api/admin/qr?kind=room&branch=SHEIKH_ZAYED&room=3   → a room check-in QR (via=qr; via=nfc gives the tag URL)
 * Vector files for a print shop or Canva; staff only.
 */
export const GET = route(async (request) => {
  await requireStaff();
  const params = request.nextUrl.searchParams;
  const branchRaw = params.get("branch");
  const branch = isBranch(branchRaw) ? branchRaw : null;
  let url: string;
  let name: string;
  if (params.get("kind") === "room") {
    const room = Number(params.get("room"));
    if (!branch || !Number.isInteger(room) || room < 1 || room > 30) throw new HttpError(422, "Give a branch and a room number between 1 and 30");
    url = roomQrUrl(branch, room, params.get("via") === "nfc" ? "nfc" : "qr");
    name = `sportive-hub-room-${room}-${branch.toLowerCase()}`;
  } else {
    url = joinQrUrl(branch);
    name = `sportive-hub-join${branch ? `-${branch.toLowerCase()}` : ""}`;
  }
  return new Response(qrSvgFile(url), {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.svg"`,
      "Cache-Control": "no-store",
      "X-QR-Target": url,
    },
  });
});
