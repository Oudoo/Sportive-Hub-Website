import { createPrivateKey } from "node:crypto";
import { SignJWT, importPKCS8 } from "jose";
import type { LoyaltySettings } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";
import { getTier } from "@/lib/loyalty";
import { memberScanUrl } from "@/lib/wallet/scan";
import type { SafeUser } from "@/lib/serialize";

/**
 * Create the class and member object through REST. The signed save link carries
 * only an object ID so a phone never has to open a multi-kilobyte URL.
 *
 * Enable the Google Wallet API and add the service account as a Developer
 * on the corresponding Google Pay & Wallet Console issuer.
 *   GOOGLE_WALLET_ISSUER_ID       the numeric issuer id from the Wallet Console
 *   GOOGLE_WALLET_SA_EMAIL        the service account's email
 *   GOOGLE_WALLET_SA_PRIVATE_KEY  its PEM private key (newlines as \n)
 * Until these are set, `isGoogleWalletConfigured()` is false and the app shows no button.
 */

const CLASS_SUFFIX = "sportive_hub_rewards";
const WALLET_OBJECTS = "https://walletobjects.googleapis.com/walletobjects/v1";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export function isGoogleWalletConfigured(): boolean {
  const config = credentials();
  if (!config) return false;
  try {
    const key = createPrivateKey(config.key);
    return key.asymmetricKeyType === "rsa" && (key.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048;
  } catch {
    return false;
  }
}

function credentials() {
  const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID?.trim() ?? "";
  const email = process.env.GOOGLE_WALLET_SA_EMAIL?.trim() ?? "";
  const key = process.env.GOOGLE_WALLET_SA_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!/^\d+$/.test(issuerId) || !/^[^@\s]+@[^@\s]+\.gserviceaccount\.com$/i.test(email) || !key?.startsWith("-----BEGIN PRIVATE KEY-----")) return null;
  return { issuerId, email, key };
}

/** Keep the original ID format so existing cards continue to receive updates. */
export function googleWalletObjectId(memberCode: string, issuerId = credentials()?.issuerId) {
  if (!issuerId) throw new Error("Google Wallet is not configured");
  return `${issuerId}.${memberCode.replace(/[^A-Za-z0-9]/g, "_")}`;
}

/** The programme's class: shared by every member's pass. */
export function loyaltyClass(issuerId: string, appUrl: string) {
  return {
    id: `${issuerId}.${CLASS_SUFFIX}`,
    issuerName: "Sportive Hub · Movement Lab",
    programName: "Sportive Hub Rewards",
    programLogo: { sourceUri: { uri: new URL("/icons/icon-512.png", appUrl).toString() }, contentDescription: { defaultValue: { language: "en", value: "Sportive Hub" } } },
    hexBackgroundColor: "#595641",
    reviewStatus: "UNDER_REVIEW",
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    countryCode: "EG",
    locations: [
      { latitude: 30.0113, longitude: 30.9772 }, // Beverly, Sheikh Zayed (SODIC Medical District)
      { latitude: 31.0726, longitude: 28.0203 }, // Almaza Bay, North Coast
    ],
    linksModuleData: {
      uris: [
        { uri: "https://wa.me/201035555380?text=Hi%20Sportive%20Hub%2C%20I%27d%20like%20to%20book%20a%20session.", description: "Book on WhatsApp", id: "book" },
        { uri: new URL("/portal/wallet", appUrl).toString(), description: "Open my wallet", id: "wallet" },
        { uri: "https://sportive-hub.com/where-it-hurts", description: "Home exercises (3D pain map)", id: "painmap" },
      ],
    },
  };
}

export type WalletMember = Pick<SafeUser, "id" | "fullName" | "memberCode" | "referralCode" | "loyaltyPoints" | "lifetimePoints" | "stampCount">;

/** The member's object: balance, tier, stamps, QR and referral code. */
export function loyaltyObject(issuerId: string, member: WalletMember, settings: LoyaltySettings, nextReward: string | null) {
  const tier = getTier(member.lifetimePoints, settings);
  return {
    id: googleWalletObjectId(member.memberCode, issuerId),
    classId: `${issuerId}.${CLASS_SUFFIX}`,
    state: "ACTIVE",
    accountId: member.memberCode,
    accountName: member.fullName,
    loyaltyPoints: { label: "Points", balance: { int: member.loyaltyPoints } },
    secondaryLoyaltyPoints: { label: "Tier", balance: { string: tier.name } },
    barcode: { type: "QR_CODE", value: memberScanUrl(member.memberCode), alternateText: member.memberCode },
    textModulesData: [
      { id: "stamps", header: "Stamp card", body: `${member.stampCount} of ${settings.stampCardSize} visits stamped` },
      { id: "next", header: "Next reward", body: nextReward ?? "See the rewards list in your wallet" },
      ...(member.referralCode ? [{ id: "referral", header: "Your referral code", body: member.referralCode }] : []),
    ],
  };
}

type Resource = "loyaltyClass" | "loyaltyObject";
type Fields = Record<string, unknown>;

/** Never propagate a Google error body, transport exception or a member URL into logs. */
async function googleRequest(url: string, init: RequestInit) {
  try {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { status: response.status, data: null };
    }
    const data: unknown = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return { status: response.status, data: data as Fields };
  } catch {
    throw new Error("Google Wallet request failed");
  }
}

/** One short-lived bearer token and signing key per operation. */
async function authorize() {
  const config = credentials();
  if (!config) throw new Error("Google Wallet is not configured");
  const key = await importPKCS8(config.key, "RS256").catch(() => {
    throw new Error("Google Wallet signing key is invalid");
  });
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/wallet_object.issuer" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(config.email)
    .setAudience(TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
  const { status, data } = await googleRequest(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const token = data?.access_token;
  if (typeof token !== "string" || !token) throw new Error(`Google Wallet authorization failed (${status})`);
  return { issuerId: config.issuerId, email: config.email, key, token };
}

function walletRequest(token: string, resource: Resource, method: "GET" | "POST" | "PATCH", id?: string, fields?: Fields) {
  const url = `${WALLET_OBJECTS}/${resource}${id ? "/" + encodeURIComponent(id) : ""}`;
  return googleRequest(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: fields ? JSON.stringify(fields) : undefined,
  });
}

/** A second tap or another server may win the race between GET and POST. */
async function getOrCreate(token: string, resource: Resource, fields: Fields & { id: string }) {
  let result = await walletRequest(token, resource, "GET", fields.id);
  if (result.status === 404) {
    result = await walletRequest(token, resource, "POST", undefined, fields);
    if (result.status === 409) result = await walletRequest(token, resource, "GET", fields.id);
  }
  if (result.data?.id !== fields.id) throw new Error(`Google Wallet ${resource} lookup or creation failed (${result.status})`);
  return result.data;
}

async function patch(token: string, resource: Resource, id: string, fields: Fields) {
  const { status, data } = await walletRequest(token, resource, "PATCH", id, fields);
  if (data?.id !== id) throw new Error(`Google Wallet ${resource} update failed (${status})`);
}

// Google adds output-only fields (including nested "kind" fields). Compare only
// the fields we supply so that an approved class is not resubmitted on every tap.
function matches(current: unknown, expected: unknown): boolean {
  if (current === expected) return true;
  if (!expected || typeof expected !== "object" || !current || typeof current !== "object") return false;
  if (Array.isArray(expected) && (!Array.isArray(current) || current.length !== expected.length)) return false;
  return Object.entries(expected).every(([key, value]) => matches((current as Fields)[key], value));
}

function isMemberObject(current: Fields | null, expected: ReturnType<typeof loyaltyObject>): current is Fields {
  return !!current && current.classId === expected.classId && current.accountId === expected.accountId
    && (current.state === "ACTIVE" || current.state === "INACTIVE");
}

export async function googleWalletSaveUrl(member: WalletMember, settings: LoyaltySettings, nextReward: string | null): Promise<string> {
  const { issuerId, email, key, token } = await authorize();
  const appUrl = getEnv().APP_URL;
  const program = loyaltyClass(issuerId, appUrl);
  const object = loyaltyObject(issuerId, member, settings, nextReward);

  const currentClass = await getOrCreate(token, "loyaltyClass", program);
  // Google can omit the deprecated locations field on read. Never start a
  // new class review just because that field didn't round-trip.
  const { id: classId, reviewStatus, locations, ...branding } = program;
  if (currentClass.reviewStatus === "REJECTED") throw new Error("Google Wallet class requires review");
  if (currentClass.reviewStatus === "DRAFT" || !matches(currentClass, branding)) {
    await patch(token, "loyaltyClass", classId, { ...branding, reviewStatus, locations });
  }

  const current = await getOrCreate(token, "loyaltyObject", object);
  const { id, classId: expectedClass, ...details } = object;
  if (!isMemberObject(current, object) || expectedClass !== classId) {
    throw new Error("Google Wallet object does not match an active membership");
  }
  if (!matches(current, details)) await patch(token, "loyaltyObject", id, details);

  const jwt = await new SignJWT({
    iss: email,
    aud: "google",
    typ: "savetowallet",
    origins: [new URL(appUrl).hostname],
    payload: { loyaltyObjects: [{ id }] },
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key);
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

/** Remove the member's details and QR when their account is erased. */
export async function expireGoogleWalletObject(objectId: string): Promise<void> {
  if (!isGoogleWalletConfigured()) return;
  try {
    const { token } = await authorize();
    await patch(token, "loyaltyObject", objectId, {
      state: "EXPIRED",
      accountName: "Closed membership",
      accountId: "closed",
      barcode: { type: "QR_CODE", value: "closed", alternateText: "Closed" },
      textModulesData: [],
      loyaltyPoints: { label: "Points", balance: { int: 0 } },
      secondaryLoyaltyPoints: { label: "Tier", balance: { string: "Closed" } },
    });
  } catch {
    console.error("[wallet] Google Wallet close failed");
  }
}

/** A failed background update must never interrupt a points transaction. */
export async function syncGoogleWalletObject(member: WalletMember & { googleWalletObjectId: string | null; isActive: boolean }, settings: LoyaltySettings, nextReward: string | null): Promise<void> {
  if (!isGoogleWalletConfigured() || !member.googleWalletObjectId) return;
  try {
    const { issuerId, token } = await authorize();
    const object = loyaltyObject(issuerId, member, settings, nextReward);
    if (member.googleWalletObjectId !== object.id) throw new Error("Google Wallet object ID mismatch");
    // Temporary suspension is reversible. Never recreate an erased or expired pass.
    const { data: current } = await walletRequest(token, "loyaltyObject", "GET", object.id);
    if (!isMemberObject(current, object)) return;
    const changes = member.isActive ? {
      state: "ACTIVE",
      accountName: object.accountName,
      loyaltyPoints: object.loyaltyPoints,
      secondaryLoyaltyPoints: object.secondaryLoyaltyPoints,
      textModulesData: object.textModulesData,
    } : { state: "INACTIVE" };
    if (!matches(current, changes)) await patch(token, "loyaltyObject", object.id, changes);
  } catch {
    console.error("[wallet] Google Wallet update failed");
  }
}
