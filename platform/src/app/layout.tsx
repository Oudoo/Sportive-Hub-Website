import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { PwaRegister } from "@/components/pwa/PwaRegister";
import "./globals.css";

const DESCRIPTION = "Sportive Hub · Movement Lab. Your membership wallet: points, stamp card and rewards.";

/** The public address, so link previews (WhatsApp, iMessage) can fetch the brand card. */
function siteUrl(): URL {
  try {
    return new URL(process.env.APP_URL ?? "https://admin.sportive-hub.com");
  } catch {
    return new URL("https://admin.sportive-hub.com");
  }
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: "Sportive Hub", template: "%s · Sportive Hub" },
  description: DESCRIPTION,
  // Shared links show the brand card, whichever page the link points to.
  openGraph: {
    type: "website",
    siteName: "Sportive Hub",
    title: "Sportive Hub · Movement Lab",
    description: DESCRIPTION,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Sportive Hub, Movement Lab" }],
  },
  twitter: { card: "summary_large_image", title: "Sportive Hub · Movement Lab", description: DESCRIPTION, images: ["/og.png"] },
  // Internal app: keep it out of search engines.
  robots: { index: false, follow: false },
  // Installable app: the manifest comes from src/app/manifest.ts; these cover iOS.
  appleWebApp: { capable: true, title: "Sportive Hub", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#595641",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Every page is rendered per request so the Content-Security-Policy nonce from
  // proxy.ts can be applied to the scripts of that exact response.
  await connection();

  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col font-sans">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
