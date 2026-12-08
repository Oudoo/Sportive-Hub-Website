import { requireAdmin, requireStaff } from "@/lib/auth/session";
import { ok, parseJson, route, type IdContext } from "@/lib/http";
import { userContext } from "@/lib/security/context";
import { canSeePayments } from "@/lib/serialize";
import { latestConsent } from "@/lib/services/consents";
import { getPatient, getPatientClinical, updatePatient } from "@/lib/services/patients";
import { patientUpdateSchema } from "@/lib/validation";

/** GET /api/admin/patients/:id — profile, referrer, referrals, sessions, vouchers, points history, security state. */
export const GET = route<IdContext>(async (_request, { params }) => {
  const viewer = await requireStaff({ doctors: true });
  const { id } = await params;
  if (canSeePayments(viewer.role)) return ok(await getPatient(id));
  // Doctors get the clinical record only: no payments, packs, vouchers or points.
  const patient = await getPatientClinical(id);
  return ok({ ...patient, consent: await latestConsent(id) });
});

/** PATCH /api/admin/patients/:id — Body: { fullName?, phone?, isActive?, externalSource?, externalId? } */
export const PATCH = route<IdContext>(async (request, { params }) => {
  const admin = await requireAdmin();
  const { id } = await params;
  const input = await parseJson(request, patientUpdateSchema);
  return ok(await updatePatient(id, input, userContext(admin, request)));
});
