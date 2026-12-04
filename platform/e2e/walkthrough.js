// Role x module walkthrough (visitor, member, staff, admin) on desktop 1440x900 and iPhone 13,
// through the normal UI. Every action checks its result; screenshots go to <out dir>.
// Usage: node e2e/walkthrough.js <base> <admin email> <admin password> [ledger.json] [out dir]
// With a PEA-X ledger skeleton (scripts/browser_coverage.py) it also fills <ledger>.filled.json.
const fs = require("fs");
const { chromium, devices } = require("playwright");
const [, , base, adminEmail, adminPassword, skeletonPath, out] = process.argv;
const ledger = skeletonPath ? JSON.parse(fs.readFileSync(skeletonPath, "utf8")) : { cells: [] };
const outDir = out || "e2e-artifacts/walkthrough";
fs.mkdirSync(outDir, { recursive: true });
let failures = 0;

const ROLES = { visitor: "Visitor (signed out)", member: "Member", staff: "Staff", admin: "Admin" };
const MOD = { join: "Join (reception QR)", login: "Sign in", wallet: "Wallet", checkin: "Room check-in", scanner: "Scanner", qr: "Print QR codes", record: "Member record (erase)", errors: "Error pages" };
const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: { ...devices["iPhone 13"] },
};
const rand = () => Math.floor(Math.random() * 9000) + 1000;
const phone = () => `0109${String(rand()).padStart(4, "0")}${String(rand()).slice(0, 3)}`;
const arabic = (s) => s.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

function cell(role, module, viewport) {
  let c = ledger.cells.find((x) => x.role === role && x.module === module && x.viewport === viewport);
  if (!c && skeletonPath) throw new Error(`no cell ${role} / ${module} / ${viewport}`);
  if (!c) ledger.cells.push((c = { role, module, viewport, planned_actions: [], actions: [] }));
  c.applicability = "applicable";
  return c;
}

async function act(page, view, role, module, id, fn) {
  const c = cell(role, module, view);
  c.planned_actions.push(id);
  const shot = `${outDir}/${view}-${role.split(" ")[0].toLowerCase()}-${id}.png`;
  try {
    const note = await fn();
    await page.screenshot({ path: shot }).catch(() => {});
    c.actions.push({ id, outcome: "pass", evidence_ref: `${shot}${note ? " · " + note : ""}` });
    console.log(`PASS ${view} ${role} / ${module} / ${id}${note ? "  " + note : ""}`);
  } catch (e) {
    await page.screenshot({ path: shot }).catch(() => {});
    failures++;
    c.actions.push({ id, outcome: "fail", evidence_ref: `${shot} · ${String(e.message).split("\n")[0].slice(0, 200)}` });
    console.log(`FAIL ${view} ${role} / ${module} / ${id}  ${String(e.message).split("\n")[0].slice(0, 200)}`);
  }
}

const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
async function noHScroll(page) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw <= cw + 1, `horizontal scroll: ${sw} > ${cw}`);
}
async function path(page) {
  return new URL(page.url()).pathname + new URL(page.url()).search;
}

async function apiLogin(request, email, password) {
  const r = await request.post(base + "/api/auth/login", { data: { email, password }, headers: { Origin: base } });
  expect(r.ok(), `login ${r.status()}`);
}

(async () => {
  const browser = await chromium.launch();
  // one staff account for this run, created by the admin through the team API
  const setup = await (await browser.newContext()).request;
  await apiLogin(setup, adminEmail, adminPassword);
  const staffEmail = `pea-staff-${rand()}@example.test`;
  const staffPassword = `Staff-${rand()}-${rand()}-Pea!`;
  const team = await setup.post(base + "/api/admin/team", { data: { fullName: "PEA Front Desk", email: staffEmail, role: "STAFF", preferredBranch: "SHEIKH_ZAYED" }, headers: { Origin: base } });
  const teamBody = await team.json();
  const token = teamBody.invite.url.split("token=")[1];
  const accepted = await setup.post(base + "/api/auth/invite", { data: { token, password: staffPassword }, headers: { Origin: base } });
  expect(accepted.ok(), `staff invite ${accepted.status()}`);
  const errors = [];

  for (const [view, opts] of Object.entries(VIEWS)) {
    const memberPhone = phone();
    let memberName = `PEA Member ${view}`;
    let memberCode = null;
    let memberId = null;

    // ---------- Visitor (signed out) ----------
    {
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`${view} visitor: ${e.message}`));
      const R = ROLES.visitor;
      await act(page, view, R, MOD.join, "join.view_one_language_branch", async () => {
        await page.goto(base + "/join?source=qr&branch=SHEIKH_ZAYED");
        await page.getByRole("heading", { name: "Join Sportive Hub rewards" }).waitFor();
        expect((await page.getByText("انضم لمكافآت سبورتيف هب").count()) === 0, "Arabic shown with English");
        expect((await page.locator("input[name=preferredBranch]").inputValue()) === "SHEIKH_ZAYED", "branch from the QR not carried");
        await noHScroll(page);
      });
      await act(page, view, R, MOD.join, "join.arabic_first_toggle", async () => {
        await page.getByRole("link", { name: "عربي" }).click();
        await page.waitForURL(/lang=ar/);
        expect((await page.locator("form").getAttribute("dir")) === "rtl", "form is not right to left");
        expect((await page.locator("input[name=preferredBranch]").inputValue()) === "SHEIKH_ZAYED", "branch lost when switching language");
        await page.getByText("رقم الموبايل").first().waitFor();
        expect((await page.getByText("Mobile number").count()) === 0, "English shown with Arabic");
        await noHScroll(page);
        await page.getByRole("link", { name: "English" }).click();
        await page.waitForURL(/lang=en/);
        await page.getByText("Mobile number").first().waitFor();
        expect((await page.locator("input[name=preferredBranch]").inputValue()) === "SHEIKH_ZAYED", "branch lost switching back");
      });
      await act(page, view, R, MOD.join, "join.privacy_notice", async () => {
        const href = await page.getByRole("link", { name: "privacy notice" }).getAttribute("href");
        expect(href === "/privacy?lang=en", `privacy link ${href}`);
        const p = await page.context().newPage();
        await p.goto(base + href);
        await p.getByRole("heading", { name: "Your privacy" }).waitFor();
        expect((await p.getByRole("heading", { name: "خصوصيتك" }).count()) === 0, "Arabic shown with English");
        await p.getByText(/Law No\. 151 of 2020/).waitFor();
        await noHScroll(p);
        await p.getByRole("link", { name: "عربي" }).click();
        await p.getByRole("heading", { name: "خصوصيتك" }).waitFor();
        await noHScroll(p);
        await p.close();
      });
      await act(page, view, R, MOD.join, "join.only_name_and_mobile", async () => {
        expect((await page.locator("button[aria-pressed]").count()) === 0, "body-area chips still shown");
        expect((await page.locator("form select").count()) === 0, "branch dropdown still shown");
        expect((await page.getByText(/What are you working on/i).count()) === 0, "body-area question still shown");
        await page.locator("#fullName").waitFor();
        await page.locator("#phone").waitFor();
      });
      await act(page, view, R, MOD.join, "join.more_fields", async () => {
        await page.getByRole("button", { name: /referral code or want to add an email/i }).click();
        await page.locator("#referralCode").waitFor();
        await page.locator("#email").waitFor();
      });
      await act(page, view, R, MOD.join, "join.required_fields_block_submit", async () => {
        await page.getByRole("button", { name: /Join & open my wallet/ }).click();
        await page.waitForTimeout(400);
        expect((await path(page)).startsWith("/join"), "left the page with empty fields");
        expect(!(await page.locator("#fullName").evaluate((el) => el.validity.valid)), "name not flagged as required");
      });
      await act(page, view, R, MOD.join, "join.invalid_number_message", async () => {
        await page.fill("#fullName", "PEA Typo");
        await page.fill("#phone", "12345678");
        await page.getByRole("button", { name: /Join & open my wallet/ }).click();
        await page.getByText(/Enter a valid mobile number/).first().waitFor();
        expect((await page.getByText(/اكتب رقم موبايل صحيح/).count()) === 0, "Arabic error shown on the English page");
      });
      await act(page, view, R, MOD.join, "join.submit_arabic_digits_opens_wallet", async () => {
        await page.fill("#fullName", memberName);
        await page.fill("#phone", arabic(memberPhone));
        await page.getByRole("button", { name: /Join & open my wallet/ }).click();
        await page.waitForURL(/\/portal\/wallet/, { timeout: 20000 });
        await page.locator(`text=${memberName} >> visible=true`).first().waitFor();
        const code = await page.locator("text=/SHM-[A-Z0-9]+/ >> visible=true").first().textContent().catch(() => null);
        memberCode = code ? code.match(/SHM-[A-Z0-9]+/)[0] : null;
        await noHScroll(page);
        return memberCode ? `member ${memberCode}` : "member code not visible";
      });
      const memberState = await ctx.storageState();
      await ctx.close();

      const ctx2 = await browser.newContext(opts);
      const p2 = await ctx2.newPage();
      p2.on("pageerror", (e) => errors.push(`${view} visitor: ${e.message}`));
      await act(p2, view, R, MOD.login, "login.wrong_password_error", async () => {
        await p2.goto(base + "/login");
        await p2.fill("#email", "nobody@example.test");
        await p2.fill("#password", "wrong-password-123");
        await p2.click("button[type=submit]");
        await p2.locator("[role=status]").first().waitFor();
        expect((await path(p2)).startsWith("/login"), "left login");
        await noHScroll(p2);
      });
      await act(p2, view, R, MOD.login, "login.join_link", async () => {
        await p2.goto(base + "/login");
        await p2.getByRole("link", { name: /Join with your mobile number/ }).click();
        await p2.waitForURL(/\/join/);
      });
      await act(p2, view, R, MOD.wallet, "wallet.signed_out_guidance", async () => {
        await p2.goto(base + "/portal/wallet");
        await p2.waitForURL(/\/login/);
        await p2.getByText(/there is no password/).waitFor();
        await p2.getByRole("link", { name: /Send me my wallet link on WhatsApp/ }).waitFor();
      });
      await act(p2, view, R, MOD.checkin, "checkin.signed_out_guidance", async () => {
        await p2.goto(base + "/portal/wallet?checkin=SHEIKH_ZAYED&room=3&via=qr");
        await p2.waitForURL(/\/login/);
        await p2.getByText(/Checking in for your session/).waitFor();
        expect((await p2.getByText(/جاي لجلستك/).count()) === 0, "Arabic shown with English");
        await noHScroll(p2);
        await p2.getByRole("link", { name: "عربي" }).click();
        await p2.getByText(/جاي لجلستك/).waitFor();
        expect((await p2.getByText(/Checking in for your session/).count()) === 0, "English shown with Arabic");
        expect((await p2.getByText("Password", { exact: true }).count()) === 0, "English sign-in form on the Arabic page");
        await p2.fill("#email", "nobody@example.test");
        await p2.fill("#password", "wrong-password-123");
        await p2.getByRole("button", { name: "تسجيل الدخول" }).click();
        await p2.getByText("الإيميل أو الباسورد غلط.").waitFor();
      });
      await act(p2, view, R, MOD.checkin, "checkin.short_link_forwards", async () => {
        await p2.goto(base + "/checkin?branch=SHEIKH_ZAYED&room=5&via=qr");
        await p2.waitForURL(/\/login\?next=%2Fportal%2Fwallet%3Fcheckin%3DSHEIKH_ZAYED%26room%3D5/);
        await p2.getByText(/Checking in for your session/).waitFor();
        await p2.goto(base + "/portal/wallet?checkin=SHEIKH_ZAYED&room=3&via=qr");
        await p2.waitForURL(/\/login/);
      });
      await act(p2, view, R, MOD.checkin, "checkin.join_then_check_in", async () => {
        await p2.getByRole("link", { name: /Not a member yet/ }).click();
        await p2.waitForURL(/\/join/);
        await p2.getByText(/your check-in opens right after/).waitFor();
        expect((await p2.locator("input[name=preferredBranch]").inputValue()) === "SHEIKH_ZAYED", "branch lost");
        await p2.fill("#fullName", `PEA Walk-in ${view}`);
        await p2.fill("#phone", phone());
        await p2.getByRole("button", { name: /Join & open my wallet/ }).click();
        await p2.waitForURL(/\/portal\/wallet\?checkin=SHEIKH_ZAYED/, { timeout: 20000 });
        await p2.getByRole("button", { name: /Yes, I'm here/ }).click();
        await p2.getByText(/You're checked in at room 3/).waitFor();
      });
      await ctx2.close();

      const ctx3 = await browser.newContext(opts);
      const p3 = await ctx3.newPage();
      await act(p3, view, R, MOD.scanner, "scanner.requires_sign_in", async () => {
        await p3.goto(base + "/admin/scanner");
        await p3.waitForURL(/\/login\?next=%2Fadmin%2Fscanner/);
      });
      await act(p3, view, R, MOD.qr, "printqr.requires_sign_in", async () => {
        await p3.goto(base + "/admin/qr");
        await p3.waitForURL(/\/login/);
        await p3.goto(base + "/print/qr?kind=join");
        await p3.waitForURL(/\/login/);
      });
      await act(p3, view, R, MOD.record, "record.requires_sign_in", async () => {
        await p3.goto(base + "/admin/patients");
        await p3.waitForURL(/\/login\?next=%2Fadmin%2Fpatients/);
      });
      await act(p3, view, R, MOD.errors, "errors.404_branded_way_back", async () => {
        const r = await p3.goto(base + "/an-old-link");
        expect(r.status() === 404, `status ${r.status()}`);
        await p3.getByText("This page isn't here").waitFor();
        expect((await p3.getByText("الصفحة دي مش موجودة").count()) === 0, "Arabic shown with English");
        await noHScroll(p3);
        const arPhone = await browser.newContext({ ...opts, locale: "ar-EG" });
        const pa = await arPhone.newPage();
        await pa.goto(base + "/an-old-link");
        await pa.getByText("الصفحة دي مش موجودة").waitFor();
        expect((await pa.getByText("This page isn't here").count()) === 0, "English shown on an Arabic phone");
        await arPhone.close();
        await p3.getByRole("link", { name: /Join Sportive Hub rewards/ }).click();
        await p3.waitForURL(/\/join/);
      });
      await ctx3.close();

      // ---------- Member ----------
      const mctx = await browser.newContext({ ...opts, storageState: memberState });
      const mp = await mctx.newPage();
      mp.on("pageerror", (e) => errors.push(`${view} member: ${e.message}`));
      const M = ROLES.member;
      await act(mp, view, M, MOD.join, "join.member_goes_to_wallet", async () => {
        await mp.goto(base + "/join?source=qr&branch=SHEIKH_ZAYED");
        await mp.waitForURL(/\/portal/);
      });
      await act(mp, view, M, MOD.login, "login.page_renders_for_member", async () => {
        await mp.goto(base + "/login");
        await mp.locator("#email").waitFor();
      });
      await act(mp, view, M, MOD.wallet, "wallet.view", async () => {
        await mp.goto(base + "/portal/wallet");
        await mp.locator(`text=${memberName} >> visible=true`).first().waitFor();
        await mp.getByRole("link", { name: "All rewards" }).waitFor();
        for (const gone of ["Your home exercises", "Your wallet, everywhere", "Course packs", "Your vouchers", "No vouchers waiting", "No active pack"]) {
          expect((await mp.getByText(gone).count()) === 0, `"${gone}" still on the wallet`);
        }
        await noHScroll(mp);
      });
      await act(mp, view, M, MOD.wallet, "wallet.no_checkin_or_whatsapp_buttons", async () => {
        // Removed at the clinic's request: check-in happens by scanning the room QR.
        expect((await mp.getByRole("button", { name: /I'm here/i }).count()) === 0, "check-in button still shown");
        expect((await mp.getByRole("link", { name: /Book on WhatsApp/i }).count()) === 0, "WhatsApp button still shown");
      });
      await act(mp, view, M, MOD.checkin, "checkin.room_qr_confirm", async () => {
        await mp.goto(base + "/portal/wallet?checkin=SHEIKH_ZAYED&room=4&via=qr");
        await mp.getByRole("button", { name: /Yes, I'm here/ }).click();
        await mp.getByText(/You're checked in at room 4|already checked in/).waitFor();
      });
      await act(mp, view, M, MOD.scanner, "scanner.member_blocked", async () => {
        await mp.goto(base + "/admin/scanner");
        await mp.waitForURL(/\/portal/);
      });
      await act(mp, view, M, MOD.qr, "printqr.member_blocked", async () => {
        await mp.goto(base + "/admin/qr");
        await mp.waitForURL(/\/portal/);
        const r = await mp.request.get(base + "/api/admin/qr?kind=join");
        expect(r.status() === 403, `api ${r.status()}`);
      });
      await act(mp, view, M, MOD.record, "record.member_blocked", async () => {
        await mp.goto(base + "/admin/patients");
        await mp.waitForURL(/\/portal/);
        const me = await (await mp.request.get(base + "/api/me")).json();
        memberId = (me.user ?? me).id;
        const r = await mp.request.post(base + `/api/admin/patients/${memberId}/erase`, { data: { confirm: memberCode ?? "x" }, headers: { Origin: base } });
        expect(r.status() === 403, `erase as member -> ${r.status()}`);
      });
      await act(mp, view, M, MOD.errors, "errors.404_member", async () => {
        const r = await mp.goto(base + "/portal/not-a-page");
        expect(r.status() === 404, `status ${r.status()}`);
        await mp.getByText("This page isn't here").waitFor();
      });
      await mctx.close();
    }

    // ---------- Staff and Admin ----------
    for (const [key, email, password] of [["staff", staffEmail, staffPassword], ["admin", adminEmail, adminPassword]]) {
      const R = ROLES[key];
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`${view} ${key}: ${e.message}`));
      await act(page, view, R, MOD.login, `login.${key}_lands_home`, async () => {
        await page.goto(base + "/login");
        await page.fill("#email", email);
        await page.fill("#password", password);
        await page.click("button[type=submit]");
        await page.waitForURL(key === "staff" ? /\/admin\/scanner/ : /\/admin(\/|$|\?)/, { timeout: 20000 });
      });
      await act(page, view, R, MOD.join, "join.staff_preview_not_redirect", async () => {
        await page.goto(base + "/join?source=qr&branch=SHEIKH_ZAYED");
        expect((await path(page)).startsWith("/join"), `redirected to ${await path(page)}`);
        await page.getByText(/This is the client sign-up page/).waitFor();
        expect(await page.getByRole("button", { name: /preview/i }).isDisabled(), "submit not disabled");
        await noHScroll(page);
      });
      await act(page, view, R, MOD.wallet, "wallet.team_member_view", async () => {
        const r = await page.goto(base + "/portal/wallet");
        expect(r.status() < 500, `status ${r.status()}`);
        await page.locator("main").first().waitFor();
        return `status ${r.status()} at ${await path(page)}`;
      });
      await act(page, view, R, MOD.checkin, "checkin.team_member_room_qr", async () => {
        const r = await page.goto(base + "/portal/wallet?checkin=SHEIKH_ZAYED&room=2&via=qr");
        expect(r.status() < 500, `status ${r.status()}`);
        return `status ${r.status()} at ${await path(page)}`;
      });
      await act(page, view, R, MOD.scanner, "scanner.lookup_member_by_code", async () => {
        await page.goto(base + "/admin/scanner");
        const input = page.getByLabel("Code or search");
        await input.fill(memberCode ?? memberPhone);
        await page.getByRole("button", { name: "Look up" }).click();
        await page.locator(`text=${memberName} >> visible=true`).first().waitFor({ timeout: 15000 });
        await noHScroll(page);
      });
      await act(page, view, R, MOD.scanner, "scanner.send_wallet_link", async () => {
        await page.getByRole("button", { name: "Send wallet link" }).click();
        const href = await page.getByRole("link", { name: /Open WhatsApp/ }).getAttribute("href");
        expect(href.startsWith("https://wa.me/20" + memberPhone.slice(1) + "?text="), `WhatsApp link ${href.slice(0, 40)}`);
        expect(decodeURIComponent(href).includes("/m/"), "message has no wallet link");
      });
      await act(page, view, R, MOD.scanner, "scanner.member_shows_checked_in", async () => {
        await page.getByText(/Checked in · room 4/).first().waitFor({ timeout: 8000 });
      });
      await act(page, view, R, MOD.scanner, "scanner.search_arabic_digits_fragment", async () => {
        await page.goto(base + "/admin/scanner");
        const input = page.getByLabel("Code or search");
        await input.fill(arabic(memberPhone.slice(0, 8)));
        await page.locator(`text=${memberName} >> visible=true`).first().waitFor({ timeout: 15000 });
      });
      await act(page, view, R, MOD.scanner, "scanner.waiting_list_shows_walk_in", async () => {
        await page.goto(base + "/admin/scanner");
        await page.getByText("Waiting · checked in").waitFor();
        await page.getByText(new RegExp(`PEA Walk-in ${view}`)).first().waitFor({ timeout: 10000 });
      });
      await act(page, view, R, MOD.qr, "printqr.view_preview", async () => {
        await page.goto(base + "/admin/qr");
        await page.getByText("1 · Reception: sign-up QR").waitFor();
        await page.getByText("Scan to join.").first().waitFor();
        await noHScroll(page);
      });
      await act(page, view, R, MOD.qr, "printqr.branch_chip", async () => {
        await page.getByRole("link", { name: "Almaza Bay" }).first().click();
        await page.waitForURL(/branch=ALMAZA_BAY/);
        await page.getByText(/branch=ALMAZA_BAY/).first().waitFor();
      });
      await act(page, view, R, MOD.qr, "printqr.try_it_opens_preview", async () => {
        const href = await page.getByRole("link", { name: "Try it" }).getAttribute("href");
        const target = new URL(href);
        expect(target.pathname === "/join" && target.searchParams.get("source") === "qr" && target.searchParams.get("branch") === "ALMAZA_BAY", `Try it -> ${href}`);
        const popup = await page.context().newPage();
        await popup.goto(base + target.pathname + target.search);
        await popup.getByText(/This is the client sign-up page/).waitFor();
        await popup.close();
        return `href ${href} (production APP_URL; same path opened on the test build)`;
      });
      await act(page, view, R, MOD.qr, "printqr.poster_print_page", async () => {
        const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "Print A4 poster" }).click()]);
        await popup.waitForLoadState();
        expect((await popup.locator(".sheet").count()) === 1, "not one sheet");
        await popup.close();
      });
      await act(page, view, R, MOD.qr, "printqr.svg_download", async () => {
        const r = await page.request.get(base + "/api/admin/qr?kind=join&branch=ALMAZA_BAY");
        expect(r.status() === 200 && (r.headers()["content-type"] || "").includes("svg"), `status ${r.status()}`);
        expect((r.headers()["x-qr-target"] || "").includes("branch=ALMAZA_BAY"), "wrong target");
      });
      await act(page, view, R, MOD.qr, "printqr.room_count_update", async () => {
        await page.goto(base + "/admin/qr?branch=SHEIKH_ZAYED");
        await page.fill("input[name=rooms]", "6");
        await page.getByRole("button", { name: "Update" }).click();
        await page.getByRole("link", { name: /Print 6 room cards \(2 A4 sheets\)/ }).waitFor();
      });
      if (key === "staff") {
        await act(page, view, R, MOD.record, "record.staff_cannot_erase", async () => {
          await page.goto(base + `/admin/patients/${memberId}`);
          await page.locator(`text=${memberName} >> visible=true`).first().waitFor();
          expect((await page.getByText("Delete at the member's request").count()) === 0, "staff see the erase card");
          const r = await page.request.post(base + `/api/admin/patients/${memberId}/erase`, { data: { confirm: memberCode }, headers: { Origin: base } });
          expect(r.status() === 403, `erase as staff -> ${r.status()}`);
        });
      } else {
        await act(page, view, R, MOD.record, "record.admin_erases_member", async () => {
          const guest = await browser.newContext();
          const joined = await guest.request.post(base + "/api/loyalty/join", { data: { fullName: `PEA Erase ${view}`, phone: phone(), source: "qr" }, headers: { Origin: base, "X-Forwarded-For": "192.0.2.50" } });
          const body = await joined.json();
          expect(joined.status() === 201, `join ${joined.status()}`);
          await page.goto(base + `/admin/patients/${body.user.id}`);
          await page.getByRole("button", { name: /Erase this member/ }).click();
          await page.fill("#confirm", "WRONG");
          await page.getByRole("button", { name: "Erase for good" }).click();
          await page.getByText(`Type ${body.user.memberCode} to confirm`).first().waitFor();
          await page.fill("#confirm", body.user.memberCode.toLowerCase());
          await page.getByRole("button", { name: "Erase for good" }).click();
          await page.getByText(/The name, number, email, session notes and device details are gone/).first().waitFor();
          await page.reload();
          await page.getByText("Erased at the member's request").waitFor();
          const wallet = await guest.request.get(base + "/portal/wallet", { maxRedirects: 0 });
          expect([302, 303, 307, 308].includes(wallet.status()), `erased member's phone still opens the wallet (${wallet.status()})`);
          const look = await page.request.post(base + "/api/admin/scanner/inspect", { data: { code: body.user.memberCode }, headers: { Origin: base } });
          expect(look.status() === 409, `scanner on an erased code -> ${look.status()}`);
          await guest.close();
        });
      }
      await act(page, view, R, MOD.errors, "errors.404_team", async () => {
        const r = await page.goto(base + "/admin/not-a-page");
        expect(r.status() === 404, `status ${r.status()}`);
        await page.getByText("This page isn't here").waitFor();
      });
      if (key === "staff") {
        await act(page, view, R, MOD.login, "login.staff_cannot_open_admin_only", async () => {
          await page.goto(base + "/admin/team");
          expect(!(await path(page)).startsWith("/admin/team"), "staff opened the team page");
          const r = await page.request.get(base + "/api/admin/team");
          expect(r.status() === 403, `api ${r.status()}`);
        });
      }
      await ctx.close();
    }
  }

  for (const c of ledger.cells) {
    if (c.applicability === "applicable") {
      c.discovery = "complete";
      c.discovery_ref = `walkthrough.js scoped inventory: ${c.planned_actions.join(", ")}`;
    }
  }
  if (skeletonPath) fs.writeFileSync(skeletonPath.replace(/\.json$/, ".filled.json"), JSON.stringify(ledger, null, 2) + "\n");
  const total = ledger.cells.reduce((n, c) => n + c.actions.length, 0);
  console.log("page errors:", errors.length ? errors.join(" | ") : "none");
  console.log(`${total - failures}/${total} walkthrough actions passed`);
  await browser.close();
  process.exit(failures || errors.length ? 1 : 0);
})().catch((e) => {
  console.error("crashed:", e);
  process.exit(1);
});
