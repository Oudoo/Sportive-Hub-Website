import { redirect } from "next/navigation";
import { getSessionUser, homeFor } from "@/lib/auth/session";
import { isTeam, type SafeUser } from "@/lib/serialize";

/**
 * Page-level guards. Route handlers throw HttpErrors; pages redirect instead.
 * proxy.ts already keeps patients out of /admin; these re-check against the database
 * and keep the admin-only pages away from staff accounts.
 */

/** Doctors only reach the pages that opt in with `{ doctors: true }` (patients and sessions). */
export async function requireStaffPage(next = "/admin/scanner", options: { doctors?: boolean } = {}): Promise<SafeUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!isTeam(user.role)) redirect("/portal/wallet");
  if (user.role === "DOCTOR" && !options.doctors) redirect(homeFor(user));
  return user;
}

export async function requireAdminPage(next = "/admin"): Promise<SafeUser> {
  const user = await requireStaffPage(next, { doctors: true });
  if (user.role !== "ADMIN") redirect(homeFor(user));
  return user;
}
