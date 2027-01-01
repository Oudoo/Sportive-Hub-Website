import { createHmac } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { hashPassword, isUnusablePasswordHash, verifyPassword } from "@/lib/auth/password";
import { signPurposeToken, verifyPurposeToken } from "@/lib/auth/token";
import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { patientPayload } from "@/lib/integrations/serializers";
import { emitEvent } from "@/lib/integrations/webhooks";
import { scheduleWalletRefresh } from "@/lib/wallet/refresh";
import { applyReferral, getSettings, recordPoints } from "@/lib/loyalty";
import { generateMemberCode } from "@/lib/member";
import { generateReferralCode } from "@/lib/referral";
import { audit } from "@/lib/security/audit";
import type { ActionContext } from "@/lib/security/context";
import { safeUserSelect, type SafeUser } from "@/lib/serialize";
import { unusablePasswordHash } from "@/lib/services/auth";
import { expireGoogleWalletObject } from "@/lib/wallet/google";
import { optionalPhoneOr422, phoneOr422 } from "@/lib/services/phone";
import type { JoinInput, ProfileUpdateInput } from "@/lib/validation";

/** A wallet link stays valid for a year; "sign out everywhere" or a password change cancels it. */
const MEMBER_LINK_SECONDS = 365 * 24 * 60 * 60;

/**
 * Passwordless membership: name + mobile number, as on a counter QR, the pain map or
 * the website. The member is signed in straight away and gets a wallet link to keep.
 *
 * A number that already belongs to a member is refused rather than reused: otherwise
 * anyone who knows a phone number could open that member's wallet.
 */
export async function joinMember(input: JoinInput, ctx: ActionContext): Promise<{ user: SafeUser; link: string }> {
  const phone = phoneOr422(input.phone, { mobile: true });

  const [settings, byPhone, byEmail] = await Promise.all([
    getSettings(),
    prisma.user.findFirst({ where: { phone, role: "PATIENT" }, select: { id: true } }),
    input.email ? prisma.user.findUnique({ where: { email: input.email }, select: { id: true } }) : null,
  ]);
  if (byPhone) {
    throw new HttpError(409, "This number is already a member. Ask the front desk to send your wallet link on WhatsApp. · الرقم ده مسجل عندنا بالفعل، اطلب لينك المحفظة من الاستقبال.", [
      { path: "phone", message: "Already a member · مسجل بالفعل" },
    ]);
  }
  if (byEmail) throw new HttpError(409, "This email is already registered. Sign in instead.", [{ path: "email", message: "Already registered" }]);

  const passwordHash = await unusablePasswordHash();
  const source = input.source ?? "join";

  let user: SafeUser | undefined;
  for (let attempt = 1; !user; attempt++) {
    try {
      user = await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email: input.email ?? null,
            passwordHash,
            fullName: input.fullName,
            phone,
            role: "PATIENT",
            joinedVia: source,
            // The join form says "By proceeding, you agree to Sportive Hub's house rules". Integrations don't show it.
            houseRulesAcceptedAt: source === "api" ? null : new Date(),
            memberCode: generateMemberCode(),
            referralCode: generateReferralCode(),
            focusArea: input.focusArea ?? null,
            preferredBranch: input.preferredBranch ?? null,
            lastLoginAt: new Date(),
          },
          select: { id: true },
        });
        if (input.referralCode) await applyReferral(tx, { newUserId: created.id, code: input.referralCode, settings });
        if (source === "painmap" && settings.painMapPoints > 0) {
          await recordPoints(tx, { userId: created.id, points: settings.painMapPoints, reason: "PAIN_MAP_BONUS", note: "Movement starter bonus from the pain map" });
        }
        return tx.user.findUniqueOrThrow({ where: { id: created.id }, select: safeUserSelect });
      });
    } catch (error) {
      const collision = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && /memberCode|referralCode/.test(JSON.stringify(error.meta ?? {}));
      if (collision && attempt < 3) continue;
      throw error;
    }
  }

  await audit({ action: "member.joined", actor: { type: "USER", id: user.id }, request: ctx.request, meta: { source, referred: !!input.referralCode, focusArea: input.focusArea } });
  await emitEvent("patient.created", { patient: patientPayload(user, settings), source });
  if (user.referredById && user.referralQualifiedAt) scheduleWalletRefresh(user.referredById);
  const link = await memberLinkFor(user);
  return { user, link };
}

/** The wallet link: opens the member's portal without a password. Bound to the session version. */
export async function memberLinkFor(user: Pick<SafeUser, "id" | "sessionVersion">): Promise<string> {
  const token = await signPurposeToken({ purpose: "member", sub: user.id, sv: user.sessionVersion }, MEMBER_LINK_SECONDS);
  return new URL(`/m/${token}`, getEnv().APP_URL).toString();
}

/** Staff creating a wallet link for a member (to send on WhatsApp). */
export async function createMemberLink(userId: string, ctx: ActionContext): Promise<{ url: string }> {
  const user = await prisma.user.findFirst({ where: { id: userId, role: "PATIENT" }, select: { id: true, isActive: true, sessionVersion: true } });
  if (!user) throw new HttpError(404, "Patient not found");
  if (!user.isActive) throw new HttpError(409, "Reactivate the account before sending a link");
  const url = await memberLinkFor(user);
  await audit({ action: "member.link_created", actor: ctx.actor, target: { type: "user", id: userId }, request: ctx.request });
  return { url };
}

/** The name an erased member's record keeps, so totals and history still add up. */
export const ERASED_NAME = "Erased member";

/**
 * What an erased member leaves behind (in ErasedIdentity) so an automatic re-import cannot
 * bring them back: a keyed hash of their external id or email, which says nothing on its own.
 */
export function erasedMarker(value: string): string {
  return "erased:" + createHmac("sha256", getEnv().AUTH_SECRET).update(value.trim().toLowerCase()).digest("hex").slice(0, 48);
}

/**
 * Erases a member at their request (see /privacy): removes their name, number, email, notes
 * and device details, closes the account, cancels unused vouchers and coupons, invalidates
 * every wallet link and sign-in, withdraws webhook payloads that mention them, closes their
 * Google Wallet pass and tells connected systems (patient.erased). Visits, points and payments
 * stay as anonymous rows so the clinic's totals still add up. `confirm` must be the member
 * code, so a slip of the mouse cannot erase someone.
 */
export async function eraseMember(userId: string, confirm: string, ctx: ActionContext): Promise<{ memberCode: string }> {
  const user = await prisma.user.findFirst({
    where: { id: userId, role: "PATIENT" },
    select: { id: true, memberCode: true, email: true, externalSource: true, externalId: true, googleWalletObjectId: true },
  });
  if (!user) throw new HttpError(404, "Patient not found");
  if (confirm.trim().toUpperCase() !== user.memberCode) {
    throw new HttpError(422, "Validation failed", [{ path: "confirm", message: `Type ${user.memberCode} to confirm` }]);
  }
  const markers = [
    ...(user.externalSource && user.externalId ? [erasedMarker(`${user.externalSource}:${user.externalId}`)] : []),
    ...(user.email ? [erasedMarker(`email:${user.email}`)] : []),
  ];
  const passwordHash = await unusablePasswordHash();
  const mention = `%"${user.id}"%`;
  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        fullName: ERASED_NAME,
        email: null,
        phone: null,
        passwordHash,
        isActive: false,
        focusArea: null,
        preferredBranch: null,
        externalSource: null,
        externalId: null,
        referralCode: null,
        googleWalletObjectId: null,
        totpSecret: null,
        totpEnabledAt: null,
        lockedUntil: null,
        failedLogins: 0,
        doNotMessage: true,
        doNotMessageAt: now,
        sessionVersion: { increment: 1 },
      },
    }),
    prisma.erasedIdentity.createMany({ data: markers.map((marker) => ({ marker })), skipDuplicates: true }),
    prisma.recoveryCode.deleteMany({ where: { userId: user.id } }),
    prisma.pushSubscription.deleteMany({ where: { userId: user.id } }),
    prisma.session.updateMany({ where: { patientId: user.id }, data: { title: null, notes: null, externalSource: null, externalId: null } }),
    prisma.coursePack.updateMany({ where: { userId: user.id }, data: { notes: null } }),
    // Signed consents keep their date and decision (the clinic's record) but lose the name and health notes.
    prisma.consent.updateMany({ where: { userId: user.id }, data: { signedName: ERASED_NAME, healthNotes: null, reviewNote: null } }),
    prisma.loyaltyTransaction.updateMany({ where: { userId: user.id }, data: { note: null } }),
    prisma.redemption.updateMany({ where: { userId: user.id }, data: { note: null } }),
    prisma.redemption.updateMany({ where: { userId: user.id, status: "PENDING" }, data: { status: "CANCELLED" } }),
    prisma.partnerClaim.updateMany({ where: { userId: user.id, status: "ACTIVE" }, data: { status: "CANCELLED" } }),
    prisma.checkIn.updateMany({ where: { userId: user.id, status: "PENDING" }, data: { status: "DISMISSED", resolvedAt: now } }),
    // Their own actions, and sign-in attempts on their account, without IP, device or details.
    prisma.auditLog.updateMany({ where: { actorId: user.id }, data: { ip: null, userAgent: null, meta: Prisma.DbNull } }),
    prisma.auditLog.updateMany({ where: { actorId: null, targetType: "user", targetId: user.id }, data: { ip: null, userAgent: null } }),
    // Webhook payloads that carried their details: withdrawn, and never retried.
    prisma.$executeRaw`UPDATE \`WebhookDelivery\`
      SET \`lastError\` = IF(\`status\` = 'PENDING', 'Not sent: the member was erased', \`lastError\`),
          \`status\` = IF(\`status\` = 'PENDING', 'FAILED', \`status\`),
          \`responseBody\` = NULL,
          \`payload\` = JSON_OBJECT('event', \`event\`, 'erased', true)
      WHERE CONVERT(\`payload\` USING utf8mb4) COLLATE utf8mb4_unicode_ci LIKE CONVERT(${mention} USING utf8mb4) COLLATE utf8mb4_unicode_ci`,
  ]);
  await audit({ action: "member.erased", actor: ctx.actor, target: { type: "user", id: user.id }, request: ctx.request });
  if (user.googleWalletObjectId) await expireGoogleWalletObject(user.googleWalletObjectId);
  // Connected systems delete their copy; their own id is the only identifying thing sent.
  await emitEvent("patient.erased", { patient: { id: user.id, memberCode: user.memberCode, externalSource: user.externalSource, externalId: user.externalId }, erasedAt: now.toISOString() });
  return { memberCode: user.memberCode };
}

/** The member a wallet link belongs to, if it is still valid. */
export async function resolveMemberLink(token: string): Promise<SafeUser | null> {
  const claims = await verifyPurposeToken(token, "member");
  if (!claims) return null;
  const user = await prisma.user.findUnique({ where: { id: claims.sub }, select: safeUserSelect });
  if (!user || !user.isActive || user.sessionVersion !== claims.sv || user.role !== "PATIENT") return null;
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return user;
}

/** True for accounts that cannot sign in with a password yet (phone-only members, staff awaiting an invitation). */
export async function isPasswordless(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  return !!user && isUnusablePasswordHash(user.passwordHash);
}

/** A passwordless member adding an email and password, so they can also sign in the usual way. */
export async function setMemberPassword(userId: string, input: { email: string; password: string }, ctx: ActionContext): Promise<{ sessionVersion: number }> {
  if (!(await isPasswordless(userId))) throw new HttpError(409, "This account already has a password. Change it from the account page instead.");
  const other = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (other && other.id !== userId) throw new HttpError(409, "That email is already in use", [{ path: "email", message: "Already in use" }]);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { email: input.email, passwordHash: await hashPassword(input.password), sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  await audit({ action: "auth.password_changed", actor: { type: "USER", id: userId }, request: ctx.request, meta: { first: true } });
  return updated;
}

/** Name, phone, email and preferred branch, from the account page. */
export async function updateProfile(userId: string, input: ProfileUpdateInput, ctx: ActionContext): Promise<SafeUser> {
  const phone = optionalPhoneOr422(input.phone);
  if (input.email) {
    const other = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (other && other.id !== userId) throw new HttpError(409, "That email is already in use", [{ path: "email", message: "Already in use" }]);
  }
  const user = await prisma.user.update({
    where: { id: userId },
    data: { ...input, ...(phone !== undefined ? { phone } : {}), ...(input.doNotMessage !== undefined ? { doNotMessageAt: input.doNotMessage ? new Date() : null } : {}) },
    select: safeUserSelect,
  });
  await audit({ action: "patient.updated", actor: { type: "USER", id: userId }, request: ctx.request, meta: { fields: Object.keys(input), self: true } });
  if (user.googleWalletObjectId && input.fullName !== undefined) scheduleWalletRefresh(user.id);
  return user;
}

/** Whether the account can sign in with a password at all (joined with a phone only = no). */
export async function hasUsablePassword(userId: string, candidate: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  return !!user && (await verifyPassword(candidate, user.passwordHash));
}
