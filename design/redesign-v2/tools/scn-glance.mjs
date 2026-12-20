// The demo shop late in the morning (11:52 AM): the Home screenshot for the "at a glance" board,
// and the real figures behind every graph on it. Run with snap.mjs:
//   node tools/snap.mjs "$PWD/now" tools/scn-glance.mjs
// Writes now/home-glance.jpg and now/glance-figures.json.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const NOW_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "now");

export default async ({ go, run, shot, sleep, send }) => {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 11, 52, 0);
  const shift = target.getTime() - now.getTime();
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => { const Real = Date; const shift = ${shift}; class Shifted extends Real { constructor(...a) { if (a.length === 0) super(Real.now() + shift); else super(...a); } static now() { return Real.now() + shift; } } window.Date = Shifted; })();`,
  });
  await go("/");
  await run(`localStorage.setItem("haid-session", "244123456"); localStorage.setItem("haid-install-snoozed-at", String(Date.now()));`);
  await go("/");
  await sleep(1800);
  await shot("home-glance");

  const out = { clock: await run(`return new Date().toString().slice(0, 24);`) };
  const section = n => `return [...document.querySelectorAll("main section")][${n}].innerText.replace(/\\n+/g, " | ");`;
  out.todayLine = await run(section(0));
  out.rows = await run(section(1));

  // Straight from what the app has saved, with the app's own restock rule
  Object.assign(out, await run(`
    const get = k => JSON.parse(localStorage.getItem(k) || "[]");
    const sales = get("dukan_sales"), customers = get("dukan_customers"), suppliers = get("dukan_suppliers"), expenses = get("dukan_expenses"), products = get("dukan_products"), accounts = get("dukan_accounts");
    const DAY = 86400000; const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const stamp = s => { const t = Date.parse(s.createdAt); return isNaN(t) ? new Date(s.date).getTime() : t; };
    const dayOf = k => sales.filter(s => { const t = stamp(s); return t >= t0.getTime() - k * DAY && t < t0.getTime() - (k - 1) * DAY; }).sort((a, b) => stamp(a) - stamp(b));
    const byHour = list => Array.from({ length: 24 }, (_, h) => list.filter(s => new Date(stamp(s)).getHours() === h).reduce((sum, s) => sum + s.grandTotal, 0));
    const each = list => list.map(s => { const d = new Date(stamp(s)); return { minute: d.getHours() * 60 + d.getMinutes(), time: s.time, total: s.grandTotal }; });
    const erp = await import("/src/utils/erpCalculations.ts");
    const low = erp.calculateRestockAdvisory({ products, sales }).filter(a => a.tier === "urgent" || a.tier === "soon");
    const money = { cash: 0, momo: 0, bank: 0 };
    for (const a of accounts) { if (a.id === "cash") money.cash += a.balance; else if (a.id === "bank" || /bank/i.test(a.name)) money.bank += a.balance; else money.momo += a.balance; }
    return {
      nowMinute: new Date().getHours() * 60 + new Date().getMinutes(),
      today: { byHour: byHour(dayOf(0)), sales: each(dayOf(0)) },
      yesterday: { byHour: byHour(dayOf(1)), sales: each(dayOf(1)) },
      money,
      owing: customers.filter(c => c.due > 0).map(c => ({ name: c.name, due: c.due, dueSince: c.dueSince })),
      low: low.map(a => ({ name: a.productName, stock: a.stock, daysLeft: a.daysLeft, tier: a.tier, budget: a.budget })),
      bills: [
        ...suppliers.filter(s => s.due > 0).map(s => ({ name: s.name, due: s.due, nextPayment: s.nextPayment })),
        ...expenses.filter(e => e.unpaid).map(e => ({ name: e.category, due: e.amount, nextPayment: new Date(e.date).toLocaleDateString("en-US", { month: "short", day: "numeric" }) })),
      ],
    };
  `));
  writeFileSync(join(NOW_DIR, "glance-figures.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify(out, null, 1).slice(0, 2600));
};
