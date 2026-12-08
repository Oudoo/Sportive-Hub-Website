import { requireStaff } from "@/lib/auth/session";
import { ok, parseJson, route, type IdContext } from "@/lib/http";
import { userContext } from "@/lib/security/context";
import { recordDeskConsent } from "@/lib/services/consents";
import { consentRecordSchema } from "@/lib/validation";

/**
 * POST /api/admin/patients/{id}/consent — Body: { signedName, healthNotes? }. Records a paper consent
 * signed at the clinic. Recorded by a doctor or an admin it is approved at once; by the front desk it
 * waits for a doctor's review.
 */
export const POST = route<IdContext>(async (request, { params }) => {
  const staff = await requireStaff({ doctors: true });
  const { id } = await params;
  const input = await parseJson(request, consentRecordSchema);
  return ok({ consent: await recordDeskConsent(id, input, staff, userContext(staff, request)) }, { status: 201 });
});
