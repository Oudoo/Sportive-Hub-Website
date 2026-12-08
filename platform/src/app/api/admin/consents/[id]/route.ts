import { requireStaff } from "@/lib/auth/session";
import { ok, parseJson, route, type IdContext } from "@/lib/http";
import { userContext } from "@/lib/security/context";
import { reviewConsent } from "@/lib/services/consents";
import { consentReviewSchema } from "@/lib/validation";

/** POST /api/admin/consents/{id} — Body: { decision: "APPROVED" | "DECLINED", note? }. Doctors and admins only. */
export const POST = route<IdContext>(async (request, { params }) => {
  const staff = await requireStaff({ doctors: true });
  const { id } = await params;
  const input = await parseJson(request, consentReviewSchema);
  return ok({ consent: await reviewConsent(id, input, staff, userContext(staff, request)) });
});
