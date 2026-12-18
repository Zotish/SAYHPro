// Renders design boards to PNG in headless Chrome and reports anything cut off.
// Usage: node render-bc.mjs <boardsDir> Name1 …
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const [DIR, ...names] = process.argv.slice(2);
const PORT = 9348;
const PROFILE = join(tmpdir(), "haid-render-chrome");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
mkdirSync(join(DIR, "png"), { recursive: true });
rmSync(PROFILE, { recursive: true, force: true });
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--allow-file-access-from-files", "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find(t => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error("Chrome did not start");
}
const ws = new WebSocket(await target());
await new Promise(r => (ws.onopen = r));
let seq = 0;
const waiting = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, m => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result))); ws.send(JSON.stringify({ id, method, params })); });
const run = async expression => {
  const r = await send("Runtime.evaluate", { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
try {
  await send("Page.enable"); await send("Runtime.enable");
  for (const name of names) {
    await send("Emulation.setDeviceMetricsOverride", { width: 2040, height: 960, deviceScaleFactor: 2, mobile: false });
    await send("Page.navigate", { url: pathToFileURL(join(DIR, `${name}.html`)).href });
    await sleep(700);
    const info = await run(`
      await document.fonts.ready;
      await Promise.all([...document.images].map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))));
      const board = document.querySelector(".board").getBoundingClientRect();
      const problems = [], notes = [];
      document.querySelectorAll(".phone.hp").forEach((phone, n) => {
        const tag = String(n + 1);
        const box = phone.getBoundingClientRect();
        const main = phone.querySelector(".main");
        if (main.scrollHeight > main.clientHeight + 1) problems.push(tag + ": main is " + (main.scrollHeight - main.clientHeight) + "px too tall");
        const kids = [...main.children];
        const blk = kids[0].getBoundingClientRect(), c1 = kids[1].getBoundingClientRect(), c2 = kids[2].getBoundingClientRect();
        const nav = phone.querySelector(".nav").getBoundingClientRect();
        const wk = phone.querySelector(".wk").getBoundingClientRect();
        notes.push(tag + ": chart " + Math.round(wk.height) + "px, " + phone.querySelectorAll(".trow").length + " rows, gaps " + Math.round(c1.top - blk.bottom) + " / " + Math.round(c2.top - c1.bottom) + ", icons end " + Math.round(nav.top - c2.bottom) + "px above the tab bar");
        if (c1.top - blk.bottom < 16 || c2.top - c1.bottom < 16) problems.push(tag + ": gaps too small");
        if (c2.bottom > nav.top + 0.5) problems.push(tag + ": icons run under the tab bar");
        phone.querySelectorAll(".hdr *, .blk *, .wdg *, .g6 .it").forEach(el => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || el.closest(".n") || el.closest(".hr")) return;
          if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") return;
          if (r.right > box.right - 11.5 || r.left < box.left + 15.5) problems.push(tag + ": <" + el.tagName.toLowerCase() + "> '" + (el.textContent || "").trim().slice(0, 24) + "' leaves the margin");
          if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") problems.push(tag + ": '" + (el.textContent || "").trim().slice(0, 24) + "' is " + (el.scrollWidth - el.clientWidth) + "px wider than its box");
        });
        phone.querySelectorAll(".label, .v, .nm, .seg span, .wkax span, .trow > span, .g6 .it span, .hrax span").forEach(el => {
          const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2;
          if (el.getBoundingClientRect().height > lh * 1.9 && !el.closest(".g6")) problems.push(tag + ": '" + el.textContent.trim().slice(0, 24) + "' wraps");
        });
        phone.querySelectorAll(".trow").forEach(row => { const a = row.children[1], z = row.children[2]; const r = document.createRange(); r.selectNodeContents(a); const w = r.getBoundingClientRect(); const gap = z.getBoundingClientRect().left - w.right; if (gap < 8) problems.push(tag + ": '" + row.textContent.trim().slice(0, 22) + "' name and detail " + Math.round(gap) + "px apart"); });
        phone.querySelectorAll(".g6 .it span").forEach(el => { const cell = el.parentElement.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(el); if (r.getBoundingClientRect().width > cell.width - 6) problems.push(tag + ": icon label '" + el.textContent.trim() + "' is too wide"); });
      });
      const missing = [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute("src"));
      return { notes, w: Math.ceil(board.width), h: Math.ceil(board.height), problems: [...new Set(problems)].slice(0, 20), missing, font: document.fonts.check("500 14px Inter") };
    `);
    await send("Emulation.setDeviceMetricsOverride", { width: info.w, height: info.h, deviceScaleFactor: 2, mobile: false });
    await sleep(250);
    const { data } = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: info.w, height: info.h, scale: 1 } });
    writeFileSync(join(DIR, "png", `${name}.png`), Buffer.from(data, "base64"));
    const bad = [...info.problems.map(p => "OVERFLOW " + p), ...info.missing.map(m => "MISSING IMAGE " + m), ...(info.font ? [] : ["FONT Inter not loaded"])];
    console.log(`${name} ${info.w}x${info.h}\n  ${info.notes.join("\n  ")}${bad.length ? "\n  " + bad.join("\n  ") : "\n  ok"}`);
  }
} finally { ws.close(); chrome.kill(); }
