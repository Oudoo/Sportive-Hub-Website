// Apple Wallet pass: builds a .pkpass with a throwaway certificate and checks what iOS checks:
// a valid zip, every file listed in manifest.json with the right SHA-1, and a detached PKCS#7
// signature of the manifest that verifies against the signing certificate.
// Run: npx tsx e2e/apple-pass.test.ts   (needs openssl and unzip on the PATH)
import { throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, createPrivateKey } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import forge from "node-forge";

for (const key of Object.keys(process.env)) if (key.startsWith("APPLE_WALLET_")) delete process.env[key];
process.env.APP_URL = "https://other.example";
const appUrl = "https://admin.sportive-hub.com";

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : `  [${detail}]`}`);
  if (!ok) failures++;
};

function certificate(subject: string, issuer: { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey } | null, expired = false) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = String(Math.floor(Math.random() * 1e9));
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + (expired ? -30_000 : 86_400_000));
  const isPass = subject.startsWith("Pass Type ID:");
  cert.setSubject(isPass ? [
    { type: "0.9.2342.19200300.100.1.1", value: "pass.test.sportive" }, // UID
    { name: "commonName", value: subject },
    { shortName: "OU", value: "ABCDE12345" },
  ] : [{ name: "commonName", value: subject }]);
  cert.setIssuer((issuer?.cert ?? cert).subject.attributes);
  cert.setExtensions(isPass ? [{ name: "basicConstraints", cA: false }, { name: "keyUsage", digitalSignature: true }] : [{ name: "basicConstraints", cA: true }, { name: "keyUsage", keyCertSign: true, cRLSign: true }]);
  cert.sign(issuer?.key ?? keys.privateKey, forge.md.sha256.create());
  return { cert, key: keys.privateKey };
}

(async () => {
  const { buildApplePass, isAppleWalletConfigured } = await import("../src/lib/wallet/apple");
  check("not configured without the certificate", !isAppleWalletConfigured());

  const root = certificate("Test Root", null);
  const wwdr = certificate("Test WWDR", root);
  const cn = "Pass Type ID: pass.test.sportive";
  const signer = certificate(cn, wwdr);
  const member = { fullName: "Mariam Test", memberCode: "SHM-TEST1234" };
  const config = {
    passTypeId: "pass.test.sportive", teamId: "ABCDE12345",
    certPem: forge.pki.certificateToPem(signer.cert), keyPem: forge.pki.privateKeyToPem(signer.key),
    wwdrPem: forge.pki.certificateToPem(wwdr.cert),
  };
  throws(() => buildApplePass(member, { ...config, teamId: "WRONG12345" }, appUrl), /team/);
  throws(() => buildApplePass(member, { ...config, passTypeId: "pass.wrong" }, appUrl), /Pass Type ID/);
  throws(() => buildApplePass(member, { ...config, keyPem: forge.pki.privateKeyToPem(wwdr.key) }, appUrl), /private key/);
  const wrongWwdr = certificate("Test WWDR", root);
  throws(() => buildApplePass(member, { ...config, wwdrPem: forge.pki.certificateToPem(wrongWwdr.cert) }, appUrl), /WWDR/);
  const expired = certificate(cn, wwdr, true);
  throws(() => buildApplePass(member, { ...config, certPem: forge.pki.certificateToPem(expired.cert) }, appUrl), /validity/);
  const expiredWwdr = certificate("Test WWDR", root, true);
  throws(() => buildApplePass(member, { ...config, wwdrPem: forge.pki.certificateToPem(expiredWwdr.cert) }, appUrl), /WWDR.*validity/);
  console.log("PASS rejects incorrect identifiers, key, intermediate and expired certificates");

  const passphrase = "fixture only";
  const encrypted = createPrivateKey(config.keyPem).export({ format: "pem", type: "pkcs8", cipher: "aes-256-cbc", passphrase });
  Object.assign(process.env, {
    APPLE_WALLET_PASS_TYPE_ID: config.passTypeId,
    APPLE_WALLET_TEAM_ID: config.teamId,
    APPLE_WALLET_CERT_PEM: config.certPem.replace(/\r\n/g, "\\r\\n"),
    APPLE_WALLET_WWDR_PEM: config.wwdrPem,
    APPLE_WALLET_KEY_PEM: encrypted.toString().replace(/\n/g, "\\n"),
    APPLE_WALLET_KEY_PASSPHRASE: "wrong",
  });
  check("hides Apple Wallet with the wrong passphrase", !isAppleWalletConfigured());
  process.env.APPLE_WALLET_KEY_PASSPHRASE = passphrase;
  check("accepts escaped PEMs and an encrypted PKCS#8 key", isAppleWalletConfigured());
  const pass = buildApplePass(member, undefined, appUrl);

  const dir = mkdtempSync(join(tmpdir(), "pkpass-"));
  try {
    writeFileSync(join(dir, "card.pkpass"), pass);
    const test = execFileSync("unzip", ["-t", join(dir, "card.pkpass")]).toString();
    check("the .pkpass is a valid zip", /No errors detected/.test(test), test.slice(-200));
    execFileSync("unzip", ["-q", "-o", join(dir, "card.pkpass"), "-d", join(dir, "x")]);
    const names = execFileSync("unzip", ["-Z1", join(dir, "card.pkpass")]).toString().trim().split("\n").sort();
    check("has pass.json, manifest, signature, icon and logo", ["icon.png", "icon@2x.png", "logo.png", "logo@2x.png", "manifest.json", "pass.json", "signature"].every((n) => names.includes(n)), names.join(","));

    const manifest = JSON.parse(readFileSync(join(dir, "x", "manifest.json"), "utf8")) as Record<string, string>;
    const listed = Object.keys(manifest).sort();
    check("manifest lists every file except itself and the signature", JSON.stringify(listed) === JSON.stringify(names.filter((n) => n !== "manifest.json" && n !== "signature")), listed.join(","));
    const badHash = listed.filter((n) => createHash("sha1").update(readFileSync(join(dir, "x", n))).digest("hex") !== manifest[n]);
    check("every SHA-1 in the manifest matches", badHash.length === 0, badHash.join(","));

    const json = JSON.parse(readFileSync(join(dir, "x", "pass.json"), "utf8"));
    check("pass.json: ids, serial and store card", json.formatVersion === 1 && json.passTypeIdentifier === "pass.test.sportive" && json.teamIdentifier === "ABCDE12345" && json.serialNumber === "SHM-TEST1234" && json.storeCard?.primaryFields?.[0]?.value === "Mariam Test");
    check("the QR and wallet link use the requested app", json.barcodes?.[0]?.format === "PKBarcodeFormatQR" && json.barcodes[0].message === appUrl + "/admin/scanner?code=SHM-TEST1234" && json.storeCard.backFields[0].value === appUrl + "/portal/wallet", json.barcodes?.[0]?.message);

    // Trust the test root only. The CMS must contain both the signer and the intermediate.
    writeFileSync(join(dir, "ca.pem"), forge.pki.certificateToPem(root.cert));
    const verify = (content: string) => execFileSync("openssl", [
      "cms", "-verify", "-binary", "-inform", "DER", "-in", join(dir, "x", "signature"),
      "-content", content, "-CAfile", join(dir, "ca.pem"), "-purpose", "any",
    ], { stdio: ["ignore", "pipe", "pipe"] });
    const original = join(dir, "x", "manifest.json");
    check("the signature verifies against the manifest and the certificate chain", verify(original).equals(readFileSync(original)));
    const tampered = Buffer.from(readFileSync(join(dir, "x", "manifest.json"), "utf8").replace("pass.json", "pass.jsoN"));
    writeFileSync(join(dir, "tampered.json"), tampered);
    throws(() => verify(join(dir, "tampered.json")), /verification failure/i);
    console.log("PASS a changed manifest no longer verifies");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  console.log(failures ? `\n${failures} failed` : "\nall Apple Wallet pass checks passed");
  process.exit(failures ? 1 : 0);
})();
