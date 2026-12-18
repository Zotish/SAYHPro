// Renders design boards to PNG in headless Chrome and reports anything that is
// cut off inside a phone. Usage: node render.mjs <boardsDir> Name1 Name2 …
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

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--allow-file-access-from-files", "about:blank",
], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find(t => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error("Chrome did not start");
}

const ws = new WebSocket(await target());
await new Promise(r => (ws.onopen = r));
let seq = 0;
const waiting = new Map();
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  waiting.set(id, m => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const run = async expression => {
  const r = await send("Runtime.evaluate", { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

try {
  await send("Page.enable");
  await send("Runtime.enable");
  for (const name of names) {
    await send("Emulation.setDeviceMetricsOverride", { width: 1640, height: 960, deviceScaleFactor: 2, mobile: false });
    await send("Page.navigate", { url: pathToFileURL(join(DIR, `${name}.html`)).href });
    await sleep(700);
    const info = await run(`
      await document.fonts.ready;
      await Promise.all([...document.images].map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))));
      const board = document.querySelector(".board").getBoundingClientRect();
      const problems = [];
      document.querySelectorAll(".phone:not(.now)").forEach((phone, n) => {
        const tag = "ABCDEFG"[n];
        const box = phone.getBoundingClientRect();
        const body = phone.querySelector(".body");
        if (body && body.scrollHeight > body.clientHeight + 1) problems.push(tag + ": content is " + (body.scrollHeight - body.clientHeight) + "px too tall");
        phone.querySelectorAll(".body *, .sheet *").forEach(el => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return;
          if (r.right > box.right - 19.5 || r.left < box.left + 19.5) {
            if (el.closest(".tabbar") || (el.closest("svg") && el.tagName.toLowerCase() !== "svg")) return;
            problems.push(tag + ": <" + el.tagName.toLowerCase() + "> '" + (el.textContent || "").trim().slice(0, 24) + "' leaves the page margin by " + Math.round(Math.max(r.right - (box.right - 20), box.left + 20 - r.left)) + "px");
          }
          // text wider than its own box: cut off, or running into its neighbour
          if (el.scrollWidth > el.clientWidth + 1 && !el.closest("svg") && getComputedStyle(el).display !== "inline") problems.push(tag + ": '" + (el.textContent || "").trim().slice(0, 24) + "' is " + (el.scrollWidth - el.clientWidth) + "px wider than its box");
        });
        // lines of text that wrap where one line was meant
        phone.querySelectorAll(".row > span, .row > div, .seg span, .utabs span, .tile, .chip, .cap").forEach(el => {
          const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2;
          if (!el.querySelector("div,.sub,svg,br") && el.getBoundingClientRect().height > lh * 1.9) problems.push(tag + ": '" + el.textContent.trim().slice(0, 24) + "' wraps");
        });
      });
      const missing = [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute("src"));
      return { w: Math.ceil(board.width), h: Math.ceil(board.height), problems: [...new Set(problems)].slice(0, 12), missing, font: document.fonts.check("500 14px Inter") };
    `);
    await send("Emulation.setDeviceMetricsOverride", { width: info.w, height: info.h, deviceScaleFactor: 2, mobile: false });
    await sleep(250);
    const { data } = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: info.w, height: info.h, scale: 1 } });
    writeFileSync(join(DIR, "png", `${name}.png`), Buffer.from(data, "base64"));
    const notes = [...info.problems.map(p => "OVERFLOW " + p), ...info.missing.map(m => "MISSING IMAGE " + m), ...(info.font ? [] : ["FONT Inter not loaded"])];
    console.log(`${name} ${info.w}x${info.h} ${notes.length ? "\n  " + notes.join("\n  ") : "ok"}`);
  }
} finally {
  ws.close();
  chrome.kill();
}
