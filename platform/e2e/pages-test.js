// Browser smoke test: every page renders without console errors or CSP violations.
// Usage: node pages-test.js http://127.0.0.1:3100 <admin email> <admin password> <patient email> <patient password>
const { chromium } = require("playwright");
const [, , base, adminEmail, adminPassword, patientEmail, patientPassword] = process.argv;
const results = [];
const check = (name, ok, info = "") => { results.push(ok); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : `  [${String(info).slice(0, 300)}]`)); };

async function instrument(page, errors, violations) {
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/status of (401|403|404|422|429)/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__cspViolations.push(e.violatedDirective + " " + e.blockedURI));
  });
  page.on("framenavigated", async () => {});
  page.collectViolations = async () => { const v = await page.evaluate(() => window.__cspViolations || []).catch(() => []); violations.push(...v); };
}

async function visit(page, path, mustContain) {
  const response = await page.goto(base + path, { waitUntil: "networkidle" });
  await page.collectViolations();
  const text = await page.textContent("body").catch(() => "");
  const csp = response.headers()["content-security-policy"] || "";
  check(`${path} renders`, response.status() === 200 && text.includes(mustContain) && csp.includes("nonce-"), `${response.status()} csp=${csp.slice(0, 40)} text=${text.slice(0, 120)}`);
}

async function login(page, email, password) {
  await page.goto(base + "/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const violations = [];

  // Admin
  let ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  let page = await ctx.newPage();
  await instrument(page, errors, violations);
  await login(page, adminEmail, adminPassword);
  check("admin login lands on /admin", page.url().endsWith("/admin"), page.url());
  await visit(page, "/admin", "Security, last 24 hours");
  await visit(page, "/admin/loyalty", "How the programme works");
  await visit(page, "/admin/loyalty/rewards", "Rewards catalogue");
  await visit(page, "/admin/loyalty/redemptions", "Vouchers");
  await visit(page, "/admin/loyalty/referrals", "Leaderboard");
  await visit(page, "/admin/loyalty/ledger", "Every points movement");
  await visit(page, "/admin/loyalty/settings", "Programme rules");
  await visit(page, "/admin/integrations", "Connecting ClinicMind");
  await visit(page, "/admin/activity", "Activity log");
  await visit(page, "/admin/scanner", "Scan the member");
  await visit(page, "/admin/packs", "Sell a pack");
  await visit(page, "/admin/crm", "Regulars");
  await visit(page, "/admin/partners", "Partner perks");
  await visit(page, "/admin/team", "Add a team member");
  await visit(page, "/admin/patients", "Add member");
  // open the first patient
  await page.click("table a[href^='/admin/patients/']");
  await page.waitForURL("**/admin/patients/*");
  await page.collectViolations();
  const detail = await page.textContent("body");
  check("patient detail shows loyalty, security, packs and vouchers", /Sign-in & security/.test(detail) && /Vouchers/.test(detail) && /Course packs & perks/.test(detail) && /Stamp card/.test(detail) && /Wallet link/.test(detail), detail.slice(0, 200));
  // the scanner opens a member from the URL (what the wallet QR encodes)
  const memberCode = (detail.match(/SHM-[A-Z0-9]{8}/) || [])[0];
  await page.goto(base + "/admin/scanner?code=" + memberCode, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Log session", { timeout: 20000 });
  await page.collectViolations();
  check("scanner loads the member from the QR link with one Log session button", (await page.textContent("body")).includes(memberCode));
  // create an API key through the UI
  await page.goto(base + "/admin/integrations");
  await page.click("text=Create API key");
  await page.fill("#key-name", "UI test key");
  await page.click("button:has-text('Create key')");
  await page.waitForSelector("text=Copy it now");
  const keyText = await page.textContent("[role=status] code");
  check("API key created from the UI and shown once", /^shk_live_/.test(keyText || ""), keyText);
  // rewards form: add and hide a reward
  await page.goto(base + "/admin/loyalty/rewards");
  await page.click("text=Add reward");
  await page.fill("#rw-name", "UI test reward");
  await page.fill("#rw-cost", "15");
  await page.click("form button[type=submit]:has-text('Add reward')");
  await page.waitForSelector("text=Reward added");
  // The list re-renders a moment after the confirmation: wait for the new row itself.
  const listed = await page.locator("table >> text=UI test reward").first().waitFor({ timeout: 10000 }).then(() => true, () => false);
  check("reward added from the UI and listed", listed);
  await visit(page, "/account", "Two-factor sign-in");
  await visit(page, "/docs", "Integration API");
  await ctx.close();

  // Admin on a phone: no page may scroll sideways (long patient names in dropdowns, wide tables).
  ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  page = await ctx.newPage();
  await login(page, adminEmail, adminPassword);
  const phoneWide = [];
  for (const path of ["/admin", "/admin/scanner", "/admin/sessions", "/admin/patients", "/admin/packs", "/admin/crm", "/admin/qr", "/admin/loyalty", "/admin/loyalty/rewards", "/admin/loyalty/redemptions", "/admin/loyalty/referrals", "/admin/loyalty/ledger", "/admin/loyalty/settings", "/admin/partners", "/admin/team", "/admin/updates", "/admin/integrations", "/admin/activity", "/account", "/docs"]) {
    await page.goto(base + path, { waitUntil: "networkidle" });
    const [sw, vw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    if (sw > vw) phoneWide.push(`${path} ${sw}/${vw}`);
  }
  check("admin pages fit a 360px phone without sideways scrolling", phoneWide.length === 0, phoneWide.join(", "));
  await ctx.close();

  // Patient
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  page = await ctx.newPage();
  await instrument(page, errors, violations);
  await login(page, patientEmail, patientPassword);
  check("patient login lands on /portal/wallet", page.url().endsWith("/portal/wallet"), page.url());
  await visit(page, "/portal/wallet", "Your stamp card");
  check("wallet has no check-in or WhatsApp buttons", (await page.locator("button:has-text(\"I'm here\"), a:has-text('Book on WhatsApp')").count()) === 0);
  // check in by scanning the room QR (opens the wallet with the room filled in)
  await page.goto(base + "/portal/wallet?checkin=SHEIKH_ZAYED&room=2&via=qr");
  await page.waitForSelector("dialog[open]");
  await page.click("dialog[open] button:has-text(\"Yes, I'm here\")");
  await page.waitForSelector("text=/checked in/i", { timeout: 15000 });
  await page.collectViolations();
  check("member checks in from the room QR", /checked in|front desk knows/i.test(await page.textContent("body")));
  await visit(page, "/portal", "Your stamp card");
  check("/portal opens the wallet (no overview page)", page.url().endsWith("/portal/wallet"), page.url());
  check("no Overview in the member menu", (await page.locator("header a:has-text('Overview')").count()) === 0);
  await visit(page, "/portal/rewards", "Spend your points");
  await visit(page, "/portal/refer", "How it works");
  await visit(page, "/portal/activity", "Activity");
  await visit(page, "/account", "Two-factor sign-in");
  // redeem the cheapest reward in the portal
  await page.goto(base + "/portal/rewards");
  page.once("dialog", (d) => d.accept());
  const redeem = page.locator("button:has-text('Redeem')").first();
  if (await redeem.count()) {
    await redeem.click();
    await page.waitForSelector("text=Show this code at the front desk", { timeout: 15000 });
    check("patient redeemed a reward and got a voucher", /RW-[A-Z0-9]{8}/.test(await page.textContent("body")));
  } else {
    check("patient redeemed a reward and got a voucher", false, "no redeemable reward");
  }
  await ctx.close();

  // Signed-out pages
  ctx = await browser.newContext();
  page = await ctx.newPage();
  await instrument(page, errors, violations);
  await visit(page, "/login", "Sign in");
  await visit(page, "/register", "Create your account");
  await visit(page, "/join", "Join Sportive Hub rewards");
  await visit(page, "/verify/PT-NOPE0000", "No coupon with that code");
  await visit(page, "/login?link=expired", "wallet link no longer works");
  await visit(page, "/welcome?token=bad", "This link has expired");
  await visit(page, "/offline", "offline");
  const r = await page.goto(base + "/admin");
  check("signed-out /admin redirects to login", r.url().includes("/login?next=%2Fadmin"), r.url());
  await ctx.close();

  await browser.close();
  check("no CSP violations on any page", violations.length === 0, violations.join(" | "));
  check("no browser errors on any page", errors.length === 0, errors.join(" | "));
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed}/${results.length} page checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("test crashed:", e); process.exit(1); });
