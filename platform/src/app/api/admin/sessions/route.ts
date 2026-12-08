import { requireStaff } from "@/lib/auth/session";
import { canSeePayments } from "@/lib/serialize";
import { ok, parseJson, parseQuery, route } from "@/lib/http";
import { userContext } from "@/lib/security/context";
import { createSession, listSessions, paymentFieldsRemoved, withoutPayment } from "@/lib/services/sessions";
import { sessionCreateSchema, sessionsQuerySchema } from "@/lib/validation";

/** GET /api/admin/sessions?status=&patientId=&upcoming=1&from=&to=&page=&perPage= */
export const GET = route(async (request) => {
  const viewer = await requireStaff({ doctors: true });
  const query = parseQuery(request.nextUrl, sessionsQuerySchema);
  if (canSeePayments(viewer.role)) return ok(await listSessions(query));
  const list = await listSessions({ ...query, unpaid: undefined });
  return ok({ ...list, items: list.items.map(withoutPayment) });
});

/**
 * POST /api/admin/sessions
 * Body: { patientId, type, branch?, title?, startsAt, durationMinutes?, practitioner?, notes?, isComplimentary?, status? }
 */
export const POST = route(async (request) => {
  const staff = await requireStaff({ doctors: true });
  const input = await parseJson(request, sessionCreateSchema);
  if (canSeePayments(staff.role)) return ok(await createSession(input, userContext(staff, request)), { status: 201 });
  return ok(withoutPayment(await createSession(paymentFieldsRemoved(input), userContext(staff, request))), { status: 201 });
});
