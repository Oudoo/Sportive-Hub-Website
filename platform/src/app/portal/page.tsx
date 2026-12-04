import { redirect } from "next/navigation";

/** The member portal opens on the wallet: it holds the card, points, stamps and rewards. */
export default function PortalPage() {
  redirect("/portal/wallet");
}
