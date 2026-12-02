import type { MetadataRoute } from "next";

/** Web app manifest, served at /manifest.webmanifest. Makes the app installable on phones and desktops. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sportive Hub",
    short_name: "Sportive Hub",
    description: "Your Sportive Hub membership: points, stamp card and rewards.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#F0ECE3",
    theme_color: "#595641",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My wallet", url: "/portal/wallet", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Front-desk scanner", url: "/admin/scanner", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
