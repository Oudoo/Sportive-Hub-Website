import { requireStaff } from "@/lib/auth/session";
import { ok, route } from "@/lib/http";
import { listConsents } from "@/lib/services/consents";

/** GET /api/admin/consents?status=PENDING|APPROVED|DECLINED|ALL — the review queue (PENDING by default). */
export const GET = route(async (request) => {
  await requireStaff({ doctors: true });
  const raw = request.nextUrl.searchParams.get("status");
  const status = raw === "APPROVED" || raw === "DECLINED" || raw === "ALL" ? raw : "PENDING";
  return ok({ items: await listConsents(status) });
});
