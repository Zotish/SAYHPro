// Checks the home screen: the hour-by-hour chart, the four rows, the six icons.
export default async ({ go, run, shot, size, send }) => {
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `localStorage.setItem("haid-session","244123456");localStorage.setItem("haid-install-snoozed-at",String(Date.now()));`,
  });
  await go("/");

  const chart = () => run(`
    const bars = [...document.querySelectorAll('[aria-label*=": "]')].filter(b => b.getAttribute("aria-pressed") !== null);
    const box = bars.map(b => b.getBoundingClientRect());
    const fill = bars.map(b => b.firstElementChild.getBoundingClientRect());
    const gaps = fill.slice(1).map((r, i) => Math.round((r.left - (fill[i].left + fill[i].width)) * 10) / 10);
    const money = s => parseFloat((s.split(": ").pop() || "").replace(/[^0-9.]/g, "")) || 0;
    const income = (document.body.innerText.match(/Income\\s*\\n?\\s*₵?([\\d,.]+)/) || [])[1];
    return {
      bars: bars.length,
      barWidth: Math.round(fill[0].width * 10) / 10,
      gaps: [...new Set(gaps)],
      ticks: [...document.querySelectorAll("main span")].map(s => s.innerText).filter(t => /AM|PM/.test(t) && t.length < 7),
      sum: Math.round(bars.reduce((s, b) => s + money(b.getAttribute("aria-label")), 0) * 100) / 100,
      income,
      labels: bars.slice(0, 2).map(b => b.getAttribute("aria-label")),
    };
  `);

  console.log("TODAY", JSON.stringify(await chart()));
  console.log("ROWS", await run(`return [...document.querySelectorAll("main section:nth-of-type(2) button")].map(b => b.innerText.replace(/\\n/g, " · ")).slice(1)`));
  console.log("ICONS", await run(`return [...document.querySelectorAll("main section:last-of-type button")].map(b => b.innerText.trim())`));
  await shot("home-today");

  // tap an hour, read the readout
  console.log("TAP HOUR", await run(`
    const bars = [...document.querySelectorAll('[aria-pressed]')];
    const hit = bars.filter(b => parseFloat((b.getAttribute("aria-label").split(": ").pop()||"").replace(/[^0-9.]/g,"")) > 0).pop();
    hit.click(); await __w(300);
    return document.querySelector("main").innerText.split("\\n").find(l => /·/.test(l) && /(AM|PM)/.test(l));
  `));
  await run(`const b=[...document.querySelectorAll('[aria-pressed=true]')][0]; if(b) b.click(); await __w(250); return 1`);

  // Week and Month stay a bar a day
  await run(`await __tap("Week", 500); return 1`);
  console.log("WEEK", JSON.stringify(await chart()));
  await run(`await __tap("Month", 500); return 1`);
  console.log("MONTH", JSON.stringify(await chart()));

  // a custom period of one day goes hourly too
  await run(`await __tap("Custom", 500); return 1`);
  console.log("CUSTOM SHEET", await run(`return document.querySelector("[role=dialog]").innerText.split("\\n").slice(0, 6).join(" | ")`));
  console.log("ONE DAY", await run(`
    const g = [...document.querySelectorAll("[role=dialog] .grid-cols-7")].pop();
    const days = [...g.querySelectorAll("button")].filter(b => !b.disabled);
    days[days.length - 1].click(); await __w(250);
    await __tap("Show", 700);
    return [...document.querySelectorAll('[aria-pressed]')].length;
  `));
  await run(`await __tap("Today", 500); return 1`);

  // the three tools that moved
  await run(`await __tap("More", 600); return 1`);
  const more = await run(`return [...document.querySelectorAll("[role=dialog] button, .fixed button")].map(b => b.innerText.trim()).filter(Boolean)`);
  console.log("MORE", more.length, JSON.stringify(more));
  await shot("home-more");
  await run(`await __tap("Close", 400); return 1`);

  // room on four phones
  for (const [w, h] of [[360, 640], [360, 760], [390, 844], [430, 932]]) {
    await size(w, h);
    await run(`await __w(400); return 1`);
    console.log(`FIT ${w}x${h}`, JSON.stringify(await run(`
      const main = document.querySelector("main");
      const nav = document.querySelector("nav") || [...document.querySelectorAll("div")].pop();
      const icons = [...document.querySelectorAll("main section:last-of-type button")].pop();
      return {
        scrolls: main.scrollHeight - main.clientHeight,
        lastIconBottom: icons ? Math.round(icons.getBoundingClientRect().bottom) : null,
        viewport: innerHeight,
        overflow: __overflow(),
      };
    `)));
    await shot(`fit-${w}x${h}`);
  }
  await size(360, 760);
};
