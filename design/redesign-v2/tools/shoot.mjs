// Screenshots of the three financial statements from the running dev server,
// taken in headless Chrome at phone size. Usage: node shoot.mjs <outDir>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const OUT = process.argv[2];
const APP = "http://localhost:8443";
const PORT = 9347;
const PROFILE = join(tmpdir(), "haid-shoot-chrome");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
mkdirSync(OUT, { recursive: true });
rmSync(PROFILE, { recursive: true, force: true });

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--window-size=360,760", "about:blank",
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
const size = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
const shot = async name => {
  const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
  writeFileSync(join(OUT, name), Buffer.from(data, "base64"));
  console.log("shot", name);
};
const go = async url => { await send("Page.navigate", { url }); await sleep(1800); };

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await size(360, 760);
  await go(APP + "/");
  await run(`localStorage.setItem("haid-session", "244123456"); localStorage.setItem("haid-install-snoozed-at", String(Date.now()));`);
  await go(APP + "/?screen=reports");

  // A shop that has used every part of the books
  const figures = await run(`
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const ctx = () => { const rootEl = document.getElementById("root"); const key = Object.keys(rootEl).find(k => k.startsWith("__reactContainer$")); let found = null; const walk = (f, depth) => { if (!f || found || depth > 300) return; const v = f.memoizedProps && f.memoizedProps.value; if (v && typeof v.completeSale === "function" && v.ledger) { found = v; return; } walk(f.child, depth + 1); walk(f.sibling, depth + 1); }; walk(rootEl[key].stateNode.current, 0); return found; };
    const step = async fn => { fn(ctx()); await wait(220); };
    await step(c => c.addFixedAsset({ name: "Deep freezer", cost: 3000, lifeYears: 5, paidFrom: "bank" }));
    await step(c => c.addFixedAsset({ name: "Shelves", cost: 800, lifeYears: 10, paidFrom: "owner" }));
    await step(c => { const o = c.smeLoanOffers.find(x => x.id === "LOAN-ECO-01"); c.applySMELoan(o.id, o.eligibleAmount); });
    await step(c => c.repayLoan("LOAN-ECO-01", 1250, 225, "bank"));
    await step(c => c.addCashDeposit("bank", 1000, "Savings", "capital"));
    await step(c => c.addCashDeposit("cash", 150, "Room rent", "income"));
    await step(c => c.addExpense({ category: "Electricity", categoryBn: "Electricity", amount: 220, date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }), paidFrom: "", note: "ECG bill", type: "operational", unpaid: true }));
    await step(c => c.adjustStock(5, -2, "Damaged"));
    await wait(400);
    const fs = await import("/src/utils/financialStatements.ts");
    const c = ctx();
    const b = { sales: c.sales, expenses: c.expenses, purchases: c.purchases, products: c.products, customers: c.customers, suppliers: c.suppliers, accounts: c.accounts, ledger: c.ledger, fixedAssets: c.fixedAssets, openingCapital: c.books.openingCapital, openedAt: c.books.openedAt };
    const out = { all: { pl: fs.buildProfitAndLoss(b), cf: fs.buildCashFlow(b) }, bs: fs.buildBalanceSheet(b), months: {} };
    for (const p of ["month", "lastMonth"]) out.months[p] = { pl: fs.buildProfitAndLoss(b, fs.statementRange(p)), cf: fs.buildCashFlow(b, fs.statementRange(p)) };
    return out;
  `);
  writeFileSync(join(OUT, "figures.json"), JSON.stringify(figures, null, 1));
  await sleep(5500); // let the toasts leave

  const tab = async name => {
    await run(`const b = [...document.querySelectorAll("main button")].find(x => x.innerText.trim() === ${JSON.stringify(name)}); if (!b) throw new Error("no tab ${name}"); b.click(); await new Promise(r => setTimeout(r, 500)); window.scrollTo(0, 0); document.querySelectorAll("*").forEach(e => { if (e.scrollTop) e.scrollTop = 0; });`);
  };
  const tall = async () => {
    // The whole statement in one picture: grow the viewport until nothing scrolls
    const h = await run(`const sc = [...document.querySelectorAll("*")].filter(e => e.scrollHeight > e.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)); return Math.max(document.documentElement.scrollHeight, ...sc.map(e => e.scrollHeight + (innerHeight - e.clientHeight)));`);
    await size(360, Math.min(4000, Math.ceil(h) + 8));
    await sleep(500);
  };

  for (const [name, file] of [["Profit & loss", "pl"], ["Balance sheet", "balance"], ["Cash flow", "cash"]]) {
    await size(360, 760);
    await tab(name);
    await sleep(300);
    await shot(`statements-${file}.jpg`);
    await tall();
    await shot(`statements-${file}-full.jpg`);
  }
  console.log("done");
} finally {
  ws.close();
  chrome.kill();
}
