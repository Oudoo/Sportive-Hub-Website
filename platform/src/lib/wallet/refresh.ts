import { after } from "next/server";
import { isGoogleWalletConfigured } from "./google";

/**
 * Schedule only after the database transaction commits. Read the latest balance
 * when the job runs and keep a campaign from launching hundreds of calls at once.
 */
export function scheduleWalletRefresh(userIds: string | string[]): void {
  if (!isGoogleWalletConfigured()) return;
  const ids = [...new Set(typeof userIds === "string" ? [userIds] : userIds)];
  if (!ids.length) return;
  const refresh = async () => {
    const { refreshGoogleWallet } = await import("@/lib/services/wallet");
    for (let i = 0; i < ids.length; i += 4) {
      const results = await Promise.allSettled(ids.slice(i, i + 4).map(refreshGoogleWallet));
      if (results.some((result) => result.status === "rejected")) {
        console.error("[wallet] Could not load a Google Wallet update");
      }
    }
  };
  try {
    after(refresh);
  } catch {
    // A script can use the same services without a Next.js request context.
    void refresh().catch(() => console.error("[wallet] Google Wallet refresh failed"));
  }
}
