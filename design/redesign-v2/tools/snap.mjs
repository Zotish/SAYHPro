// Drives the running app in headless Chrome at phone size and saves screenshots.
// Usage: node snap.mjs <outDir> <scenario.mjs>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const OUT = process.argv[2];
const scenario = (await import(pathToFileURL(resolve(process.argv[3])).href)).default;
const APP = "http://localhost:8443";
const PORT = 9349;
const PROFILE = join(tmpdir(), "haid-snap-chrome");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
mkdirSync(OUT, { recursive: true });
rmSync(PROFILE, { recursive: true, force: true });
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--window-size=360,760", "about:blank"], { stdio: "ignore" });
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
const errors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push("console.error: " + m.params.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 300));
};
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, m => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result))); ws.send(JSON.stringify({ id, method, params })); });
const run = async expression => {
  const r = await send("Runtime.evaluate", { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const size = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
const shot = async name => { const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: 88 }); writeFileSync(join(OUT, name + ".jpg"), Buffer.from(data, "base64")); console.log("shot", name); };
const go = async url => { await send("Page.navigate", { url: url.startsWith("http") ? url : APP + url }); await sleep(1600); };
const HELPERS = `
  window.__w = ms => new Promise(r => setTimeout(r, ms));
  window.__btn = (t, scope) => [...(scope || document).querySelectorAll("button, a, [role=button]")].filter(b => b.offsetParent !== null).find(b => (b.innerText.trim().replace(/\\s+/g, " ") === t) || b.getAttribute("aria-label") === t) || [...(scope || document).querySelectorAll("button, a")].filter(b => b.offsetParent !== null).find(b => b.innerText.trim().replace(/\\s+/g, " ").startsWith(t));
  window.__tap = async (t, ms = 350) => { const d = [...document.querySelectorAll("[role=dialog]")].pop(); const b = (d && __btn(t, d)) || __btn(t); if (!b) throw new Error("no button: " + t); b.click(); await __w(ms); };
  window.__text = () => document.body.innerText.replace(/\\n+/g, " | ");
  window.__overflow = () => ({ x: document.documentElement.scrollWidth - innerWidth, cut: [...document.querySelectorAll("main *, form *")].filter(e => e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && e.offsetParent !== null && getComputedStyle(e).display !== "inline").map(e => e.innerText.trim().slice(0, 30)).slice(0, 8) });
`;
const page = async expression => run(HELPERS + expression);
try {
  await send("Page.enable"); await send("Runtime.enable");
  await size(360, 760);
  await scenario({ go, run: page, shot, sleep, size, APP, send });
  console.log(errors.length ? "PAGE ERRORS:\n  " + [...new Set(errors)].slice(0, 8).join("\n  ") : "no page errors");
} finally { ws.close(); chrome.kill(); }
