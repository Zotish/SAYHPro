// The demo shop at 6:40 PM again (same shift, so the same day's trading), with the Week and Month figures too.
import { writeFileSync } from "node:fs";
export default async ({ go, run, sleep, send }) => {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 18, 40, 0);
  const shift = target.getTime() - now.getTime();
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => { const Real = Date; const shift = ${shift}; class Shifted extends Real { constructor(...a) { if (a.length === 0) super(Real.now() + shift); else super(...a); } static now() { return Real.now() + shift; } } window.Date = Shifted; })();`,
  });
  await go("/");
  await run(`localStorage.setItem("haid-session", "244123456"); localStorage.setItem("haid-install-snoozed-at", String(Date.now()));`);
  await go("/");
  await sleep(1600);
  const figs = `return [...document.querySelectorAll("main section")][0].innerText.replace(/\\n+/g, " | ");`;
  const out = { clock: await run(`return new Date().toString().slice(0, 24);`) };
  out.todayLine = await run(figs);
  await run(`await __tap("Week", 600);`);
  out.weekLine = await run(figs);
  await run(`await __tap("Month", 600);`);
  out.monthLine = await run(figs);
  await run(`await __tap("Today", 600);`);
  out.byHour = await run(`
    const sales = JSON.parse(localStorage.getItem("dukan_sales"));
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const today = sales.filter(s => Date.parse(s.createdAt) >= t0.getTime());
    return Array.from({ length: 24 }, (_, h) => today.filter(s => new Date(s.createdAt).getHours() === h).reduce((sum, s) => sum + s.grandTotal, 0));
  `);
  out.week = await run(`
    const sales = JSON.parse(localStorage.getItem("dukan_sales"));
    const t0 = new Date(); t0.setHours(0, 0, 0, 0); const DAY = 86400000;
    return Array.from({ length: 7 }, (_, i) => { const k = 6 - i; const start = t0.getTime() - k * DAY;
      return { day: new Date(start).toLocaleDateString("en-US", { weekday: "short" }), total: sales.filter(s => { const t = Date.parse(s.createdAt); return t >= start && t < start + DAY; }).reduce((sum, s) => sum + s.grandTotal, 0) }; });
  `);
  out.today = await run(`
    const sales = JSON.parse(localStorage.getItem("dukan_sales"));
    const t0 = new Date(); t0.setHours(0, 0, 0, 0);
    const today = sales.filter(s => Date.parse(s.createdAt) >= t0.getTime()).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    return { count: today.length, last: today[today.length - 1].time, income: today.reduce((s, x) => s + x.grandTotal, 0) };
  `);
  out.rows = await run(`return [...document.querySelectorAll("main section")][1].innerText.replace(/\\n+/g, " | ");`);
  writeFileSync("/private/tmp/claude-501/s/620756457665/scratchpad/bc-figures.json", JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1).slice(0, 1800));
};
