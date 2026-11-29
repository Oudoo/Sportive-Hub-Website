import { requireAdmin } from "@/lib/auth/session";
import { ok, parseJson, route, type IdContext } from "@/lib/http";
import { userContext } from "@/lib/security/context";
import { eraseMember } from "@/lib/services/members";
import { eraseMemberSchema } from "@/lib/validation";

/**
 * POST /api/admin/patients/:id/erase — body { confirm: "<member code>" }. Admins only.
 * A member's request to delete their data (see /privacy): anonymises the account for good.
 */
export const POST = route<IdContext>(async (request, { params }) => {
  const admin = await requireAdmin();
  const { id } = await params;
  const { confirm } = await parseJson(request, eraseMemberSchema);
  return ok(await eraseMember(id, confirm, userContext(admin, request)));
});
