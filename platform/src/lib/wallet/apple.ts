import { createHash, createPrivateKey, X509Certificate } from "node:crypto";
import forge from "node-forge";
import { getEnv } from "@/lib/env";
import { APPLE_PASS_IMAGES } from "@/lib/wallet/apple-images";
import { memberScanUrl } from "@/lib/wallet/scan";

/**
 * Apple Wallet membership cards (.pkpass), without any SDK: a pass.json, the images, a
 * manifest of SHA-1 hashes, and a detached PKCS#7 signature of the manifest made with the
 * clinic's Pass Type ID certificate. The card carries the member's name, member code and
 * the same QR the front desk scans in the web wallet; points stay in the web wallet, so
 * the card never shows a stale balance.
 *
 * Needs an Apple Developer account (Certificates, Identifiers & Profiles → Pass Type IDs):
 *   APPLE_WALLET_PASS_TYPE_ID     e.g. pass.com.sportive-hub.rewards
 *   APPLE_WALLET_TEAM_ID          the 10-character team id
 *   APPLE_WALLET_CERT_PEM         the Pass Type ID certificate, PEM (newlines as \n)
 *   APPLE_WALLET_KEY_PEM          its private key, PEM (newlines as \n)
 *   APPLE_WALLET_KEY_PASSPHRASE   the key's passphrase, if it has one
 *   APPLE_WALLET_WWDR_PEM         Apple's WWDR intermediate certificate (G4), PEM
 * Until these are set, `isAppleWalletConfigured()` is false and the wallet shows no button.
 */

export function isAppleWalletConfigured(): boolean {
  if (!process.env.APPLE_WALLET_CERT_PEM) return false;
  try {
    validateAppleSigner();
    return true;
  } catch {
    return false;
  }
}

const pem = (value: string | undefined) => (value ?? "").replace(/(?:\\r)?\\n/g, "\n").trim();

export type AppleSigner = { passTypeId: string; teamId: string; certPem: string; keyPem: string; keyPassphrase?: string; wwdrPem: string };

function signerFromEnv(): AppleSigner {
  const e = process.env;
  if (!e.APPLE_WALLET_PASS_TYPE_ID || !e.APPLE_WALLET_TEAM_ID || !e.APPLE_WALLET_CERT_PEM || !e.APPLE_WALLET_KEY_PEM || !e.APPLE_WALLET_WWDR_PEM) {
    throw new Error("Apple Wallet is not configured");
  }
  return {
    passTypeId: e.APPLE_WALLET_PASS_TYPE_ID.trim(),
    teamId: e.APPLE_WALLET_TEAM_ID.trim(),
    certPem: pem(e.APPLE_WALLET_CERT_PEM),
    keyPem: pem(e.APPLE_WALLET_KEY_PEM),
    keyPassphrase: e.APPLE_WALLET_KEY_PASSPHRASE || undefined,
    wwdrPem: pem(e.APPLE_WALLET_WWDR_PEM),
  };
}

/** Check the supplied chain and the Pass Type ID certificate's UID and OU before signing. */
function signingKey(signer: AppleSigner) {
  const cert = new X509Certificate(signer.certPem);
  const wwdr = new X509Certificate(signer.wwdrPem);
  const now = Date.now();
  for (const [label, item] of [["Pass Type ID", cert], ["WWDR", wwdr]] as const) {
    if (!(Date.parse(item.validFrom) <= now && now < Date.parse(item.validTo))) {
      throw new Error(`Apple Wallet ${label} certificate is outside its validity period`);
    }
  }
  const subject = cert.toLegacyObject().subject;
  if (subject.UID !== signer.passTypeId || subject.OU !== signer.teamId) {
    throw new Error("Apple Wallet Pass Type ID or team does not match the certificate");
  }
  if (!wwdr.ca || !cert.checkIssued(wwdr) || !cert.verify(wwdr.publicKey)) {
    throw new Error("Apple Wallet certificate was not issued by the configured WWDR intermediate");
  }
  const key = createPrivateKey({ key: signer.keyPem, passphrase: signer.keyPassphrase });
  if (key.asymmetricKeyType !== "rsa" || !cert.checkPrivateKey(key)) {
    throw new Error("Apple Wallet private key does not match the signing certificate");
  }
  return key;
}

/** Offline readiness check. Does not expose the decrypted key. */
export function validateAppleSigner(signer: AppleSigner = signerFromEnv()): void {
  signingKey(signer);
}

export type AppleMember = { fullName: string; memberCode: string };

/** The card's pass.json. */
export function passJson(member: AppleMember, signer: Pick<AppleSigner, "passTypeId" | "teamId">, appUrl: string) {
  const wallet = new URL("/portal/wallet", appUrl).toString();
  return {
    formatVersion: 1,
    passTypeIdentifier: signer.passTypeId,
    teamIdentifier: signer.teamId,
    serialNumber: member.memberCode,
    organizationName: "Sportive Hub",
    description: "Sportive Hub Rewards membership card",
    foregroundColor: "rgb(240, 236, 227)",
    backgroundColor: "rgb(38, 37, 31)",
    labelColor: "rgb(205, 199, 170)",
    sharingProhibited: true,
    barcodes: [{ format: "PKBarcodeFormatQR", message: memberScanUrl(member.memberCode, appUrl), messageEncoding: "iso-8859-1", altText: member.memberCode }],
    // The card comes up on the lock screen near either branch.
    locations: [
      { latitude: 30.0113, longitude: 30.9772, relevantText: "Show your Sportive Hub card at the front desk." }, // Beverly, Sheikh Zayed
      { latitude: 31.0726, longitude: 28.0203, relevantText: "Show your Sportive Hub card at the front desk." }, // Almaza Bay, North Coast
    ],
    storeCard: {
      primaryFields: [{ key: "member", label: "MEMBER", value: member.fullName }],
      secondaryFields: [{ key: "code", label: "MEMBER CODE", value: member.memberCode }],
      auxiliaryFields: [{ key: "visit", label: "EVERY VISIT", value: "Points and a stamp" }],
      backFields: [
        { key: "wallet", label: "Your points, stamps and rewards", value: wallet, attributedValue: `<a href="${wallet}">Open my Sportive Hub wallet</a>` },
        { key: "how", label: "How it works", value: "Show this card at the front desk on every visit. Points and stamps land in your wallet; spend them on rewards there." },
        { key: "whatsapp", label: "WhatsApp", value: "+20 103 555 5380" },
        { key: "branches", label: "Branches", value: "Beverly, Sheikh Zayed · Almaza Bay, North Coast" },
      ],
    },
  };
}

/** Detached PKCS#7 (CMS) signature of the manifest, with the WWDR certificate in the chain. */
export function signManifest(manifest: Buffer, signer: AppleSigner): Buffer {
  const key = signingKey(signer);
  const cert = forge.pki.certificateFromPem(signer.certPem);
  const wwdr = forge.pki.certificateFromPem(signer.wwdrPem);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest.toString("binary"));
  p7.addCertificate(cert);
  p7.addCertificate(wwdr);
  p7.addSigner({
    key: forge.pki.privateKeyFromPem(key.export({ format: "pem", type: "pkcs1" }).toString()),
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      // node-forge takes a Date here; its typings only say string.
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), "binary");
}

/** Builds the signed .pkpass for a member. `signer` defaults to the environment's certificate. */
export function buildApplePass(member: AppleMember, signer: AppleSigner = signerFromEnv(), appUrl: string = getEnv().APP_URL): Buffer {
  const files: Record<string, Buffer> = { "pass.json": Buffer.from(JSON.stringify(passJson(member, signer, appUrl))) };
  for (const [name, base64] of Object.entries(APPLE_PASS_IMAGES)) files[name] = Buffer.from(base64, "base64");
  const manifest = Buffer.from(JSON.stringify(Object.fromEntries(Object.entries(files).map(([name, data]) => [name, createHash("sha1").update(data).digest("hex")]))));
  files["manifest.json"] = manifest;
  files["signature"] = signManifest(manifest, signer);
  return zip(files);
}

// --- a minimal ZIP writer (stored entries), which is all a .pkpass needs ---

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The current time in the MS-DOS format zip headers use. */
function dosDateTime(now = new Date()): { time: number; date: number } {
  return {
    time: (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2),
    date: ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(),
  };
}

export function zip(files: Record<string, Buffer>): Buffer {
  const { time, date } = dosDateTime();
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBytes, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10); // stored
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30); // extra
    central.writeUInt16LE(0, 32); // comment
    central.writeUInt16LE(0, 34); // disk
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, ...centrals, end]);
}
