import { requireUser } from "@/lib/auth/session";
import { ok, parseJson, route } from "@/lib/http";
import { userContext } from "@/lib/security/context";
import { latestConsent, signConsent } from "@/lib/services/consents";
import { consentSignSchema } from "@/lib/validation";

/** GET /api/me/consent — the member's latest treatment consent and the clinic's decision (null if not signed). */
export const GET = route(async () => {
  const user = await requireUser();
  return ok({ consent: await latestConsent(user.id) });
});

/** POST /api/me/consent — Body: { signedName, healthNotes?, agree: true }. Signs the consent; the clinic reviews it. */
export const POST = route(async (request) => {
  const user = await requireUser();
  const input = await parseJson(request, consentSignSchema);
  return ok({ consent: await signConsent(user, input, userContext(user, request)) }, { status: 201 });
});
