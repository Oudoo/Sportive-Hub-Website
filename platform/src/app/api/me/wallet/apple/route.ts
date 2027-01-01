import { requireUser } from "@/lib/auth/session";
import { HttpError, route } from "@/lib/http";
import { audit } from "@/lib/security/audit";
import { buildApplePass, isAppleWalletConfigured } from "@/lib/wallet/apple";

/**
 * GET /api/me/wallet/apple — this member's card as an Apple Wallet pass (.pkpass).
 * Safari on an iPhone opens it straight into "Add to Apple Wallet". 404 until the clinic
 * adds its Pass Type ID certificate (see src/lib/wallet/apple.ts).
 */
export const GET = route(async (request) => {
  const user = await requireUser();
  if (!isAppleWalletConfigured()) throw new HttpError(404, "Apple Wallet is not set up yet");
  const pass = buildApplePass({ fullName: user.fullName, memberCode: user.memberCode });
  await audit({ action: "member.apple_pass_issued", actor: { type: "USER", id: user.id }, request });
  return new Response(new Uint8Array(pass), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.apple.pkpass",
      "Content-Disposition": 'attachment; filename="sportive-hub-card.pkpass"',
      "Cache-Control": "no-store",
    },
  });
});
