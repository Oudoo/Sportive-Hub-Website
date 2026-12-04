import type { CSSProperties, ReactNode } from "react";
import { BRANCH_LABELS } from "@/lib/format";
import type { Branch } from "@/lib/qr";

/**
 * Printable posters, sized in millimetres for A4 sheets. Server components with no
 * hooks, so the admin page can preview them and the print page can print them.
 */

const OLIVE = "#595641";
const MILK = "#f0ece3";
const CHARCOAL = "#282828";
const SAND = "#baa48d";

const sheet: CSSProperties = {
  width: "210mm",
  height: "297mm",
  overflow: "hidden",
  background: MILK,
  color: CHARCOAL,
  position: "relative",
  boxSizing: "border-box",
  WebkitPrintColorAdjust: "exact",
  printColorAdjust: "exact",
};

function Qr({ svg, size }: { svg: string; size: string }) {
  return <div className="qr-box" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function Ar({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="ar" lang="ar" dir="rtl" style={style}>
      {children}
    </div>
  );
}

const STEPS: Array<[string, string]> = [
  ["Open your camera and scan", "افتح الكاميرا وامسح الكود"],
  ["Type your name and mobile number", "اكتب اسمك ورقم موبايلك"],
  ["Your wallet opens right away", "محفظتك هتفتح على طول"],
];

const PERKS: Array<[string, string]> = [
  ["Points every visit", "نقاط مع كل زيارة"],
  ["A gift on a full stamp card", "هدية لما كارت الأختام يكمل"],
  ["Rewards to spend your points on", "مكافآت تستبدل بيها نقاطك"],
  ["Partner perks", "خصومات من شركائنا"],
];

/** The reception poster: one A4 sheet. */
export function JoinPoster({ qrSvg, address, branch }: { qrSvg: string; address: string; branch: Branch | null }) {
  return (
    <section className="sheet" style={{ ...sheet, padding: "14mm 16mm" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
        <img src="/logo.png" alt="Sportive Hub, Movement Lab" style={{ height: "15mm", width: "auto" }} />
        <div style={{ textAlign: "right", fontSize: "9pt", letterSpacing: "0.18em", textTransform: "uppercase", color: OLIVE }}>
          {branch ? BRANCH_LABELS[branch] : "Members"}
        </div>
      </div>

      <div style={{ marginTop: "9mm", fontSize: "9pt", letterSpacing: "0.22em", textTransform: "uppercase", color: OLIVE }}>Sportive Hub Rewards · Members</div>
      <h1 style={{ margin: "2.5mm 0 0", fontSize: "34pt", lineHeight: 1.02, fontWeight: 500, letterSpacing: "-0.01em" }}>
        Scan to join. <span style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontWeight: 400 }}>Every visit counts.</span>
      </h1>
      <Ar style={{ marginTop: "3mm", fontSize: "21pt", lineHeight: 1.35, fontWeight: 600, textAlign: "right" }}>امسح الكود وانضم لمكافآت سبورتيف هب</Ar>

      <div style={{ display: "flex", justifyContent: "center", marginTop: "8mm" }}>
        <div style={{ background: "#ffffff", border: `1.2mm solid ${OLIVE}`, borderRadius: "6mm", padding: "3mm 3mm 5mm", textAlign: "center" }}>
          <Qr svg={qrSvg} size="92mm" />
          <div style={{ marginTop: "4mm", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "12pt", color: OLIVE }}>{address}</div>
        </div>
      </div>

      <ol style={{ listStyle: "none", margin: "9mm 0 0", padding: 0, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "5mm" }}>
        {STEPS.map(([en, ar], i) => (
          <li key={en} style={{ display: "grid", gap: "1.5mm" }}>
            <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "9mm", height: "9mm", borderRadius: "999px", background: OLIVE, color: MILK, fontSize: "12pt", fontWeight: 600 }}>{i + 1}</span>
            <span style={{ fontSize: "12pt", fontWeight: 500, lineHeight: 1.25 }}>{en}</span>
            <Ar style={{ fontSize: "12pt", lineHeight: 1.4, color: OLIVE }}>{ar}</Ar>
          </li>
        ))}
      </ol>

      <div style={{ marginTop: "8mm", background: OLIVE, color: MILK, borderRadius: "4mm", padding: "5mm 6mm", display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4mm" }}>
        {PERKS.map(([en, ar]) => (
          <div key={en} style={{ display: "grid", gap: "1mm" }}>
            <span style={{ fontSize: "10.5pt", fontWeight: 500, lineHeight: 1.25 }}>{en}</span>
            <Ar style={{ fontSize: "10.5pt", lineHeight: 1.4, color: SAND }}>{ar}</Ar>
          </div>
        ))}
      </div>

      <div style={{ position: "absolute", left: "16mm", right: "16mm", bottom: "12mm", display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "6mm" }}>
        <div style={{ fontSize: "10.5pt", lineHeight: 1.4, color: OLIVE }}>
          No password, no app to download.
          <br />
          Need a hand? Ask the front desk.
        </div>
        <Ar style={{ fontSize: "10.5pt", lineHeight: 1.6, color: OLIVE, textAlign: "right" }}>
          من غير باسورد ومن غير تحميل تطبيق.
          <br />
          محتاج مساعدة؟ اسأل الاستقبال.
        </Ar>
      </div>
    </section>
  );
}

/** Two counter cards on one A4 sheet: cut along the dashed line, fold or stand them in a holder. */
export function JoinCards({ qrSvg, address, branch }: { qrSvg: string; address: string; branch: Branch | null }) {
  const card = (key: string) => (
    <div key={key} style={{ height: "148.5mm", boxSizing: "border-box", padding: "12mm 14mm", display: "grid", gridTemplateColumns: "72mm 1fr", gap: "9mm", alignItems: "center" }}>
      <div style={{ background: "#ffffff", border: `1mm solid ${OLIVE}`, borderRadius: "5mm", padding: "2mm 2mm 4mm", textAlign: "center" }}>
        <Qr svg={qrSvg} size="64mm" />
        <div style={{ marginTop: "3mm", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "9pt", color: OLIVE }}>{address}</div>
      </div>
      <div style={{ display: "grid", gap: "3mm" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
        <img src="/logo.png" alt="Sportive Hub, Movement Lab" style={{ height: "11mm", width: "auto" }} />
        <div style={{ fontSize: "8.5pt", letterSpacing: "0.2em", textTransform: "uppercase", color: OLIVE }}>Rewards · Members{branch ? ` · ${BRANCH_LABELS[branch]}` : ""}</div>
        <div style={{ fontSize: "22pt", lineHeight: 1.05, fontWeight: 500 }}>
          Scan to join. <span style={{ fontFamily: "var(--font-serif)", fontStyle: "italic", fontWeight: 400 }}>Every visit counts.</span>
        </div>
        <Ar style={{ fontSize: "15pt", lineHeight: 1.35, fontWeight: 600 }}>امسح الكود وانضم لمكافآت سبورتيف هب</Ar>
        <div style={{ fontSize: "10pt", lineHeight: 1.4, color: OLIVE }}>Your name and mobile number. Points every visit, a stamp card gift and rewards.</div>
        <Ar style={{ fontSize: "10pt", lineHeight: 1.5, color: OLIVE }}>اسمك ورقم موبايلك بس. نقاط مع كل زيارة وهدية كارت الأختام ومكافآت.</Ar>
      </div>
    </div>
  );
  return (
    <section className="sheet" style={sheet}>
      {card("top")}
      <div style={{ borderTop: "0.4mm dashed rgba(40,40,40,0.35)" }} />
      {card("bottom")}
    </section>
  );
}

/** Four room cards on one A4 sheet (A6 each): members scan on arrival, the front desk sees them waiting. */
export function RoomCards({ rooms, branch }: { rooms: Array<{ room: number; qrSvg: string }>; branch: Branch }) {
  const pages: Array<typeof rooms> = [];
  for (let i = 0; i < rooms.length; i += 4) pages.push(rooms.slice(i, i + 4));
  return (
    <>
      {pages.map((page, index) => (
        <section key={index} className="sheet" style={{ ...sheet, display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr" }}>
          {page.map(({ room, qrSvg }, i) => (
            <div
              key={room}
              style={{
                boxSizing: "border-box",
                padding: "9mm 9mm 8mm",
                borderRight: i % 2 === 0 ? "0.4mm dashed rgba(40,40,40,0.3)" : undefined,
                borderBottom: i < 2 ? "0.4mm dashed rgba(40,40,40,0.3)" : undefined,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: "2.5mm",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset */}
              <img src="/logo.png" alt="Sportive Hub" style={{ height: "8mm", width: "auto" }} />
              <div style={{ display: "flex", alignItems: "baseline", gap: "4mm" }}>
                <span style={{ fontSize: "24pt", fontWeight: 500 }}>Room {room}</span>
                <span className="ar" lang="ar" style={{ fontSize: "18pt", fontWeight: 600, color: OLIVE }}>
                  غرفة {room.toLocaleString("ar-EG")}
                </span>
              </div>
              <div style={{ background: "#ffffff", border: `0.8mm solid ${OLIVE}`, borderRadius: "4mm", padding: "1.5mm" }}>
                <Qr svg={qrSvg} size="56mm" />
              </div>
              <div style={{ fontSize: "10.5pt", fontWeight: 500, lineHeight: 1.3 }}>Members: scan when you arrive</div>
              <Ar style={{ fontSize: "10.5pt", lineHeight: 1.45, color: OLIVE }}>الأعضاء: امسح الكود أول ما توصل</Ar>
              <div style={{ marginTop: "3mm", fontSize: "9pt", lineHeight: 1.35, color: OLIVE }}>Not a member yet? Ask the front desk.</div>
              <Ar style={{ fontSize: "9pt", lineHeight: 1.45, color: OLIVE }}>لسه مش عضو؟ اسأل الاستقبال.</Ar>
              <div style={{ marginTop: "auto", fontSize: "8pt", color: OLIVE, letterSpacing: "0.12em", textTransform: "uppercase" }}>{BRANCH_LABELS[branch]}</div>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
