// WCAG 2.1 AA audit with axe-core on the client and front-desk screens.
// Usage: node e2e/a11y.js <base> <admin email> <admin password> [axe.min.js] [out.json]   (needs playwright and axe-core)
const fs = require("fs");
const { chromium, devices } = require("playwright");
const [, , base, adminEmail, adminPassword, axePath, out] = process.argv;
const axe = fs.readFileSync(axePath || require.resolve("axe-core/axe.min.js"), "utf8");
(async () => {
  const b = await chromium.launch();
  const opts = { ...devices["iPhone 13"], deviceScaleFactor: 1, bypassCSP: true };
  const visitor = await b.newContext(opts);
  const member = await b.newContext(opts);
  const admin = await b.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true });
  const phone = "0109" + String(Date.now()).slice(-7);
  const j = await member.request.post(base + "/api/loyalty/join", { data: { fullName: "Axe Member", phone, source: "qr" }, headers: { Origin: base, "X-Forwarded-For": "192.0.2.9" } });
  if (!j.ok()) throw new Error("join " + j.status());
  const l = await admin.request.post(base + "/api/auth/login", { data: { email: adminEmail, password: adminPassword }, headers: { Origin: base } });
  if (!l.ok()) throw new Error("login " + l.status());
  const pages = [
    [visitor, "/join?source=qr&branch=SHEIKH_ZAYED"],
    [visitor, "/join?source=qr&branch=SHEIKH_ZAYED&lang=ar"],
    [visitor, "/portal/wallet?checkin=SHEIKH_ZAYED&room=3&via=qr"],
    [visitor, "/login"],
    [visitor, "/privacy"],
    [visitor, "/an-old-link"],
    [member, "/portal/wallet"],
    [member, "/portal/wallet?checkin=SHEIKH_ZAYED&room=3&via=qr"],
    [admin, "/admin/scanner"],
    [admin, "/admin/qr"],
    [admin, "/admin/patients"],
  ];
  const report = [];
  for (const [ctx, path] of pages) {
    const p = await ctx.newPage();
    await p.goto(base + path, { waitUntil: "networkidle" });
    await p.evaluate(() => document.fonts.ready);
    await p.evaluate(axe);
    const r = await p.evaluate(async () => await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } }));
    const v = r.violations.map((x) => ({ id: x.id, impact: x.impact, help: x.help, nodes: x.nodes.length, sample: x.nodes.slice(0, 3).map((n) => n.target.join(" ") + " :: " + (n.failureSummary || "").split("\n").slice(1, 2).join("").trim().slice(0, 140)) }));
    report.push({ path: new URL(p.url()).pathname + new URL(p.url()).search, requested: path, violations: v, passes: r.passes.length });
    console.log(`${v.length ? "VIOL" : "OK  "} ${path}  (${r.passes.length} rules pass)`);
    for (const x of v) console.log(`   - [${x.impact}] ${x.id} x${x.nodes} :: ${x.help}\n       ${x.sample.join("\n       ")}`);
    await p.close();
  }
  if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));
  await b.close();
  const bad = report.reduce((n, r) => n + r.violations.length, 0);
  console.log(bad ? `${bad} accessibility violation(s)` : `no violations on ${report.length} screens`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("crashed", e); process.exit(1); });
