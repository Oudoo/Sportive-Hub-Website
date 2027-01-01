// Run with npx tsx e2e/google-pass.test.ts. No accounts or network required.
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { jwtVerify } from "jose";
import type { LoyaltySettings } from "@/generated/prisma/client";
import {
  expireGoogleWalletObject, googleWalletObjectId, googleWalletSaveUrl,
  isGoogleWalletConfigured, syncGoogleWalletObject,
} from "@/lib/wallet/google";

const issuer = "1234567890123456789";
const email = "test@example.iam.gserviceaccount.com";
const base = "https://walletobjects.googleapis.com/walletobjects/v1/";
const tokenUrl = "https://oauth2.googleapis.com/token";
const classId = issuer + ".sportive_hub_rewards";
const objectId = issuer + ".SHM_TEST1234";
const member = {
  id: "test", fullName: "Test Member", memberCode: "SHM-TEST1234", referralCode: "FRIEND",
  loyaltyPoints: 75, lifetimePoints: 125, stampCount: 3,
};
const settings = { stampCardSize: 10, silverMin: 100, goldMin: 200 } as LoyaltySettings;

test("issue, reuse, refresh and close a Google Wallet card offline", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = {
    APP_URL: "https://admin.example.test/portal",
    DATABASE_URL: "mysql://test:test@localhost:3306/test",
    AUTH_SECRET: "test-only-secret-at-least-32-characters-long",
    GOOGLE_WALLET_ISSUER_ID: issuer,
    GOOGLE_WALLET_SA_EMAIL: email,
    GOOGLE_WALLET_SA_PRIVATE_KEY: privateKey.export({ format: "pem", type: "pkcs8" }).toString().replace(/\n/g, "\\n"),
  };
  const original = process.env;
  process.env = { ...original, ...env };
  t.after(() => { process.env = original; });

  const requests: string[] = [];
  const resources = new Map<string, Record<string, unknown>>();
  const accessToken = "mock-access-token";
  const sensitive = "sensitive-response-" + accessToken;
  let failure: "oauth" | "lookup" | "patch" | "network" | null = null;

  // Force two genuine concurrent saves to observe the same missing records.
  const waiting = new Map<string, () => void>();
  let conflicts = 0;
  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    if (url === tokenUrl) {
      assert.equal(init.method, "POST");
      assert.ok(init.body instanceof URLSearchParams);
      assert.equal(init.body.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
      const { payload } = await jwtVerify(init.body.get("assertion")!, publicKey, {
        algorithms: ["RS256"], issuer: email, audience: tokenUrl,
      });
      assert.equal(payload.scope, "https://www.googleapis.com/auth/wallet_object.issuer");
      assert.ok(payload.iat && payload.exp && payload.exp - payload.iat <= 3600);
      if (failure === "oauth") return Response.json({ error: sensitive }, { status: 401 });
      return Response.json({ access_token: accessToken });
    }
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer " + accessToken);
    assert.ok(url.startsWith(base));
    const [resource, id] = url.slice(base.length).split("/");
    assert.ok(resource === "loyaltyClass" || resource === "loyaltyObject");
    requests.push(`${init.method} ${resource}`);
    if (failure === "network") throw new Error(sensitive);
    if (init.method === "GET") {
      if (failure === "lookup") return new Response(sensitive, { status: 403 });
      assert.equal(init.body, undefined);
      if (resources.has(id)) return Response.json(resources.get(id));
      const release = waiting.get(id);
      if (release) release();
      else await new Promise<void>((resolve) => waiting.set(id, resolve));
      return new Response(null, { status: 404 });
    }
    const body = JSON.parse(String(init.body));
    if (init.method === "POST") {
      assert.equal(id, undefined);
      if (resources.has(body.id)) {
        conflicts++;
        return new Response(null, { status: 409 });
      }
      if (resource === "loyaltyClass") {
        assert.equal(body.id, classId);
        assert.equal(body.reviewStatus, "UNDER_REVIEW");
        assert.equal(body.programLogo.sourceUri.uri, "https://admin.example.test/icons/icon-512.png");
        assert.equal(body.multipleDevicesAndHoldersAllowedStatus, "ONE_USER_ALL_DEVICES");
        body.reviewStatus = "APPROVED";
        delete body.locations;
        body.programLogo.kind = "walletobjects#image";
      } else {
        assert.equal(resources.get(classId)?.reviewStatus, "APPROVED");
        assert.equal(body.classId, classId);
        assert.equal(body.id, objectId);
        assert.equal(body.barcode.value, "https://admin.example.test/admin/scanner?code=SHM-TEST1234");
        assert.equal(body.secondaryLoyaltyPoints.balance.string, "Silver");
        assert.equal(body.accountName, member.fullName);
      }
      resources.set(body.id, body);
      return Response.json(body);
    }
    assert.equal(init.method, "PATCH");
    assert.ok(resources.has(id));
    assert.equal(body.id, undefined);
    assert.equal(body.classId, undefined);
    if (failure === "patch") return new Response(sensitive, { status: 400 });
    if (resource === "loyaltyClass") {
      assert.equal(body.reviewStatus, "UNDER_REVIEW");
      body.reviewStatus = "APPROVED";
    }
    resources.set(id, { ...resources.get(id), ...body });
    return Response.json(resources.get(id));
  };
  t.mock.method(globalThis, "fetch", mockFetch);

  const save = () => googleWalletSaveUrl(member, settings, "Next reward");
  delete process.env.GOOGLE_WALLET_SA_PRIVATE_KEY;
  assert.equal(isGoogleWalletConfigured(), false);
  await assert.rejects(save, /not configured/);
  process.env.GOOGLE_WALLET_SA_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----invalid";
  assert.equal(isGoogleWalletConfigured(), false);
  process.env.GOOGLE_WALLET_SA_PRIVATE_KEY = env.GOOGLE_WALLET_SA_PRIVATE_KEY;
  assert.ok(isGoogleWalletConfigured());
  assert.equal(googleWalletObjectId(member.memberCode), objectId);

  const urls = await Promise.all([save(), save()]);
  assert.equal(conflicts, 2);
  assert.equal(resources.size, 2);
  for (const url of urls) {
    const prefix = "https://pay.google.com/gp/v/save/";
    assert.ok(url.startsWith(prefix) && url.length < 1800);
    const { payload } = await jwtVerify(url.slice(prefix.length), publicKey, {
      algorithms: ["RS256"], issuer: email, audience: "google",
    });
    assert.equal(payload.typ, "savetowallet");
    assert.deepEqual(payload.origins, ["admin.example.test"]);
    assert.deepEqual(payload.payload, { loyaltyObjects: [{ id: objectId }] });
    assert.ok(payload.iat && payload.exp && payload.exp - payload.iat === 600);
  }

  requests.length = 0;
  await save();
  assert.deepEqual(requests, ["GET loyaltyClass", "GET loyaltyObject"]);
  resources.get(classId)!.programName = "Old Name";
  resources.get(objectId)!.accountName = "Old name";
  await save();
  assert.deepEqual(requests.slice(2), ["GET loyaltyClass", "PATCH loyaltyClass", "GET loyaltyObject", "PATCH loyaltyObject"]);
  assert.equal(resources.get(classId)?.programName, "Sportive Hub Rewards");
  assert.equal(resources.get(objectId)?.accountName, member.fullName);

  resources.get(classId)!.reviewStatus = "REJECTED";
  await assert.rejects(save, /class requires review/);
  assert.equal(requests.at(-1), "GET loyaltyClass");
  resources.get(classId)!.reviewStatus = "APPROVED";
  resources.get(objectId)!.classId = "another-program";
  await assert.rejects(save, /active membership/);
  assert.equal(requests.at(-1), "GET loyaltyObject");
  resources.get(objectId)!.classId = classId;

  const saved = { ...member, isActive: true, googleWalletObjectId: objectId, loyaltyPoints: 111 };
  await syncGoogleWalletObject(saved, settings, null);
  assert.deepEqual(resources.get(objectId)?.loyaltyPoints, { label: "Points", balance: { int: 111 } });

  await syncGoogleWalletObject({ ...saved, isActive: false }, settings, null);
  assert.equal(resources.get(objectId)?.state, "INACTIVE");
  await syncGoogleWalletObject({ ...saved, fullName: "Renamed member" }, settings, null);
  assert.equal(resources.get(objectId)?.state, "ACTIVE");
  assert.equal(resources.get(objectId)?.accountName, "Renamed member");

  const logs: string[] = [];
  t.mock.method(console, "error", (...args: unknown[]) => logs.push(args.join(" ")));
  for (failure of ["oauth", "lookup", "patch", "network"] as const) {
    await assert.rejects(save, (error: Error) => {
      assert.match(error.message, /^Google Wallet/);
      assert.ok(!String(error.stack).includes(accessToken));
      assert.ok(!String(error.stack).includes(member.memberCode));
      return true;
    });
  }
  failure = "patch";
  await syncGoogleWalletObject(saved, settings, null);
  await expireGoogleWalletObject(objectId);
  assert.equal(logs.length, 2);
  assert.ok(!logs.join(" ").includes(accessToken));

  failure = null;
  await expireGoogleWalletObject(objectId);
  assert.equal(resources.get(objectId)?.state, "EXPIRED");
  assert.equal(resources.get(objectId)?.accountId, "closed");
  assert.deepEqual(resources.get(objectId)?.textModulesData, []);
  await syncGoogleWalletObject(saved, settings, null);
  assert.equal(resources.get(objectId)?.accountName, "Closed membership");
  await assert.rejects(save, /active membership/);
  assert.equal(resources.get(objectId)?.state, "EXPIRED");
});
