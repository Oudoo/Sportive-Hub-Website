import { isBranch, walletCheckInPath } from "@/lib/qr";

/**
 * GET /checkin?branch=SHEIKH_ZAYED&room=3&via=qr — what a room's QR card or NFC tag opens
 * (via the public website's short link). Forwards to the wallet with the check-in ready;
 * a phone that is not signed in is sent on to the sign-in page, which explains what to do.
 * The Location is relative, so the browser stays on whichever host it came in on.
 */
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const branch = params.get("branch");
  const room = Number(params.get("room"));
  const via = params.get("via");
  const target = isBranch(branch)
    ? walletCheckInPath(branch, Number.isInteger(room) && room > 0 && room <= 99 ? room : null, via === "nfc" ? "nfc" : via === "qr" ? "qr" : null)
    : "/portal/wallet";
  return new Response(null, { status: 307, headers: { Location: target, "Cache-Control": "no-store" } });
}
