// Writes HomeGlance.html: Home as it is today, next to three ways to draw the middle
// of the page as graphs. The header, period tabs, three figures, six icons and tab bar
// stay exactly as they are. Every graph is sized from now/glance-figures.json, which
// tools/scn-glance.mjs takes off the running app, so nothing is invented.
// Usage (from design/redesign-v2): node tools/make_glance.mjs "$PWD"
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = process.argv[2] || ".";
const F = JSON.parse(readFileSync(join(DIR, "now", "glance-figures.json"), "utf8"));
const SRC = readFileSync(join(DIR, "HomeSix.html"), "utf8");

/** The balanced <div> … </div> that starts at index i. */
function divBlock(s, i) {
  let depth = 0, j = i;
  for (;;) {
    const a = s.indexOf("<div", j), b = s.indexOf("</div>", j);
    if (b === -1) throw new Error("unbalanced");
    if (a !== -1 && a < b) { depth++; j = a + 4; }
    else { depth--; j = b + 6; if (depth === 0) return s.slice(i, j); }
  }
}
// Header and icon artwork as already drawn for the other Home boards; the wallet is called "Money" in the app now
const HEADER = divBlock(SRC, SRC.indexOf('<div class="hdr">'));
const GRID6 = divBlock(SRC, SRC.indexOf('<div class="g6">')).replace("Cash &amp;<br>Accounts", "Money");

// ---------- figures, straight off the app's own Home ----------
const cedi = n => "₵" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const after = (line, word, k = 1) => { const p = line.split(" | "); return p[p.indexOf(word) + k]; };
const SALES = after(F.todayLine, "Sales"), EXPENSE = after(F.todayLine, "Expense"), PROFIT = after(F.todayLine, "Profit");
const CASH = after(F.rows, "Cash drawer"), MOMO = after(F.rows, "MoMo"), BANK = after(F.rows, "Bank");
const COLLECT = after(F.rows, "Collect", 3), BUY = after(F.rows, "Buy", 3), PAY = after(F.rows, "Pay", 3);
const LAST_SALE = after(F.rows, "Shop"), SALE_COUNT = Number(after(F.rows, "Shop", 3));

const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
const same = (what, a, b) => { if (a !== b) throw new Error(`${what}: the graph adds up to ${a} but the app shows ${b}`); };
same("sales", cedi(sum(F.today.sales, s => s.total)), SALES);
same("collect", cedi(sum(F.owing, c => c.due)), COLLECT);
same("buy", cedi(sum(F.low, a => a.budget)), BUY);
same("pay", cedi(sum(F.bills, b => b.due)), PAY);
same("sales count", F.today.sales.length, SALE_COUNT);
same("money", [cedi(F.money.cash), cedi(F.money.momo), cedi(F.money.bank)].join(), [CASH, MOMO, BANK].join());

// ---------- which part of each job comes first (the dark part of its graph) ----------
const DAY = 86400000;
const clock = new Date(F.clock);
const today0 = new Date(clock.getFullYear(), clock.getMonth(), clock.getDate()).getTime();
/** "Nov 15" has no year: read it as this year, or the one next to it when that lands on the wrong side of today. */
const dayOf = (text, past) => {
  const d = new Date(`${text} ${clock.getFullYear()}`);
  if (past && d.getTime() > today0 + DAY) d.setFullYear(d.getFullYear() - 1);
  if (!past && d.getTime() < today0 - 180 * DAY) d.setFullYear(d.getFullYear() + 1);
  return Math.round((d.getTime() - today0) / DAY);
};
// Collect: owed for more than 30 days (the app's own credit-aging alert uses the same line)
const owing = F.owing.map(c => ({ amount: c.due, age: -dayOf(c.dueSince, true) })).sort((a, b) => b.age - a.age).map(c => ({ ...c, first: c.age > 30 }));
// Buy: what the restock advice calls urgent
const low = F.low.map(a => ({ amount: a.budget, days: a.daysLeft ?? 9999, first: a.tier === "urgent" })).sort((a, b) => Number(b.first) - Number(a.first) || a.days - b.days);
// Pay: late, or due today
const bills = F.bills.map(b => ({ amount: b.due, away: dayOf(b.nextPayment, false) })).sort((a, b) => a.away - b.away).map(b => ({ ...b, first: b.away <= 0 }));
const firsts = list => list.filter(x => x.first).length;
const JOBS = [
  { verb: "Collect", count: owing.length, unit: owing.length === 1 ? "customer" : "customers", amount: COLLECT, parts: owing, note: `${firsts(owing)} over 30d` },
  { verb: "Buy", count: low.length, unit: low.length === 1 ? "item" : "items", amount: BUY, parts: low, note: `${firsts(low)} urgent` },
  { verb: "Pay", count: bills.length, unit: bills.length === 1 ? "bill" : "bills", amount: PAY, parts: bills, note: `${firsts(bills)} due now` },
];
const NOTE = j => `<i class="key"></i>${j.note}`;

// ---------- the parts every phone keeps ----------
const TOP =
  '<div class="tabs"><span class="on">Today</span><span>Week</span><span>Month</span><span>Custom</span></div>' +
  `<div class="f3"><div><div class="label"><i class="key"></i>Sales</div><div class="v">${SALES}</div></div>` +
  `<div><div class="label">Expense</div><div class="v">${EXPENSE}</div></div>` +
  `<div><div class="label">Profit</div><div class="v pos">${PROFIT}</div></div></div>`;
const UNDER_CHART = `<div class="note"><span><i class="key lt"></i>Yesterday</span><span>${SALE_COUNT} sales · last ${LAST_SALE}</span></div>`;

// ---------- graphs ----------
/** Today's hours in dark green in front of yesterday's in light green, on one scale. */
function hourBars(height, ticks) {
  const top = Math.max(...F.today.byHour, ...F.yesterday.byHour) || 1;
  const pct = v => (v > 0 ? Math.max(4, (100 * v) / top).toFixed(1) : 0);
  const cols = F.today.byHour.map((t, h) => {
    const y = F.yesterday.byHour[h];
    return `<span>${y > 0 ? `<i style="height: ${pct(y)}%"></i>` : ""}${t > 0 ? `<i class="t" style="height: ${pct(t)}%"></i>` : ""}</span>`;
  }).join("");
  const axis = ticks
    ? `<div class="hax few">${ticks.map(([h, text]) => `<span style="grid-column: ${h + 1}">${text}</span>`).join("")}</div>`
    : `<div class="hax">${F.today.byHour.map((_, h) => `<span>${h}</span>`).join("")}</div>`;
  return `<div><div class="hc" style="height: ${height}px">${cols}</div>${axis}${UNDER_CHART}</div>`;
}

/** Money taken since opening, as a running total: today's line against yesterday's. */
function paceLines(width, height) {
  const OPEN = 6, CLOSE = 22; // the trading day on the x axis
  const nowHour = F.nowMinute / 60;
  const running = (sales, upTo) => {
    const pts = [[OPEN, 0]];
    for (let h = OPEN + 1; h <= Math.ceil(upTo); h++) {
      const at = Math.min(h, upTo);
      pts.push([at, sum(sales.filter(s => s.minute < at * 60 || (at === upTo && s.minute <= at * 60)), s => s.total)]);
    }
    const first = pts.findIndex(p => p[1] > 0);
    return first > 0 ? pts.slice(first - 1) : pts;
  };
  const yest = running(F.yesterday.sales, CLOSE), today = running(F.today.sales, nowHour);
  const top = Math.max(yest[yest.length - 1][1], today[today.length - 1][1]) || 1;
  const base = height - 1.5, room = height - 10;
  const x = h => 1 + ((h - OPEN) / (CLOSE - OPEN)) * (width - 2), y = v => base - (v / top) * room;
  const path = pts => pts.map(([h, v], i) => `${i ? "L" : "M"}${x(h).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const [endH, endV] = today[today.length - 1];
  const yestByNow = sum(F.yesterday.sales.filter(s => s.minute <= F.nowMinute), s => s.total);
  const gap = endV - yestByNow;
  const lead = gap === 0 ? "Level with yesterday" : `${cedi(Math.abs(gap))} ${gap > 0 ? "ahead of" : "behind"} yesterday`;
  const ticks = [[6, "6 AM"], [9, "9"], [12, "12"], [15, "3"], [18, "6"], [21, "9 PM"]];
  return (
    `<div><div class="pace" style="height: ${height}px"><div class="lead${gap > 0 ? " pos" : ""}">${lead}</div>` +
    `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">` +
    `<path d="${path(today)}L${x(endH).toFixed(1)} ${base}L${x(today[0][0]).toFixed(1)} ${base}Z" fill="#F0FDF4"/>` +
    `<path d="${path(yest)}" fill="none" stroke="#86EFAC" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="${path(today)}" fill="none" stroke="#15803D" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<circle cx="${x(endH).toFixed(1)}" cy="${y(endV).toFixed(1)}" r="4.5" fill="#15803D" stroke="#FFFFFF" stroke-width="2"/></svg></div>` +
    `<div class="pax">${ticks.map(([h, text]) => `<span style="left: ${x(h).toFixed(1)}px">${text}</span>`).join("")}</div>${UNDER_CHART}</div>`
  );
}

/** Where the money is: one bar cut by amount, the darker the nearer to hand. */
const MONEY_BAR =
  `<div class="f3"><div><div class="label"><i class="key"></i>Cash drawer</div><div class="v">${CASH}</div></div>` +
  `<div><div class="label"><i class="key md"></i>MoMo</div><div class="v">${MOMO}</div></div>` +
  `<div><div class="label"><i class="key lt"></i>Bank</div><div class="v">${BANK}</div></div></div>` +
  `<div class="split"><i style="flex: ${F.money.cash}"></i><i class="md" style="flex: ${F.money.momo}"></i><i class="lt" style="flex: ${F.money.bank}"></i></div>`;

/** The same split as a ring, the total in the middle. */
function moneyRing(size) {
  const r = size / 2 - 6, c = 2 * Math.PI * r, gap = 2;
  const total = F.money.cash + F.money.momo + F.money.bank;
  let at = 0;
  const arcs = [[F.money.cash, "#15803D"], [F.money.momo, "#86EFAC"], [F.money.bank, "#BBF7D0"]].map(([v, colour]) => {
    const len = (v / total) * c;
    const arc = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${colour}" stroke-width="8" stroke-dasharray="${Math.max(1, len - gap).toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-at - gap / 2).toFixed(2)}"/>`;
    at += len;
    return arc;
  }).join("");
  const row = (key, name, value) => `<div class="mrow"><span><i class="key${key}"></i>${name}</span><span class="num">${value}</span></div>`;
  return (
    `<div class="mring"><div class="ring" style="width: ${size}px; height: ${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><g transform="rotate(-90 ${size / 2} ${size / 2})">${arcs}</g></svg><span class="tot">${cedi(total)}</span></div>` +
    `<div class="mleg">${row("", "Cash drawer", CASH)}${row(" md", "MoMo", MOMO)}${row(" lt", "Bank", BANK)}</div></div>`
  );
}

/** A · one line per job, and under it a bar cut by amount: one piece per customer, item or bill. */
const JOB_ROWS = `<div class="jobs">${JOBS.map(j =>
  `<div class="job"><div class="jl"><span class="vb">${j.verb}</span><span class="what">${j.count} ${j.unit}</span><span class="nt">${NOTE(j)}</span><span class="am">${j.amount}</span></div>` +
  `<div class="sg">${j.parts.map(p => `<i${p.first ? ' class="on"' : ""} style="flex: ${p.amount}"></i>`).join("")}</div></div>`).join("")}</div>`;

/** B · the three jobs side by side, one short piece per customer, item or bill. */
const JOB_CELLS = `<div class="f3 j3">${JOBS.map(j =>
  `<div><div class="label"><span class="vb">${j.verb}</span> ${j.count}</div><div class="v">${j.amount}</div>` +
  `<div class="cs">${j.parts.map(p => `<i${p.first ? ' class="on"' : ""}></i>`).join("")}</div><div class="jn">${NOTE(j)}</div></div>`).join("")}</div>`;

/** C · a ring per job: one piece per customer, item or bill, how many there are in the middle. */
function jobRing(j, size) {
  const r = size / 2 - 5, c = 2 * Math.PI * r, gap = 5, n = j.parts.length, len = (c - n * gap) / n;
  const arcs = j.parts.map((p, i) =>
    `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${p.first ? "#15803D" : "#BBF7D0"}" stroke-width="6" stroke-dasharray="${len.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-i * (len + gap) - gap / 2).toFixed(2)}"/>`).join("");
  return (
    `<div class="rg"><div class="ring" style="width: ${size}px; height: ${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><g transform="rotate(-90 ${size / 2} ${size / 2})">${arcs}</g></svg><span class="ct">${j.count}</span></div>` +
    `<div class="vb">${j.verb}</div><div class="v">${j.amount}</div><div class="jn">${NOTE(j)}</div></div>`
  );
}
const JOB_RINGS = `<div class="rings">${JOBS.map(j => jobRing(j, 64)).join("")}</div>`;

// ---------- the board ----------
// Room for a graph inside a 360px phone: its 1px border and the 16px margins taken off
const WIDTH = 326;
const phone = (cap, chart, rest) =>
  `<div><div class="cap">${cap}</div><div class="phone hp">${HEADER}<div class="main"><div class="blk">${TOP}${chart}</div>` +
  `<div class="wdg">${rest}</div>${GRID6}</div><img class="nav" src="now/home-nav.jpg" alt=""></div></div>`;

const STYLE = `
.hp .hdr { flex: none; height: 56px; padding: 0 12px 0 16px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #F1F2F4; }
.hp .ini { width: 38px; height: 38px; flex: none; border-radius: 50%; border: 1px solid #E5E7EB; display: grid; place-items: center; font-size: 13px; font-weight: 500; color: #374151; }
.hp .who { flex: 1; min-width: 0; }
.hp .nm { display: flex; align-items: center; gap: 6px; font-size: 16px; font-weight: 600; white-space: nowrap; }
.hp .ib { position: relative; width: 38px; height: 38px; flex: none; display: grid; place-items: center; color: #111827; }
.hp .ib .n { position: absolute; top: 3px; right: 2px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: #15803D; color: #FFFFFF; font-size: 10px; font-weight: 600; line-height: 16px; text-align: center; }
.hp .main { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: space-between; padding: 12px 0 8px; overflow: hidden; }
.hp .blk, .hp .wdg { padding: 0 16px; display: flex; flex-direction: column; flex: none; }
.hp .blk { gap: 10px; }
.hp .wdg { border-top: 1px solid #F1F2F4; margin: 0 16px; padding: 12px 0 0; }
.phone .nav { width: 360px; display: block; flex: none; }

/* kept as it is in the app: period tabs and the three figures */
.tabs { display: flex; justify-content: space-between; margin: 0 -16px; padding: 0 16px; border-bottom: 1px solid #E5E7EB; font-size: 14px; }
.tabs span { padding-bottom: 9px; margin-bottom: -1px; border-bottom: 2px solid transparent; color: #6B7280; }
.tabs .on { color: #111827; font-weight: 500; border-bottom-color: #111827; }
.f3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.f3 > div + div { border-left: 1px solid #F1F2F4; padding-left: 14px; }
.v { font-size: 16px; font-weight: 500; font-variant-numeric: tabular-nums; margin-top: 3px; white-space: nowrap; }
.key { display: inline-block; width: 8px; height: 8px; border-radius: 2px; background: #15803D; margin-right: 6px; vertical-align: 1px; }
.key.md { background: #86EFAC; }
.key.lt { background: #BBF7D0; }

/* sales by the hour: today in front of yesterday */
.hc, .hax { display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); column-gap: 1px; }
.hc { border-bottom: 1px solid #E5E7EB; }
.hc span { position: relative; }
.hc i { position: absolute; left: 0; right: 0; bottom: 0; background: #BBF7D0; border-radius: 2px 2px 0 0; }
.hc i.t { background: #15803D; }
.hax { margin-top: 5px; font-size: 10px; line-height: 13px; color: #6B7280; text-align: center; }
.hax.few { font-size: 11px; }
.hax.few span { grid-row: 1; display: flex; justify-content: center; white-space: nowrap; }
.note { display: flex; justify-content: space-between; margin-top: 6px; font-size: 12px; line-height: 14px; color: #6B7280; white-space: nowrap; }
.note .key, .jn .key, .nt .key { width: 7px; height: 7px; margin-right: 5px; vertical-align: 0; }

/* B · running total */
.pace { position: relative; border-bottom: 1px solid #E5E7EB; }
.pace svg { display: block; }
.lead { position: absolute; left: 0; top: 0; font-size: 13px; font-weight: 500; line-height: 16px; white-space: nowrap; }
.pax { position: relative; height: 13px; margin-top: 5px; font-size: 11px; line-height: 13px; color: #6B7280; }
.pax span { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
.pax span:first-child { transform: none; }

/* money: one bar cut three ways, or a ring */
.split { display: flex; gap: 2px; height: 8px; margin-top: 9px; }
.split i { background: #15803D; border-radius: 2px; min-width: 3px; }
.split i.md { background: #86EFAC; }
.split i.lt { background: #BBF7D0; }
.ring { position: relative; flex: none; }
.ring svg { display: block; }
.ring span { position: absolute; inset: 0; display: grid; place-items: center; font-weight: 500; font-variant-numeric: tabular-nums; }
.ring .ct { font-size: 18px; }
.ring .tot { font-size: 12px; }
.mring { display: flex; align-items: center; gap: 20px; }
.mleg { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.mrow { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; color: #6B7280; white-space: nowrap; }
.mrow .num { font-size: 15px; color: #111827; }

/* the three jobs */
.vb { font-weight: 600; color: #15803D; }
.jn, .nt { font-size: 12px; line-height: 14px; color: #6B7280; white-space: nowrap; }
.jobs { margin-top: 10px; border-top: 1px solid #F1F2F4; }
.job { padding: 8px 0 9px; border-bottom: 1px solid #F1F2F4; }
.jl { display: flex; align-items: baseline; gap: 6px; font-size: 14px; line-height: 20px; white-space: nowrap; }
.jl .vb { width: 56px; flex: none; }
.jl .what { flex: 1; min-width: 0; }
.jl .am { min-width: 62px; flex: none; text-align: right; font-weight: 500; font-variant-numeric: tabular-nums; }
.sg { display: flex; gap: 2px; height: 5px; margin-top: 6px; }
.sg i, .cs i { background: #BBF7D0; border-radius: 2px; min-width: 3px; }
.sg i.on, .cs i.on { background: #15803D; }
.j3 { margin-top: 14px; padding-top: 12px; border-top: 1px solid #F1F2F4; }
.j3 > div { padding-right: 14px; }
.j3 > div:last-child { padding-right: 0; }
.cs { display: flex; gap: 3px; height: 5px; margin-top: 9px; }
.cs i { flex: 1; }
.j3 .jn { margin-top: 7px; }
.rings { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); text-align: center; }
.rg .ring { margin: 0 auto 8px; }
.rg .vb { font-size: 13px; line-height: 16px; }
.rg .v { margin-top: 1px; }
.rg .jn { margin-top: 3px; }
.rings + .mring { margin-top: 16px; padding-top: 14px; border-top: 1px solid #F1F2F4; }

.g6 { flex: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 2px 16px; }
.g6 .it { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 4px; font-size: 12px; font-weight: 500; line-height: 1.25; text-align: center; color: #111827; }
.ic { position: relative; width: 40px; height: 40px; display: grid; place-items: center; color: #111827; }
`;

const page =
  '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Home at a glance</title>\n' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap">\n' +
  `<link rel="stylesheet" href="base.css">\n<style>${STYLE}</style>\n</head>\n<body>\n<div class="board">\n` +
  "<h1>Home · the middle of the page as graphs, three ways</h1>\n<div class=\"grid\">\n" +
  '<div><div class="cap">Now</div><div class="phone now"><img src="now/home-glance.jpg" alt="Home today"></div></div>\n' +
  phone("<b>A</b> · Simple list: a bar on every line", hourBars(68), MONEY_BAR + JOB_ROWS) + "\n" +
  phone("<b>B</b> · Chart first: today against yesterday", paceLines(WIDTH, 120), MONEY_BAR + JOB_CELLS) + "\n" +
  phone("<b>C</b> · Action first: a ring for each job", hourBars(40, [[6, "6 AM"], [12, "12 PM"], [18, "6 PM"]]), JOB_RINGS + moneyRing(84)) + "\n" +
  "</div>\n</div>\n</body>\n</html>\n";
writeFileSync(join(DIR, "HomeGlance.html"), page);
console.log("jobs", JOBS.map(j => `${j.verb} ${j.count} (${j.note}) ${j.amount}`).join(" | "), "| sales", SALES, EXPENSE, PROFIT, "| money", CASH, MOMO, BANK);
