import qrcode from "qrcode-generator";
import { getEnv } from "@/lib/env";
import { BRANCH_LABELS } from "@/lib/format";

export type Branch = keyof typeof BRANCH_LABELS;

/**
 * Any text as an inline QR SVG (no network, works offline once the page is cached).
 * `level` Q survives a crease, a reflection or a smudge on a printed poster.
 */
export function qrSvg(text: string, cellSize = 5, level: "L" | "M" | "Q" | "H" = "M"): string {
  const qr = qrcode(0, level);
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize, margin: 0, scalable: true });
}

/** A standalone SVG file of a QR (white quiet zone included), for print shops and Canva. */
export function qrSvgFile(text: string): string {
  const qr = qrcode(0, "Q");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const quiet = 4;
  const size = count + quiet * 2;
  let path = "";
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="1024" height="1024" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#ffffff"/><path d="${path}" fill="#282828"/></svg>\n`;
}

export function isBranch(value: unknown): value is Branch {
  return typeof value === "string" && value in BRANCH_LABELS;
}

/** What the reception QR opens: the passwordless sign-up, tagged so the CRM knows it came from the counter. */
export function joinQrUrl(branch?: Branch | null): string {
  const url = new URL("/join", getEnv().APP_URL);
  url.searchParams.set("source", "qr");
  if (branch) url.searchParams.set("branch", branch);
  return url.toString();
}

/** What a room's QR or NFC tag opens: the member's wallet with a one-tap check-in for that room. */
export function roomQrUrl(branch: Branch, room: number, via: "qr" | "nfc" = "qr"): string {
  const url = new URL("/portal/wallet", getEnv().APP_URL);
  url.searchParams.set("checkin", branch);
  url.searchParams.set("room", String(room));
  url.searchParams.set("via", via);
  return url.toString();
}

/** The address printed under a QR, for people whose camera will not scan. */
export function printableHost(): string {
  return new URL(getEnv().APP_URL).host;
}
