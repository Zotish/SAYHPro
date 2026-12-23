// Renders green/<Name>.html to green/png/<Name>.png and reports anything clipped, wrapped, overlapping or out of the margins.
//   node tools/render-green.mjs [Name …]        (CDP = debug port, so several can run side by side)
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const DIR = join(fileURLToPath(new URL(".", import.meta.url)), "..", "green");
const names = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(DIR).filter(f => f.endsWith(".html")).map(f => f.slice(0, -5));
const PORT = Number(process.env.CDP || 9341), sleep = ms => new Promise(r => setTimeout(r, ms));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "green-"))}`, "--no-first-run", "--hide-scrollbars", "--allow-file-access-from-files", "about:blank"], { stdio: "ignore" });
let page; for (let i = 0; i < 60 && !page; i++) { await sleep(150); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === "page"); } catch {} }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r));
let seq = 0; const waiting = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
const send = (method, params = {}) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, m => (m.error ? no(new Error(method + ": " + m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params })); });
const run = async code => { const r = await send("Runtime.evaluate", { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
try {
  await send("Page.enable"); await send("Runtime.enable");
  for (const name of names) {
    await send("Emulation.setDeviceMetricsOverride", { width: 1640, height: 960, deviceScaleFactor: 2, mobile: false });
    await send("Page.navigate", { url: pathToFileURL(join(DIR, name + ".html")).href }); await sleep(450);
    const info = await run(`await document.fonts.ready; await Promise.all([...document.images].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; })));
      const bad = [], board = document.querySelector(".board").getBoundingClientRect(), heights = [];
      document.querySelectorAll(".phone:not(.now)").forEach((phone, n) => { const tag = "ABC"[n], box = phone.getBoundingClientRect(), sheet = phone.querySelector(".sheet, .body"), sb = sheet.getBoundingClientRect(); heights.push(Math.round(sb.height));
        if (sb.top < box.top + 28 && sheet.classList.contains("sheet")) bad.push(tag + ": sheet is too tall (" + Math.round(sb.height) + ")"); if (sheet.scrollHeight > sheet.clientHeight + 1) bad.push(tag + ": content too tall by " + (sheet.scrollHeight - sheet.clientHeight));
        sheet.querySelectorAll("*").forEach(el => { const r = el.getBoundingClientRect(); if (!r.width || !r.height || (el.closest("svg") && el.tagName.toLowerCase() !== "svg")) return; const t = (el.textContent || "").trim().slice(0, 26);
          if (r.right > box.right - 12 || r.left < box.left + 12) bad.push(tag + ": '" + t + "' leaves the margin by " + Math.round(Math.max(r.right - box.right + 20, box.left + 20 - r.left))); if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline" && !el.closest("svg") && !el.querySelector(".knob")) bad.push(tag + ": '" + t + "' is " + (el.scrollWidth - el.clientWidth) + "px too wide"); });
        sheet.querySelectorAll(".ln,.tap,.hb,.hd,.words,.ends").forEach(row => { const kids = [...row.children].map(k => k.getBoundingClientRect()).filter(r => r.width); for (let i = 1; i < kids.length; i++) if (kids[i].left < kids[i - 1].right + 5.5) bad.push(tag + ": '" + row.innerText.replace(/\\n/g, " ").slice(0, 40) + "' parts touch"); }); });
      document.querySelectorAll(".cap").forEach(c => { if (c.scrollWidth > c.clientWidth + 1) bad.push("caption too long: " + c.innerText); });
      return { w: Math.ceil(board.width), h: Math.ceil(board.height), heights, bad: [...new Set(bad)].slice(0, 14), missing: [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute("src")), font: document.fonts.check("500 14px Inter") };`);
    await send("Emulation.setDeviceMetricsOverride", { width: info.w, height: info.h, deviceScaleFactor: 2, mobile: false }); await sleep(150);
    const { data } = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: info.w, height: info.h, scale: 1 } });
    writeFileSync(join(DIR, "png", name + ".png"), Buffer.from(data, "base64"));
    const notes = [...info.bad, ...info.missing.map(m => "missing image " + m), ...(info.font ? [] : ["Inter did not load"])];
    console.log(`${name} ${info.w}x${info.h} sheets ${info.heights.join("/")} ${notes.length ? "\n  " + notes.join("\n  ") : "ok"}`);
  }
} finally { ws.close(); chrome.kill(); }
