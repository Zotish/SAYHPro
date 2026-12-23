// What every green button opens, filled in with one worked example, for the "green" boards.
//   KEYS=due,customer node tools/snap.mjs "$PWD/green/now" tools/scn-green.mjs      (no KEYS = all of them)
// Writes green/now/<key>.jpg and green/now/behind-<key>.jpg (the page underneath) and prints each sheet's fields.
// The clock is moved to 4:20 PM so the demo shop's afternoon is the same on every run.
const HELP = `
  const setv = (el, v) => { if (!el) throw new Error("no field for " + v); const P = el.tagName === "TEXTAREA" ? HTMLTextAreaElement : el.tagName === "SELECT" ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, "value").set.call(el, v); el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); };
  const top = () => [...document.querySelectorAll("[role=dialog]")].pop() || document;
  const ph = p => [...top().querySelectorAll("input,textarea")].find(e => (e.placeholder || "").startsWith(p));
  const nums = () => [...top().querySelectorAll("input[type=number]")];
  const pick = (n, re) => { const s = [...top().querySelectorAll("select")][n]; const o = [...s.options].find(o => re.test(o.text)); if (!o) throw new Error("no option " + re); setv(s, o.value); };
  const shut = async () => { for (let i = 0; i < 3 && document.querySelector("[role=dialog]"); i++) { [...top().querySelectorAll("button")].find(b => /close/i.test(b.getAttribute("aria-label") || ""))?.click(); await __w(400); } };
  const row = re => { const b = [...top().querySelectorAll("button, [role=radio], [role=button]")].filter(b => b.offsetParent).find(b => re.test(b.innerText)); if (!b) throw new Error("nothing says " + re); b.click(); return __w(260); };`;
const DUMP = `
  const root = [...document.querySelectorAll("[role=dialog]")].pop() || document.querySelector("main") || document.body; const seen = [];
  const walk = el => { for (const n of el.childNodes) { if (n.nodeType === 3) { const t = n.textContent.trim(); if (t) seen.push(t); continue; } if (n.nodeType !== 1 || getComputedStyle(n).display === "none") continue; const tag = n.tagName.toLowerCase();
    if (tag === "input" || tag === "textarea") { seen.push("<" + (n.value || "empty: " + n.placeholder) + ">"); continue; } if (tag === "select") { seen.push("<" + (n.selectedOptions[0]?.text || "") + " v>"); continue; }
    if (tag === "button") { seen.push("[" + (n.innerText.trim().replace(/\\s+/g, " ") || n.getAttribute("aria-label") || "icon") + "]"); continue; } if (tag !== "svg") walk(n); } };
  walk(root); return seen.join(" · ").slice(0, 900);`;
const FLOWS = {
  restock: ["inventory", `await __tap("Restock", 500);`, `await row(/Ideal/);`],
  due: ["dues", `await __tap("Record a due", 400);`, `setv(nums()[0], "120");`],
  customer: ["customers", `await __tap("Add Customer", 400);`, `setv(ph("e.g. Ama"), "Adwoa Boateng"); setv(ph("024"), "024 555 0142"); setv(ph("e.g. Osu"), "Osu, Accra"); setv(nums()[0], "60");`],
  supplier: ["suppliers", `await __tap("Add supplier", 400);`, `setv(ph("e.g. Wilmar"), "Adom Wholesale"); setv(ph("024"), "030 255 0177"); setv(nums()[0], "450"); setv(top().querySelector("input[type=date]"), "2027-01-10");`],
  purchase: ["purchases", `await __tap("New purchase", 400);`, `pick(1, /Frytol/); await __w(150); setv(nums()[0], "10"); await __w(100); await __tap("Add item", 350); pick(1, /Gino/); await __w(150); setv(nums()[0], "6"); await __w(150);`],
  expense: ["expenses", `await __tap("Add Expense", 400);`, `setv(nums()[0], "150"); await row(/^Electricity$/); pick(0, /MTN/); setv(ph("e.g. ECG"), "ECG prepaid");`],
  period: ["expenses", `await __tap("Last 30D", 400);`, `setv(nums()[0], "45");`],
  income: ["cash", `await __tap("Income", 400);`, `setv(nums()[0], "250"); await row(/^Service fee$/); setv(ph("e.g. Kwame"), "Kwame Mensah"); await row(/MTN MoMo/);`],
  tax: ["tax", `await __tap("Pay now", 400);`, ``],
  employee: ["employees", `await __tap("Add employee", 400);`, `setv(ph("e.g. Kojo"), "Efua Owusu"); await row(/^Cashier$/); setv(ph("024"), "024 555 0187"); setv(nums()[0], "1300");`],
  campaign: ["marketing", `await __tap("New SMS campaign", 400);`, `setv(ph("e.g. Weekend"), "Weekend offer"); setv(ph("Write"), "Frytol 5L is ₵130 this weekend at Kofi Provisions, Osu. Come early!");`],
  parcel: ["delivery", `await __tap("Book a parcel", 400);`, `pick(0, /INV-1650/); await __w(200); setv(ph("e.g. East"), "Bantama High Street, Kumasi"); await row(/^Upcountry/);`],
  bank: ["fintech", `await __tap("Open a bank account", 400);`, `await row(/^GCB Bank/); await row(/^Business$/);`],
  paylink: ["fintech", `await __tap("Create a payment link", 400);`, `await row(/^Abena Osei/); setv(ph("e.g. Provisions"), "Provisions");`, `await __tap("Get paid", 350);`],
  job: ["jobs", `await __tap("New job", 400);`, `setv(ph("Kaba"), "Kaba & slit"); setv(ph("Name"), "Ama Serwaa"); setv(ph("024"), "024 331 9988"); setv(ph("Waist"), "Waist 32, length 40, wine red"); const n = nums(); setv(n[0], "350"); setv(n[1], "100"); setv(n[2], "120");`],
  handover: ["jobs", `await __tap("Ready", 300); await row(/Kaba/); await __tap("Hand over", 400);`, ``, `await __tap("New job", 350); setv(ph("Kaba"), "Kaba & slit"); setv(ph("Name"), "Ama Serwaa"); setv(ph("024"), "024 331 9988"); const n = nums(); setv(n[0], "350"); setv(n[1], "100"); setv(n[2], "120"); await __w(150); await __tap("Save job", 450); await row(/Kaba/); await __tap("Start work", 350); await __tap("Mark ready", 350); await shut(); await __tap("Ready", 300);`],
  crop: ["farm", `await __tap("New crop", 400);`, `await row(/^Maize$/); await row(/^bags$/); setv(ph("Back field"), "Back field, 2 acres");`],
  harvest: ["farm", `await row(/^Maize/); await __tap("Sell", 400);`, `setv(nums()[0], "25"); setv(nums()[1], "2000"); setv(ph("Name"), "Yaw Addo"); setv(ph("024"), "054 662 3120");`, `await __tap("New crop", 350); await row(/^Maize$/); await row(/^bags$/); setv(ph("Back field"), "Back field, 2 acres"); await __w(100); await __tap("Save crop", 450); await __tap("Add cost", 350); setv(nums()[0], "1200"); await __w(100); await __tap("Save", 450); await __tap("Harvest", 350); setv(nums()[0], "40"); await __w(100); await __tap("Save", 450); await shut();`],
  send: ["invoice", `await __tap("Send to customer", 400);`, `setv(ph("024"), "024 555 0142");`],
  scenario: ["volumesimulator", ``, `await __tap("Add scenario", 400);`],
  price: ["priceshock", ``, `await __tap("Update 1 price", 300);`, `await __tap("All items", 350);`],
  bill: ["restaurant", `[...document.querySelectorAll("main button")].find(b => /Table 1/.test(b.innerText)).click(); await __w(400); const tap = async t => { [...document.querySelectorAll("button")].filter(x => x.offsetParent).filter(x => x.innerText.includes(t)).pop().click(); await __w(110); }; await tap("Jollof Rice"); await tap("Jollof Rice"); await tap("Banku"); await tap("Sobolo"); await tap("Sobolo"); await __tap("Bill & pay", 400);`, `const n = [...document.querySelectorAll("input[type=number]")].filter(e => e.offsetParent); setv(n[n.length - 1], "250");`],
  dish: ["restaurant", `await __tap("Add dish", 400);`, `setv(ph("e.g. Jollof"), "Rice & Stew"); setv(nums()[0], "50"); await __tap("+ Add", 250); pick(0, /Gino/); await __w(120); setv(nums()[1], "0.04"); await __tap("+ Add", 250); pick(1, /Frytol/); await __w(120); setv(nums()[2], "0.01");`, `await __tap("Menu", 350);`],
  cart: ["pos", `const add = async (name, n) => { const c = [...document.querySelectorAll("main *")].filter(e => e.innerText && e.innerText.includes(name) && e.offsetHeight < 260 && e.offsetHeight > 120); c[c.length - 1].click(); await __w(380); for (let i = 1; i < n; i++) { [...document.querySelectorAll("button")].filter(b => b.offsetParent && b.querySelector("svg.lucide-plus")).pop().click(); await __w(50); } await __w(100); [...document.querySelectorAll("button")].find(x => /^Add to Cart/.test(x.innerText.trim())).click(); await __w(380); }; await add("Frytol Cooking Oil 5L", 2); await add("Gino Rice 5kg", 1); await add("Potato Bulk Regular", 3);`, `[...document.querySelectorAll("button")].filter(x => /View Cart/.test(x.innerText)).pop().click(); await __w(500); const c = [...document.querySelectorAll("input")].find(i => i.placeholder === "₵450"); if (c) setv(c, "500");`],
  buyall: ["advisory", `await __tap("Start purchase", 500);`, ``],
};
export default async ({ go, run, shot, send }) => {
  const now = new Date(), target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 16, 20, 0), shift = target - now;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const Real = Date; const shift = ${shift}; class Shifted extends Real { constructor(...a) { if (a.length === 0) super(Real.now() + shift); else super(...a); } static now() { return Real.now() + shift; } } window.Date = Shifted; })(); localStorage.setItem("haid-session","244123456"); localStorage.setItem("haid-install-snoozed-at", String(Date.now())); addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = ".fixed.top-4.right-4.pointer-events-none{display:none!important}"; document.head.append(s); });` });
  for (const key of (process.env.KEYS || Object.keys(FLOWS).join(",")).split(",")) {
    const [screen, open, fill, before] = FLOWS[key]; // before = steps that lead to the button
    try {
      await go("/"); await run(`localStorage.clear();`);
      await go("/?screen=" + screen);
      if (before) await run(HELP + before);
      await shot("behind-" + key);
      if (open) await run(HELP + open);
      if (fill) await run(HELP + fill + ` await __w(250); document.activeElement?.blur();`);
      await shot(key);
      console.log(`## ${key}: ${await run(DUMP)}`);
    } catch (e) { console.log(`## ${key} FAILED: ${String(e.message).split("\n")[0]}`); }
  }
};
