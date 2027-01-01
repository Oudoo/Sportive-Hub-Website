import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { patientPayload, pointsPayload } from "@/lib/integrations/serializers";
import { emitEvent } from "@/lib/integrations/webhooks";
import { scheduleWalletRefresh } from "@/lib/wallet/refresh";
import { applyReferral, getSettings, getTier, recordPoints, type Tx } from "@/lib/loyalty";
import { generateMemberCode, normalizePhone } from "@/lib/member";
import { ERASED_NAME, erasedMarker } from "@/lib/services/members";
import { optionalPhoneOr422 } from "@/lib/services/phone";
import { generateReferralCode, normalizeReferralCode } from "@/lib/referral";
import { searchUserIds } from "@/lib/search";
import { audit } from "@/lib/security/audit";
import { actingUserId, type ActionContext } from "@/lib/security/context";
import { safeUserSelect, type SafeUser } from "@/lib/serialize";
import { unusablePasswordHash } from "@/lib/services/auth";
import type { CampaignInput, PatientUpdateInput, PointsAdjustInput, V1PatientUpsertInput, patientsQuerySchema, v1PatientLookupSchema } from "@/lib/validation";
import type { z } from "zod";

const patientRowSelect = {
  ...safeUserSelect,
  _count: { select: { referrals: true, sessions: true, redemptions: true } },
} satisfies Prisma.UserSelect;

export type PatientRow = Prisma.UserGetPayload<{ select: typeof patientRowSelect }> & {
  tier: ReturnType<typeof getTier>;
};
export type PatientsQuery = z.infer<typeof patientsQuerySchema>;

/** Searches name, email, phone (case-insensitive), an exact referral code, or an external id. */
export async function listPatients(query: PatientsQuery) {
  const q = query.q?.trim();
  const matchedIds = q ? await searchUserIds(q, { role: "PATIENT" }) : [];
  const where: Prisma.UserWhereInput = {
    role: "PATIENT",
    ...(q
      ? {
          OR: [{ id: { in: matchedIds } }, { referralCode: normalizeReferralCode(q) }, { externalId: q }],
        }
      : {}),
  };

  const [settings, [rows, total]] = await Promise.all([
    getSettings(),
    prisma.$transaction([
      prisma.user.findMany({
        where,
        select: patientRowSelect,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
      prisma.user.count({ where }),
    ]),
  ]);

  const items: PatientRow[] = rows.map((row) => ({ ...row, tier: getTier(row.lifetimePoints, settings) }));
  return { items, total, page: query.page, perPage: query.perPage };
}

const patientDetailSelect = {
  ...safeUserSelect,
  houseRulesAcceptedAt: true,
  failedLogins: true,
  lockedUntil: true,
  coursePacks: { orderBy: { purchasedAt: "desc" }, take: 10, select: { id: true, name: true, type: true, totalSessions: true, usedSessions: true, status: true, priceEgp: true, purchasedAt: true, expiresAt: true } },
  partnerClaims: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, code: true, status: true, createdAt: true, usedAt: true, offer: { select: { partnerName: true, title: true } } } },
  referredBy: { select: { id: true, fullName: true, referralCode: true } },
  referrals: {
    select: { id: true, fullName: true, createdAt: true, referralQualifiedAt: true, _count: { select: { sessions: { where: { status: "COMPLETED" } } } } },
    orderBy: { createdAt: "desc" },
  },
  sessions: { orderBy: { startsAt: "desc" }, take: 20 },
  redemptions: {
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, code: true, rewardName: true, pointsSpent: true, status: true, createdAt: true, fulfilledAt: true, cancelledAt: true },
  },
  loyaltyTransactions: {
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      points: true,
      reason: true,
      note: true,
      referenceId: true,
      createdAt: true,
      actor: { select: { fullName: true } },
    },
  },
  _count: { select: { recoveryCodes: { where: { usedAt: null } } } },
} satisfies Prisma.UserSelect;

export type PatientDetail = Prisma.UserGetPayload<{ select: typeof patientDetailSelect }> & {
  tier: ReturnType<typeof getTier>;
};

export async function getPatient(id: string): Promise<PatientDetail> {
  const [settings, patient] = await Promise.all([getSettings(), prisma.user.findFirst({ where: { id, role: "PATIENT" }, select: patientDetailSelect })]);
  if (!patient) throw new HttpError(404, "Patient not found");
  return { ...patient, tier: getTier(patient.lifetimePoints, settings) };
}

async function assertPatient(tx: Tx, id: string) {
  const patient = await tx.user.findFirst({ where: { id, role: "PATIENT" }, select: { id: true } });
  if (!patient) throw new HttpError(404, "Patient not found");
}

export async function updatePatient(id: string, input: PatientUpdateInput, ctx: ActionContext): Promise<SafeUser> {
  const updated = await prisma.$transaction(async (tx) => {
    await assertPatient(tx, id);
    const phone = optionalPhoneOr422(input.phone);
    return tx.user.update({
      where: { id },
      data: { ...input, ...(phone !== undefined ? { phone } : {}), ...(input.doNotMessage !== undefined ? { doNotMessageAt: input.doNotMessage ? new Date() : null } : {}) },
      select: safeUserSelect,
    });
  });
  await audit({ action: "patient.updated", actor: ctx.actor, target: { type: "user", id }, request: ctx.request, meta: { fields: Object.keys(input) } });
  await emitEvent("patient.updated", { patient: patientPayload(updated, await getSettings()), changed: Object.keys(input) });
  if (updated.googleWalletObjectId && (input.isActive !== undefined || input.fullName !== undefined)) scheduleWalletRefresh(updated.id);
  return updated;
}

/** Manual add/deduct by an admin, e.g. a goodwill gesture or correcting a mistake. */
export async function adjustPatientPoints(id: string, input: PointsAdjustInput, ctx: ActionContext) {
  const result = await prisma.$transaction(async (tx) => {
    await assertPatient(tx, id);
    return recordPoints(tx, {
      userId: id,
      points: input.points,
      reason: "MANUAL_ADJUSTMENT",
      note: input.note,
      actorId: actingUserId(ctx),
    });
  });
  await audit({ action: "points.adjusted", actor: ctx.actor, target: { type: "user", id }, request: ctx.request, meta: { points: input.points, note: input.note } });
  await emitEvent("loyalty.points_changed", pointsPayload(id, result));
  scheduleWalletRefresh(id);
  return result;
}

/** Clears a lockout early, from the patient page. */
export async function unlockPatient(id: string, ctx: ActionContext): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await assertPatient(tx, id);
    await tx.user.update({ where: { id }, data: { failedLogins: 0, lockedUntil: null } });
  });
  await audit({ action: "patient.updated", actor: ctx.actor, target: { type: "user", id }, request: ctx.request, meta: { fields: ["unlock"] } });
}

// --- Campaigns ------------------------------------------------------------------------

function segmentWhere(segment: CampaignInput["segment"], settings: { silverMin: number; goldMin: number }): Prisma.UserWhereInput {
  const base: Prisma.UserWhereInput = { role: "PATIENT", isActive: true };
  const since = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  switch (segment) {
    case "ALL_ACTIVE":
      return base;
    case "TIER_SILVER_UP":
      return { ...base, lifetimePoints: { gte: settings.silverMin } };
    case "TIER_GOLD":
      return { ...base, lifetimePoints: { gte: settings.goldMin } };
    case "ACTIVE_30_DAYS":
      return { ...base, sessions: { some: { status: "COMPLETED", startsAt: { gte: since(30) } } } };
    case "ACTIVE_90_DAYS":
      return { ...base, sessions: { some: { status: "COMPLETED", startsAt: { gte: since(90) } } } };
    case "INACTIVE_90_DAYS":
      return { ...base, sessions: { none: { status: "COMPLETED", startsAt: { gte: since(90) } } } };
  }
}

/** How many patients a campaign would reach, for the confirmation step. */
export async function previewCampaign(segment: CampaignInput["segment"]): Promise<number> {
  return prisma.user.count({ where: segmentWhere(segment, await getSettings()) });
}

/** Awards the same points to everyone in a segment, in one transaction. */
export async function runCampaign(input: CampaignInput, ctx: ActionContext): Promise<{ patients: number; points: number }> {
  const settings = await getSettings();
  const actorId = actingUserId(ctx);
  const recipients = await prisma.user.findMany({ where: segmentWhere(input.segment, settings), select: { id: true, googleWalletObjectId: true } });

  await prisma.$transaction(
    async (tx) => {
      for (const { id } of recipients) {
        await recordPoints(tx, { userId: id, points: input.points, reason: "CAMPAIGN_BONUS", note: input.note, actorId });
      }
    },
    { timeout: 60_000 },
  );

  await audit({ action: "points.campaign", actor: ctx.actor, request: ctx.request, meta: { segment: input.segment, points: input.points, note: input.note, patients: recipients.length } });
  scheduleWalletRefresh(recipients.filter((user) => user.googleWalletObjectId).map((user) => user.id));
  return { patients: recipients.length, points: input.points * recipients.length };
}

/** Balance, tier and recent history for one patient (the /api/v1 loyalty endpoint). */
export async function getPatientLoyalty(id: string) {
  const [settings, patient] = await Promise.all([
    getSettings(),
    prisma.user.findFirst({
      where: { id, role: "PATIENT" },
      select: {
        id: true,
        loyaltyPoints: true,
        lifetimePoints: true,
        referralCode: true,
        memberCode: true,
        stampCount: true,
        stampCardsCompleted: true,
        lastVisitAt: true,
        loyaltyTransactions: { orderBy: { createdAt: "desc" }, take: 50, select: { id: true, points: true, reason: true, note: true, referenceId: true, createdAt: true } },
        redemptions: { where: { status: "PENDING" }, select: { id: true, code: true, rewardName: true, pointsSpent: true, expiresAt: true, createdAt: true } },
        coursePacks: { where: { status: "ACTIVE" }, select: { id: true, name: true, type: true, totalSessions: true, usedSessions: true, expiresAt: true } },
      },
    }),
  ]);
  if (!patient) throw new HttpError(404, "Patient not found");
  return {
    patientId: patient.id,
    memberCode: patient.memberCode,
    balance: patient.loyaltyPoints,
    lifetimePoints: patient.lifetimePoints,
    tier: getTier(patient.lifetimePoints, settings),
    stamps: { count: patient.stampCount, size: settings.stampCardSize, cardsCompleted: patient.stampCardsCompleted },
    lastVisitAt: patient.lastVisitAt,
    referralCode: patient.referralCode,
    pendingVouchers: patient.redemptions,
    activePacks: patient.coursePacks.map((p) => ({ ...p, remaining: Math.max(0, p.totalSessions - p.usedSessions) })),
    transactions: patient.loyaltyTransactions,
  };
}

// --- Integrations ---------------------------------------------------------------------

export type LookupQuery = z.infer<typeof v1PatientLookupSchema>;

/** One patient by email, phone, referral code, or the other system's id. */
export async function lookupPatient(query: LookupQuery): Promise<SafeUser> {
  const where: Prisma.UserWhereInput =
    query.externalSource && query.externalId
      ? { externalSource: query.externalSource, externalId: query.externalId }
      : query.email
        ? { email: query.email }
        : query.referralCode
          ? { referralCode: query.referralCode }
          : { phone: query.phone ? (normalizePhone(query.phone) ?? query.phone) : query.phone };
  const patient = await prisma.user.findFirst({ where: { ...where, role: "PATIENT" }, select: safeUserSelect });
  if (!patient) throw new HttpError(404, "Patient not found");
  return patient;
}

/**
 * Create-or-update a patient from staff or another system. Matched by
 * externalSource + externalId first, then by email. New accounts get no usable
 * password: the response includes nothing secret, and staff send them an invitation link.
 */
export async function upsertPatient(input: V1PatientUpsertInput, ctx: ActionContext): Promise<{ patient: SafeUser; created: boolean }> {
  const settings = await getSettings();
  // Someone who asked to be erased is not imported again by an automatic sync. Staff adding
  // a returning client by hand is a deliberate act and is allowed.
  if (ctx.actor.type === "API_KEY") {
    const markers = [
      ...(input.externalSource && input.externalId ? [erasedMarker(`${input.externalSource}:${input.externalId}`)] : []),
      erasedMarker(`email:${input.email}`),
    ];
    if (await prisma.erasedIdentity.findFirst({ where: { marker: { in: markers } }, select: { marker: true } })) {
      throw new HttpError(409, "This person asked for their data to be deleted, so it is not imported again. If they come back, they can join with their mobile number.");
    }
  }
  const byExternal =
    input.externalSource && input.externalId
      ? await prisma.user.findFirst({ where: { externalSource: input.externalSource, externalId: input.externalId }, select: { id: true, role: true, fullName: true, isActive: true } })
      : null;
  const existing = byExternal ?? (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true, role: true, fullName: true, isActive: true } }));

  if (existing) {
    if (existing.role !== "PATIENT") throw new HttpError(409, "That email belongs to a staff account");
    if (existing.fullName === ERASED_NAME && !existing.isActive) throw new HttpError(409, "That record was erased at the member's request and cannot be filled in again");
    const patient = await prisma.user.update({
      where: { id: existing.id },
      data: {
        email: input.email,
        fullName: input.fullName,
        ...(input.phone !== undefined ? { phone: optionalPhoneOr422(input.phone) } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.externalSource && input.externalId ? { externalSource: input.externalSource, externalId: input.externalId } : {}),
      },
      select: safeUserSelect,
    });
    await audit({ action: "patient.updated", actor: ctx.actor, target: { type: "user", id: patient.id }, request: ctx.request, meta: { via: "upsert" } });
    await emitEvent("patient.updated", { patient: patientPayload(patient, settings), changed: ["upsert"] });
    if (patient.googleWalletObjectId) scheduleWalletRefresh(patient.id);
    return { patient, created: false };
  }

  const passwordHash = await unusablePasswordHash();
  const patient = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        phone: optionalPhoneOr422(input.phone) ?? undefined,
        role: "PATIENT",
        isActive: input.isActive ?? true,
        joinedVia: ctx.actor.type === "API_KEY" ? "api" : "staff",
        memberCode: generateMemberCode(),
        referralCode: generateReferralCode(),
        externalSource: input.externalSource,
        externalId: input.externalId,
      },
      select: { id: true },
    });
    if (input.referralCode) await applyReferral(tx, { newUserId: created.id, code: input.referralCode, settings });
    return tx.user.findUniqueOrThrow({ where: { id: created.id }, select: safeUserSelect });
  });

  await audit({ action: "patient.created", actor: ctx.actor, target: { type: "user", id: patient.id }, request: ctx.request, meta: { source: input.externalSource ?? "staff" } });
  await emitEvent("patient.created", { patient: patientPayload(patient, settings), source: input.externalSource ?? "staff" });
  if (patient.referredById && patient.referralQualifiedAt) scheduleWalletRefresh(patient.referredById);
  return { patient, created: true };
}

/**
 * A patient as a doctor sees them: who they are, their sessions (procedures, practitioner, notes)
 * and their treatment consent. No payments, packs, vouchers, points or sign-in details.
 */
export async function getPatientClinical(id: string) {
  const patient = await prisma.user.findFirst({
    where: { id, role: "PATIENT" },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      memberCode: true,
      focusArea: true,
      preferredBranch: true,
      isActive: true,
      doNotMessage: true,
      createdAt: true,
      lastVisitAt: true,
      houseRulesAcceptedAt: true,
      sessions: {
        orderBy: { startsAt: "desc" },
        take: 50,
        select: { id: true, type: true, branch: true, title: true, startsAt: true, durationMinutes: true, practitioner: true, status: true, notes: true, roomNumber: true },
      },
    },
  });
  if (!patient) throw new HttpError(404, "Patient not found");
  return patient;
}
