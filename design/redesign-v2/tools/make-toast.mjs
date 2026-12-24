// Ten ways the app can answer "done", "deleted" and "that failed", drawn on real screens of the demo shop,
// and the one picked from them: the black pill (1) with the undo timer (10).
//   node tools/make-toast.mjs [New|Steps|Motion|Now|All|01 … 10]     writes toast/<Name>.html and toast/png/<Name>.png, and reports anything clipped or covered
//   Motion is the picked one moving: toast/png/Toast-Motion.gif (needs ffmpeg)
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { icon } from "./green-kit.mjs";
const DIR = join(fileURLToPath(new URL(".", import.meta.url)), "..", "toast"); mkdirSync(join(DIR, "png"), { recursive: true });

const NAV = 695, HEAD = 56; // where the bottom bar starts and the title bar ends
const bg = n => `<img class="bg" src="bg/${n}.png" alt="">`;
/** The same screen with everything under `from` moved down (or, below zero, up) by `by`; title bar and bottom bar stay, the room it leaves is empty. */
const moved = (n, from, by, paper = "#fff") => { const top = from + Math.max(by, 0); return `${bg(n)}<div class="cut" style="top:${from}px;height:${NAV - from}px;background:${paper}"></div><div class="cut" style="top:${top}px;height:${NAV - top}px;background:${paper}"><img src="bg/${n}.png" alt="" style="top:${by - top}px"></div>`; };
const at = (x, y, w, h, body = "", cls = "", css = "") => `<div class="at ${cls}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${body}</div>`;
const ok = (s = 18) => `<span class="ok">${icon("check", s, 2.2)}</span>`;
const bad = (s = 18) => `<span class="bad" style="width:${s}px;height:${s}px;font-size:${Math.round(s * 0.72)}px">!</span>`;
const x = `<span class="x">${icon("x", 18, 1.8)}</span>`;
const t = s => `<span class="t">${s}</span>`, n = s => `<span class="n">${s}</span>`, a = s => `<span class="a">${s}</span>`;
const paid = "Abena Osei paid", gone = "Yaw Addo deleted", fail = "PDF not saved";
const row = (k, v) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`;

const A = "dues-after", B = "customers", C = "receipt";
/** no, name, how it moves, then the three moments */
export const DESIGNS = [
  ["Black pill", "Rises from the bottom, gone in 3 s",
    bg(A) + `<div class="pill up">${ok()}${t(paid)}${n("₵200")}</div>`,
    bg(B) + `<div class="pill">${t(gone)}${a("Undo")}</div>`,
    bg(C) + `<div class="pill">${bad()}${t(fail)}${a("Try again")}${x}</div>`],
  ["Flat line", "Sits on the bottom bar, gone in 3 s",
    moved(A, HEAD, -48) + `<div class="flat">${ok()}${t(paid)}${n("₵200")}</div>`,
    bg(B) + `<div class="flat">${t(gone)}${a("Undo")}</div>`,
    bg(C) + `<div class="flat">${bad()}${t(fail)}${a("Try again")}${x}</div>`],
  ["Title bar", "The page title says it, then comes back",
    bg(A) + `<div class="title" style="right:52px">${ok(20)}${t(paid)}${n("₵200")}</div>`,
    bg(B) + `<div class="title">${t(gone)}${a("Undo")}</div>`,
    bg(C) + `<div class="title">${bad()}${t(fail)}${a("Try again")}${x}</div>`],
  ["Island", "Opens at the top, gone in 3 s",
    bg(A) + `<div class="island">${ok(20)}${t(paid)}${n("₵200")}</div>`,
    bg(B) + `<div class="island">${t(gone)}${a("Undo")}</div>`,
    bg(C) + `<div class="island">${bad(20)}${t(fail)}${a("Try again")}</div>`],
  ["Thin strip", "Pushes the page down, gone in 3 s",
    moved(A, HEAD, 36) + `<div class="strip">${ok(16)}${t(paid)}${n("₵200")}</div>`,
    moved(B, HEAD, 36, "#F8FAFC") + `<div class="strip">${t(gone)}${a("Undo")}</div>`,
    moved(C, HEAD, 36, "#F8FAFC") + `<div class="strip no">${bad(16)}${t(fail)}${a("Try again")}</div>`],
  ["The button itself", "Nothing floats, the button answers",
    bg("popup-200") + at(12, 696, 336, 56, "", "white") + at(16, 700, 328, 48, `${ok(20)}${t("Paid")}${n("₵200")}`, "btn done"),
    bg("popup-delete") + at(12, 643, 336, 44, "", "white") + at(16, 645, 328, 40, `${t("Deleted")}${a("Undo")}`, "btn plain") + at(14, 698, 332, 52, "", "", "background:rgba(255,255,255,.72)"),
    bg(C) + at(182, 303, 168, 48, "", "", "background:#F8FAFC") + at(184, 305, 164, 44, `${bad(16)}${t("Not saved")}${a("Retry")}`, "btn plain fit")],
  ["The row itself", "Nothing floats, the row answers",
    bg(A) + at(8, 490, 344, 67, "", "lit") + at(62, 522, 170, 20, `${ok(15)}${t("Paid")}${n("₵200")}`, "note"),
    bg("customers-before") + at(13, 450, 334, 67, `${t(gone)}${a("Undo")}`, "slot"),
    moved(C, 354, 40, "#F8FAFC") + at(12, 351, 336, 44, `${bad(16)}${t(fail)}${a("Try again")}`, "slot low")],
  ["Centre tick", "Middle of the screen, for a moment",
    bg(A) + `<div class="veil"></div><div class="centre"><i class="ring">${icon("check", 34, 2)}</i>${t(paid)}<div class="sum">₵200</div></div>`,
    bg(B) + `<div class="veil"></div><div class="centre"><i class="ring ink">${icon("trash-2", 28, 1.6)}</i>${t(gone)}<div class="foot">${a("Undo")}</div></div>`,
    bg(C) + `<div class="veil"></div><div class="centre"><i class="ring ink"><b>!</b></i>${t(fail)}<div class="foot two"><span class="t">Close</span>${a("Try again")}</div></div>`],
  ["Money slip", "Stays 5 s, or swipe it away",
    bg(A) + `<div class="slip"><div class="hd">${ok()}${t("Abena Osei")}${x}</div>${row("Paid", "₵200")}${row("Still owes", "₵1,000")}<div class="foot">${icon("message-circle", 17, 1.8)}${a("Send on WhatsApp")}</div></div>`,
    bg(B) + `<div class="slip"><div class="hd">${t(gone)}${x}</div>${row("Owed you", "₵150")}<div class="foot">${a("Undo")}</div></div>`,
    bg(C) + `<div class="slip"><div class="hd">${bad()}${t(fail)}${x}</div>${row("Receipt", "INV-1656")}<div class="foot">${a("Try again")}</div></div>`],
  ["Undo timer", "The green line is the time left to undo",
    bg(A) + `<div class="timer up">${ok()}${t(paid)}${n("₵200")}${a("Undo")}<i style="width:72%"></i></div>`,
    bg(B) + `<div class="timer">${t(gone)}${a("Undo")}<i style="width:72%"></i></div>`,
    bg(C) + `<div class="timer">${bad()}${t(fail)}${a("Try again")}${x}</div>`],
];

/** The picked one. `left` is the share of the 5 seconds still there to undo; without it there is nothing to undo, so no line. */
const pill = (body, left, cls = "") => `<div class="new ${left === undefined ? "" : "run"} ${cls}">${body}${left === undefined ? "" : `<div class="time"><i style="width:${left}%"></i></div>`}</div>`;
const paidPill = left => pill(`${ok()}${t(paid)}${n("₵200")}${a("Undo")}`, left, "up");
const undone = pill(`<span class="ok">${icon("undo-2", 18, 2)}</span>${t("Payment undone")}`, undefined, "up");
const NEW = [
  ["Money in", "Undo for 5 s", bg("dues-after") + paidPill(70)],
  ["Deleted", "Undo for 5 s", bg("customers") + pill(`${t(gone)}${a("Undo")}`, 45)],
  ["Saved", "Gone in 3 s", bg("reports") + pill(`${ok()}${t("CSV downloaded")}`)],
  ["Problem", "Stays until pressed", bg("receipt") + pill(`${bad()}${t(fail)}${a("Try again")}${x}`)],
];
const STEPS = [
  ["1 · Collect pressed", "5 s left", bg("dues-after") + paidPill(100)],
  ["2 · Time runs", "2 s left", bg("dues-after") + paidPill(40)],
  ["3 · Undo pressed", "₵1,200 is back", bg("dues-before") + undone],
  ["4 · Not pressed", "Gone, ₵200 is kept", bg("dues-after")],
];

const css = `*{box-sizing:border-box}body{margin:0;background:#fff;color:#000;font-family:Inter,-apple-system,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.board{padding:40px;display:inline-flex;flex-direction:column;gap:24px}
h1{margin:0;font-size:24px;font-weight:600;display:flex;align-items:baseline;gap:12px;white-space:nowrap}h1 .no{color:#15803D}h1 small{margin-left:auto;font-size:15px;font-weight:400;color:#64748B}
h1 .best,.cap .best{font-size:13px;font-weight:500;color:#15803D;border:1px solid #BBF7D0;border-radius:99px;padding:3px 10px}
.grid{display:grid;gap:40px}.cap{height:20px;font-size:15px;color:#475569;margin-bottom:12px;white-space:nowrap;display:flex;gap:8px;align-items:center}.cap b{color:#000;font-weight:600}
.phone{position:relative;width:360px;height:760px;border-radius:34px;overflow:hidden;box-shadow:0 0 0 1px #E2E8F0;background:#fff;font-size:14.5px;line-height:20px}
.white{background:#fff}.bg{position:absolute;inset:0;width:360px;height:760px;display:block}.cut{position:absolute;left:0;width:360px;overflow:hidden;background:#fff}.cut img{position:absolute;left:0;width:360px;height:760px;clip-path:inset(0 0 ${760 - NAV + 1}px 0)}
.at{position:absolute}.t,.n,.a{white-space:nowrap}.t{font-weight:500}.n{font-weight:500;font-variant-numeric:tabular-nums}.a{font-weight:500;color:#15803D}
.ok{display:grid;color:#15803D;flex:none}.bad{display:grid;place-items:center;flex:none;border-radius:50%;background:#000;color:#fff;font-weight:600;line-height:1}.x{display:grid;color:#64748B;flex:none}
/* 1 */.pill{position:absolute;left:50%;transform:translateX(-50%);bottom:73px;height:44px;border-radius:22px;background:#000;color:#fff;padding:0 18px;display:flex;align-items:center;gap:10px}
.pill .ok,.pill .a,.island .ok,.island .a,.island .n,.strip.no .a{color:#86EFAC}.pill .a{margin-left:10px}.pill .bad,.island .bad,.strip.no .bad{background:#fff;color:#000}.pill .x{color:#94A3B8}
.up{bottom:156px!important}
/* 1 + 10 */.new{position:absolute;left:50%;transform:translateX(-50%);bottom:73px;height:48px;border-radius:24px;background:#000;color:#fff;padding:0 22px;display:flex;align-items:center;gap:10px}
.new .ok,.new .a{color:#86EFAC}.new .a{font-weight:600;margin-left:12px}.new .bad{background:#fff;color:#000}.new .x{color:#94A3B8}
.new.run{padding-bottom:8px}.time{position:absolute;left:22px;right:22px;bottom:8px;height:2.5px;border-radius:2px;background:rgba(255,255,255,.2)}.time i{display:block;height:100%;border-radius:2px;background:#4ADE80}
.cap .r{margin-left:auto;color:#64748B}
/* 2 */.flat{position:absolute;left:0;right:0;bottom:65px;height:52px;background:#fff;border-top:1px solid #E2E8F0;padding:0 20px;display:flex;align-items:center;gap:10px}.flat .t{flex:1}
/* 3 */.title{position:absolute;left:46px;right:0;top:4px;height:48px;background:#fff;padding:0 20px 0 6px;display:flex;align-items:center;gap:8px;font-size:15.5px}.title .a{margin-left:auto;font-size:14.5px}
/* 4 */.island{position:absolute;left:52px;right:52px;top:6px;height:46px;border-radius:23px;background:#000;color:#fff;padding:0 18px 0 16px;display:flex;align-items:center;gap:9px}.island .t{flex:1}
/* 5 */.strip{position:absolute;left:0;right:0;top:${HEAD}px;height:36px;background:#F0FDF4;display:flex;align-items:center;justify-content:center;gap:8px;font-size:14px}.strip .a{margin-left:8px}.strip.no{background:#000;color:#fff}
/* 6 */.btn{border-radius:10px;display:flex;align-items:center;justify-content:center;gap:8px}.btn.done{background:#F0FDF4;box-shadow:inset 0 0 0 1px #BBF7D0}.btn.plain{background:#fff;box-shadow:inset 0 0 0 1px #CBD5E1}.btn.plain .a{margin-left:8px}.btn.fit{gap:6px;font-size:13px}.btn.fit .a{margin-left:4px}
/* 7 */.lit{background:#F0FDF4;mix-blend-mode:multiply;border-radius:10px}.note{background:#F0FDF4;padding-left:6px;display:flex;align-items:center;gap:5px;font-size:13px;color:#15803D}.slot{background:#fff;display:flex;align-items:center;padding:0 12px;gap:10px}.slot .t{flex:1}.slot.low{background:none;padding:0 4px}
/* 8 */.veil{position:absolute;inset:0;background:rgba(255,255,255,.72)}.centre{position:absolute;left:50%;top:50%;transform:translate(-50%,-54%);width:216px;border-radius:22px;background:#fff;border:1px solid #E2E8F0;box-shadow:0 16px 40px rgba(15,23,42,.10);padding:26px 0 22px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:12px}
.ring{width:60px;height:60px;border-radius:50%;border:1.5px solid #15803D;color:#15803D;display:grid;place-items:center}.ring.ink{border-color:#000;color:#000}.ring b{font:500 28px/1 Inter}.sum{font-size:28px;line-height:32px;font-weight:500;font-variant-numeric:tabular-nums;margin-top:-4px}
.foot{border-top:1px solid #E2E8F0;align-self:stretch;display:flex;justify-content:center;align-items:center;gap:7px;color:#15803D;height:44px}.centre .foot{margin:6px 0 -22px}.foot.two>*{flex:1}.foot.two>*+*{border-left:1px solid #E2E8F0;line-height:44px}.foot.two .t{color:#000}
/* 9 */.slip{position:absolute;left:12px;right:12px;bottom:73px;border-radius:16px;background:#fff;border:1px solid #E2E8F0;box-shadow:0 10px 30px rgba(15,23,42,.10);padding:12px 16px 0}.slip .hd{display:flex;align-items:center;gap:8px;margin-bottom:4px}.slip .hd .t{flex:1;font-size:15px}.kv{display:flex;justify-content:space-between;padding:4px 0;color:#64748B}.kv b{font-weight:500;color:#000;font-variant-numeric:tabular-nums}.slip .foot{margin:7px -16px 0;height:42px}
/* 10 */.timer{position:absolute;left:12px;right:12px;bottom:73px;height:46px;border-radius:14px;background:#fff;border:1px solid #E2E8F0;box-shadow:0 10px 30px rgba(15,23,42,.10);padding:0 16px;display:flex;align-items:center;gap:10px;overflow:hidden}.timer .t{flex:0 1 auto}.timer .a{margin-left:auto}.timer i{position:absolute;left:0;bottom:0;height:3px;background:#16A34A}`;
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap"><style>${css}</style></head><body><div class="board">${body}</div></body></html>`;
const phone = (cap, inner, o = "") => `<div ${o}><div class="cap">${cap}</div><div class="phone">${inner}</div></div>`;
const four = (title, small, list) => page(title, `<h1>${title}<small>${small}</small></h1><div class="grid" style="grid-template-columns:repeat(4,360px)">${list.map(([c, r, inner]) => phone(`<b>${c}</b><span class="r">${r}</span>`, inner)).join("")}</div>`);
const BEST = 1, no = i => String(i + 1).padStart(2, "0");
const pages = {
  New: four("New toast", "The green line is the time left to undo", NEW),
  Steps: four("How it moves", "Abena Osei pays ₵200", STEPS),
  Now: page("Toast today", `<h1>Today</h1><div class="grid" style="grid-template-columns:repeat(4,360px)">${[
    phone("Hides Print, Download and the menu", bg("now-csv")),
    phone("Deleted looks like an error, no Undo", bg("now-delete")), phone("4 taps, 4 boxes", bg("now-four")), phone("A real problem looks the same", bg("now-problem"))].join("")}</div>`),
  All: page("Ten toasts", `<h1>Ten designs<small>Abena Osei pays ₵200</small></h1><div class="grid" style="grid-template-columns:repeat(6,360px);zoom:.62;gap:56px 48px">${[
    [phone("<b>Today</b>", bg("now-paid")), ...DESIGNS.slice(0, 5).map((d, i) => phone(`<b>${i + 1}</b> ${d[0]}${i + 1 === BEST ? '<span class="best" style="font-size:19px;padding:3px 14px;margin-left:6px">Suggested</span>' : ""}`, d[2]))], [phone("<b>Today</b> · problem", bg("now-problem")), ...DESIGNS.slice(5).map((d, i) => phone(`<b>${i + 6}</b> ${d[0]}`, d[2]))]].flat().join("").replaceAll('class="cap"', 'class="cap" style="font-size:24px;height:34px;margin-bottom:14px"')}</div>`),
  ...Object.fromEntries(DESIGNS.map((d, i) => [no(i), page(`${i + 1} ${d[0]}`, `<h1><span class="no">${i + 1}</span>${d[0]}${i + 1 === BEST ? '<span class="best">Suggested</span>' : ""}<small>${d[1]}</small></h1><div class="grid" style="grid-template-columns:repeat(3,360px)">${["Money in", "Deleted", "Problem"].map((c, k) => phone(c, d[2 + k])).join("")}</div>`)])),
};

/** Collect is pressed, the pill rises, the line runs, Undo is pressed. `seek(t)` draws the moment t (seconds). */
const MOVE = { w: 384, h: 784, fps: 25, end: 7 };
pages.Motion = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>New toast, moving</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap"><style>${css}
.phone{margin:12px}#dark{position:absolute;left:16px;top:700px;width:328px;height:48px;border-radius:12px;background:rgba(0,0,0,.2)}#finger{position:absolute;width:42px;height:42px;margin:-21px 0 0 -21px;border-radius:50%;background:rgba(15,23,42,.28);border:2px solid #fff;box-shadow:0 2px 10px rgba(15,23,42,.25)}</style></head><body><div class="phone">${bg("dues-before")}${bg("dues-after").replace("<img", '<img id="after"')}${bg("popup-200").replace("<img", '<img id="popup"')}<div id="dark"></div>${paidPill(100).replace("<div", '<div id="p1"')}${undone.replace("<div", '<div id="p2"')}<div id="finger"></div></div><script>
const el = id => document.getElementById(id), part = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a))), soft = x => 1 - (1 - x) ** 3;
const COLLECT = 1.15, RISE = 1.3, UNDO = 4.1, LEAVE = 6.2;
window.seek = t => {
  const paid = part(t, COLLECT, COLLECT + .12), rise = soft(part(t, RISE, RISE + .26)), back = part(t, UNDO, UNDO + .14), leave = part(t, LEAVE, LEAVE + .2);
  el("popup").style.opacity = 1 - paid; el("after").style.opacity = 1 - back; el("dark").style.opacity = part(t, .98, 1.04) * (1 - paid);
  el("p1").style.cssText = "opacity:" + rise * (1 - back) + ";transform:translate(-50%," + (1 - rise) * 12 + "px)"; el("p1").querySelector(".time i").style.width = 100 * (1 - part(t, RISE, RISE + 5)) + "%";
  el("p2").style.cssText = "opacity:" + back * (1 - leave) + ";transform:translate(-50%," + leave * leave * 12 + "px)";
  const u = el("p1").querySelector(".a"), f = el("finger"), second = t > 2.5, press = second ? UNDO : COLLECT;
  const x = second ? el("p1").offsetLeft - el("p1").offsetWidth / 2 + u.offsetLeft + u.offsetWidth / 2 + 4 : 258, y = second ? el("p1").offsetTop + 28 : 724;
  f.style.left = x + "px"; f.style.top = y + 6 + "px"; f.style.opacity = part(t, press - .6, press - .35) * (1 - part(t, press, press + .1));
  f.style.transform = "scale(" + (1.25 - .25 * part(t, press - .6, press - .35) - .22 * part(t, press - .17, press - .1) * (1 - part(t, press, press + .12))) + ")";
  return [paid, rise, back, leave, f.style.opacity > 0 ? f.style.transform + f.style.opacity : 0, rise > 0 && back < 1 ? Math.round(1000 * part(t, RISE, RISE + 5)) : 0, el("dark").style.opacity].join();
}; seek(0);</script></body></html>`;
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(pages);
for (const k of names) writeFileSync(join(DIR, k + ".html"), pages[k]);
const PORT = Number(process.env.CDP || 9345), sleep = ms => new Promise(r => setTimeout(r, ms)), prof = mkdtempSync(join(tmpdir(), "toast-"));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, "--no-first-run", "--hide-scrollbars", "--allow-file-access-from-files", "about:blank"], { stdio: "ignore" });
let tab; for (let i = 0; i < 80 && !tab; i++) { await sleep(120); try { tab = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(p => p.type === "page"); } catch {} }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r));
let seq = 0; const waiting = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
const send = (method, params = {}) => new Promise((yes, nope) => { const id = ++seq; waiting.set(id, m => (m.error ? nope(new Error(method + ": " + m.error.message)) : yes(m.result))); ws.send(JSON.stringify({ id, method, params })); });
async function film() {
  const js = async expression => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;
  await send("Emulation.setDeviceMetricsOverride", { width: MOVE.w, height: MOVE.h, deviceScaleFactor: 2, mobile: false });
  await js(`document.fonts.ready.then(() => Promise.all([...document.images].map(i => i.decode()))).then(() => 1)`);
  const tmp = mkdtempSync(join(tmpdir(), "film-")); let was = "", pic, drawn = 0; const count = MOVE.fps * MOVE.end;
  try {
    for (let i = 0; i < count; i++) {
      const now = await js(`seek(${i / MOVE.fps})`); // a moment that looks like the last one is not photographed again
      if (now !== was) { pic = Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"); was = now; drawn++; }
      writeFileSync(join(tmp, String(i).padStart(3, "0") + ".png"), pic);
    }
    const gif = join(DIR, "png", "Toast-Motion.gif");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(MOVE.fps), "-i", join(tmp, "%03d.png"), "-vf", "split[a][b];[a]palettegen=max_colors=200:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-loop", "0", gif]);
    console.log(`Motion ${count} frames (${drawn} different), ${MOVE.end} s, ${Math.round(statSync(gif).size / 1024)} KB`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
try {
  await send("Page.enable"); await send("Runtime.enable");
  for (const k of names) {
    await send("Emulation.setDeviceMetricsOverride", { width: 1700, height: 1200, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: pathToFileURL(join(DIR, k + ".html")).href }); await sleep(400);
    if (k === "Motion") { await film(); continue; }
    const r = await send("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
      const bad = [], board = document.querySelector(".board").getBoundingClientRect();
      document.querySelectorAll(".phone").forEach((p, i) => { const b = p.getBoundingClientRect(), z = b.width / 360; const box = p.querySelector(".new,.pill,.flat,.title,.island,.strip,.btn,.slot,.centre,.slip,.timer"); if (!box) return; const r = box.getBoundingClientRect();
        if (r.left < b.left - .5 || r.right > b.right + .5 || r.bottom > b.bottom) bad.push(i + ": outside the phone");
        if (!box.matches(".btn,.slot") && box.matches(".new,.pill,.flat,.slip,.timer") && (r.bottom - b.top) / z > ${NAV} + .6) bad.push(i + ": covers the bottom bar");
        const kids = [...box.querySelectorAll(".t,.n,.a,.x,.ok,.bad,b")].map(e => [e, e.getBoundingClientRect()]);
        for (const [e, k] of kids) { if (!e.closest(".two") && (k.left < r.left + 3 * z || k.right > r.right - 3 * z)) bad.push(i + ": '" + e.textContent + "' leaves the box by " + Math.round(Math.max(r.left - k.left, k.right - r.right))); if (e.matches(".t,.n,.a") && k.height / z > 46) bad.push(i + ": '" + e.textContent + "' wraps"); }
        for (let q = 0; q < kids.length; q++) for (let w = q + 1; w < kids.length; w++) { const [e, k] = kids[q], [f, l] = kids[w]; if (e.contains(f) || f.contains(e)) continue; if (Math.min(k.right, l.right) - Math.max(k.left, l.left) > -3 * z && Math.min(k.bottom, l.bottom) - Math.max(k.top, l.top) > 1) bad.push(i + ": '" + e.textContent + "' touches '" + f.textContent + "'"); } });
      document.querySelectorAll(".cap").forEach(c => { if (c.scrollWidth > c.clientWidth + 1) bad.push("caption too long: " + c.innerText); });
      return { w: Math.ceil(board.width), h: Math.ceil(board.height), bad: [...new Set(bad)], lost: [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute("src")), font: document.fonts.check("400 14px Inter") }; })()` });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); const v = r.result.value;
    await send("Emulation.setDeviceMetricsOverride", { width: v.w, height: v.h, deviceScaleFactor: 2, mobile: false }); await sleep(120);
    const { data } = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: v.w, height: v.h, scale: 1 } }); writeFileSync(join(DIR, "png", "Toast-" + k + ".png"), Buffer.from(data, "base64"));
    const notes = [...v.bad, ...v.lost.map(m => "missing image " + m), ...(v.font ? [] : ["Inter did not load"])]; console.log(`${k} ${v.w}x${v.h} ${notes.length ? "\n  " + notes.join("\n  ") : "ok"}`);
  }
} finally { ws.close(); chrome.kill(); await sleep(200); rmSync(prof, { recursive: true, force: true, maxRetries: 5 }); }
