import type { ConsentStatus } from "@/generated/prisma/client";
import { CONSENT_VERSION } from "@/lib/consent";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { audit } from "@/lib/security/audit";
import type { ActionContext } from "@/lib/security/context";
import type { SafeUser } from "@/lib/serialize";
import { pushToUser } from "@/lib/services/push";
import type { ConsentRecordInput, ConsentReviewInput, ConsentSignInput } from "@/lib/validation";

/**
 * Treatment consent: the member signs in their wallet (or on paper at the desk), a doctor or an
 * admin reviews it, and the member sees the decision in their wallet and gets a notification.
 * Each signature is its own row; the latest one is the one that counts.
 */

const consentSelect = {
  id: true,
  version: true,
  signedName: true,
  method: true,
  signedAt: true,
  healthNotes: true,
  status: true,
  reviewedAt: true,
  reviewNote: true,
  reviewedBy: { select: { fullName: true } },
} as const;

export type ConsentView = {
  id: string;
  version: string;
  signedName: string;
  method: "ONLINE" | "DESK";
  signedAt: Date;
  healthNotes: string | null;
  status: ConsentStatus;
  reviewedAt: Date | null;
  reviewNote: string | null;
  reviewedBy: { fullName: string } | null;
};

/** Who may approve or send back a consent: the clinicians and the admins, not the front desk. */
export function canReviewConsent(role: SafeUser["role"]): boolean {
  return role === "ADMIN" || role === "DOCTOR";
}

export async function latestConsent(userId: string): Promise<ConsentView | null> {
  return prisma.consent.findFirst({ where: { userId }, orderBy: { signedAt: "desc" }, select: consentSelect });
}

/** The member signs in their wallet. Signing again replaces a declined (or older) consent. */
export async function signConsent(user: SafeUser, input: ConsentSignInput, ctx: ActionContext): Promise<ConsentView> {
  if (user.role !== "PATIENT") throw new HttpError(403, "Only members sign the treatment consent");
  const current = await latestConsent(user.id);
  if (current && current.version === CONSENT_VERSION && current.status !== "DECLINED") {
    throw new HttpError(409, current.status === "APPROVED" ? "Your consent is already approved" : "Your consent is already signed and waiting for the clinic's review");
  }
  const now = new Date();
  const [consent] = await prisma.$transaction([
    prisma.consent.create({
      data: { userId: user.id, version: CONSENT_VERSION, signedName: input.signedName, healthNotes: input.healthNotes ?? null, method: "ONLINE", signedAt: now },
      select: consentSelect,
    }),
    prisma.user.update({ where: { id: user.id }, data: { houseRulesAcceptedAt: now } }),
  ]);
  await audit({ action: "consent.signed", actor: ctx.actor, target: { type: "user", id: user.id }, request: ctx.request, meta: { consentId: consent.id, version: CONSENT_VERSION } });
  return consent;
}

/** A paper form signed at the clinic. Recorded by a doctor or an admin, it is approved at once. */
export async function recordDeskConsent(patientId: string, input: ConsentRecordInput, recorder: SafeUser, ctx: ActionContext): Promise<ConsentView> {
  const patient = await prisma.user.findFirst({ where: { id: patientId, role: "PATIENT" }, select: { id: true } });
  if (!patient) throw new HttpError(404, "Patient not found");
  const now = new Date();
  const approve = canReviewConsent(recorder.role);
  const [consent] = await prisma.$transaction([
    prisma.consent.create({
      data: {
        userId: patientId,
        version: CONSENT_VERSION,
        signedName: input.signedName,
        healthNotes: input.healthNotes ?? null,
        method: "DESK",
        signedAt: now,
        ...(approve ? { status: "APPROVED" as const, reviewedById: recorder.id, reviewedAt: now } : {}),
      },
      select: consentSelect,
    }),
    prisma.user.update({ where: { id: patientId }, data: { houseRulesAcceptedAt: now } }),
  ]);
  await audit({ action: "consent.recorded", actor: ctx.actor, target: { type: "user", id: patientId }, request: ctx.request, meta: { consentId: consent.id, approved: approve } });
  if (approve) await notifyDecision(patientId, "APPROVED", null);
  return consent;
}

/** A doctor or an admin approves a consent, or sends it back with a note. The member is told either way. */
export async function reviewConsent(id: string, input: ConsentReviewInput, reviewer: SafeUser, ctx: ActionContext): Promise<ConsentView> {
  if (!canReviewConsent(reviewer.role)) throw new HttpError(403, "Only a doctor or an admin can review a consent");
  const existing = await prisma.consent.findUnique({ where: { id }, select: { id: true, userId: true, status: true } });
  if (!existing) throw new HttpError(404, "Consent not found");
  if (existing.status !== "PENDING") throw new HttpError(409, "This consent was already reviewed");
  const consent = await prisma.consent.update({
    where: { id },
    data: { status: input.decision, reviewedById: reviewer.id, reviewedAt: new Date(), reviewNote: input.note ?? null },
    select: consentSelect,
  });
  await audit({
    action: input.decision === "APPROVED" ? "consent.approved" : "consent.declined",
    actor: ctx.actor,
    target: { type: "user", id: existing.userId },
    request: ctx.request,
    meta: { consentId: id, note: input.note ?? null },
  });
  await notifyDecision(existing.userId, input.decision, input.note ?? null);
  return consent;
}

/** A push to the member's phone (when they allowed notifications). The wallet shows the decision either way. */
async function notifyDecision(userId: string, decision: "APPROVED" | "DECLINED", note: string | null) {
  await pushToUser(
    userId,
    decision === "APPROVED"
      ? { title: "Consent approved", body: "Sportive Hub approved your treatment consent. You're all set for your sessions.", url: "/portal/consent", tag: "consent" }
      : { title: "Consent: a change is needed", body: note ? `Sportive Hub asked: ${note}` : "Sportive Hub asked for a change to your consent form.", url: "/portal/consent", tag: "consent" },
  ).catch((error: unknown) => console.error("[consent] push failed", (error as Error).message));
}

/** Consents waiting for review, oldest first, for the doctors' and admins' queue. */
export async function listConsents(status: ConsentStatus | "ALL" = "PENDING") {
  return prisma.consent.findMany({
    where: status === "ALL" ? {} : { status },
    orderBy: { signedAt: status === "PENDING" ? "asc" : "desc" },
    take: 100,
    select: { ...consentSelect, user: { select: { id: true, fullName: true, phone: true, memberCode: true, doNotMessage: true } } },
  });
}
