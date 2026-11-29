import qrcode from "qrcode-generator";
import { getEnv } from "@/lib/env";
import { BRANCH_LABELS } from "@/lib/format";

export type Branch = keyof typeof BRANCH_LABELS;

/**
 * Any text as an inline QR SVG (no network, works offline once the page is cached).
 * `level` Q survives a crease, a reflection or a smudge on a printed poster.
 */
export function qrSvg(text: string, cellSize = 5, level: "L" | "M" | "Q" | "H" = "M", margin = 0): string {
  const qr = qrcode(0, level);
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize, margin, scalable: true });
}

/**
 * A QR for paper: level Q, with the 4-module white quiet zone the QR standard asks for drawn
 * inside the code, so it scans at an angle, under glare and whatever the card padding is.
 */
export function printQrSvg(text: string): string {
  return qrSvg(text, 8, "Q", 4 * 8); // the library counts the margin in pixels: 4 modules of 8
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
  return typeof value === "string" && Object.hasOwn(BRANCH_LABELS, value);
}

/**
 * Client-facing base for printed and scanned links. The app lives on admin.sportive-hub.com,
 * which reads oddly on a poster and in a camera preview, so production links use the public
 * website, which forwards /join and /checkin to the app (public_html/.htaccess). Anywhere
 * else (local, staging) the links point at the app itself.
 */
const SHORT_LINK_BASES: Record<string, string> = { "admin.sportive-hub.com": "https://sportive-hub.com" };

export function linkBase(): string {
  const app = new URL(getEnv().APP_URL);
  return SHORT_LINK_BASES[app.host] ?? app.origin;
}

/** What the reception QR opens: the passwordless sign-up, tagged so the CRM knows it came from the counter. */
export function joinQrUrl(branch?: Branch | null): string {
  const url = new URL("/join", linkBase());
  url.searchParams.set("source", "qr");
  if (branch) url.searchParams.set("branch", branch);
  return url.toString();
}

/**
 * What a room's QR or NFC tag opens: /checkin, which forwards to the member's wallet with a
 * one-tap check-in for that room (see src/app/checkin/route.ts).
 */
export function roomQrUrl(branch: Branch, room: number, via: "qr" | "nfc" = "qr"): string {
  const url = new URL("/checkin", linkBase());
  url.searchParams.set("branch", branch);
  url.searchParams.set("room", String(room));
  url.searchParams.set("via", via);
  return url.toString();
}

/** The wallet address a room link forwards to. */
export function walletCheckInPath(branch: Branch, room: number | null, via: "qr" | "nfc" | null): string {
  const params = new URLSearchParams({ checkin: branch });
  if (room) params.set("room", String(room));
  if (via) params.set("via", via);
  return `/portal/wallet?${params.toString()}`;
}

/** The address printed under a QR, for people whose camera will not scan. */
export function printableHost(): string {
  return new URL(linkBase()).host;
}
