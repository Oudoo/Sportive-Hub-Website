import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { PwaRegister } from "@/components/pwa/PwaRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Sportive Hub", template: "%s · Sportive Hub" },
  description: "Sportive Hub patient portal and admin dashboard.",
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
