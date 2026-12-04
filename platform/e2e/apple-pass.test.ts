// Apple Wallet pass: builds a .pkpass with a throwaway certificate and checks what iOS checks:
// a valid zip, every file listed in manifest.json with the right SHA-1, and a detached PKCS#7
// signature of the manifest that verifies against the signing certificate.
// Run: npx tsx e2e/apple-pass.test.ts   (needs openssl on the PATH)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import forge from "node-forge";

process.env.APP_URL ??= "https://admin.sportive-hub.com";
process.env.DATABASE_URL ??= "mysql://test:test@localhost:3306/test";
process.env.AUTH_SECRET ??= "test-only-secret-at-least-32-characters-long";

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : `  [${detail}]`}`);
  if (!ok) failures++;
};

function certificate(subject: string, issuer: { cert: forge.pki.Certificate; key: forge.pki.rsa.PrivateKey } | null) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = String(Math.floor(Math.random() * 1e9));
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + 86_400_000);
  cert.setSubject([{ name: "commonName", value: subject }]);
  cert.setIssuer([{ name: "commonName", value: issuer ? issuer.cert.subject.getField("CN").value : subject }]);
  cert.setExtensions(issuer ? [{ name: "basicConstraints", cA: false }, { name: "keyUsage", digitalSignature: true }] : [{ name: "basicConstraints", cA: true }, { name: "keyUsage", keyCertSign: true, cRLSign: true }]);
  cert.sign(issuer?.key ?? keys.privateKey, forge.md.sha256.create());
  return { cert, key: keys.privateKey };
}

(async () => {
  const { buildApplePass, isAppleWalletConfigured } = await import("../src/lib/wallet/apple");
  check("not configured without the certificate", !isAppleWalletConfigured());

  const wwdr = certificate("Test WWDR", null);
  const signer = certificate("Pass Type ID: pass.test.sportive", wwdr);
  const pass = buildApplePass(
    { fullName: "Mariam Test", memberCode: "SHM-TEST1234" },
    { passTypeId: "pass.test.sportive", teamId: "ABCDE12345", certPem: forge.pki.certificateToPem(signer.cert), keyPem: forge.pki.privateKeyToPem(signer.key), wwdrPem: forge.pki.certificateToPem(wwdr.cert) },
    "https://admin.sportive-hub.com",
  );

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
    check("the QR is the one the front desk scans", json.barcodes?.[0]?.format === "PKBarcodeFormatQR" && json.barcodes[0].message === new URL("/admin/scanner?code=SHM-TEST1234", process.env.APP_URL).toString(), json.barcodes?.[0]?.message);

    writeFileSync(join(dir, "signer.pem"), forge.pki.certificateToPem(signer.cert));
    writeFileSync(join(dir, "ca.pem"), forge.pki.certificateToPem(wwdr.cert));
    let verified = "";
    try {
      verified = execFileSync("openssl", ["smime", "-verify", "-binary", "-inform", "DER", "-in", join(dir, "x", "signature"), "-content", join(dir, "x", "manifest.json"), "-CAfile", join(dir, "ca.pem"), "-purpose", "any", "-out", "/dev/null"], { stdio: ["ignore", "pipe", "pipe"] }).toString();
      verified = verified || "ok";
    } catch (error) {
      verified = String((error as { stderr?: Buffer }).stderr ?? error);
    }
    check("the signature verifies against the manifest and the certificate chain", /ok|Verification successful/i.test(verified) && !/failure|error/i.test(verified), verified.slice(0, 200));
    const tampered = Buffer.from(readFileSync(join(dir, "x", "manifest.json"), "utf8").replace("pass.json", "pass.jsoN"));
    writeFileSync(join(dir, "tampered.json"), tampered);
    let rejected = false;
    try {
      execFileSync("openssl", ["smime", "-verify", "-binary", "-inform", "DER", "-in", join(dir, "x", "signature"), "-content", join(dir, "tampered.json"), "-CAfile", join(dir, "ca.pem"), "-purpose", "any", "-out", "/dev/null"], { stdio: "ignore" });
    } catch {
      rejected = true;
    }
    check("a changed manifest no longer verifies", rejected);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  console.log(failures ? `\n${failures} failed` : "\nall Apple Wallet pass checks passed");
  process.exit(failures ? 1 : 0);
})();
