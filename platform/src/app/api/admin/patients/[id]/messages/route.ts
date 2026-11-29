import { requireStaff } from "@/lib/auth/session";
import { ok, parseJson, route, type IdContext } from "@/lib/http";
import { userContext } from "@/lib/security/context";
import { updatePatient } from "@/lib/services/patients";
import { messagePreferenceSchema } from "@/lib/validation";

/**
 * POST /api/admin/patients/:id/messages — body { doNotMessage }. Front desk and admins:
 * a client asks at the desk to stop (or restart) WhatsApp messages and announcements.
 */
export const POST = route<IdContext>(async (request, { params }) => {
  const staff = await requireStaff();
  const { id } = await params;
  const { doNotMessage } = await parseJson(request, messagePreferenceSchema);
  return ok(await updatePatient(id, { doNotMessage }, userContext(staff, request)));
});
