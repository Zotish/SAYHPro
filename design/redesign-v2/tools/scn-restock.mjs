// Restock as the demo shop has it today, for the Restock board. Run with snap.mjs:
//   node tools/snap.mjs "$PWD/now" tools/scn-restock.mjs
// Writes now/restock-today.jpg (the Restock sheet's quantity step for Ideal milk)
// and prints what the board's figures come from: the low-stock advice, suppliers,
// past purchases of each item and the money accounts.
export default async ({ go, run, shot }) => {
  await go("/");
  await run(`localStorage.setItem("haid-session", "244123456"); localStorage.setItem("haid-install-snoozed-at", String(Date.now()));`);
  await go("/");
  await run(`await __tap("Stock", 900);`);
  // Whichever of the two top buttons opens the Restock sheet (their actions have been swapped before)
  const opened = await run(`
    const isSheet = () => !!document.querySelector('[role=dialog][aria-label="Restock"]');
    await __tap("New Product", 900);
    if (isSheet()) return "New Product button";
    const cancel = [...document.querySelectorAll("form button")].find(b => b.innerText.trim() === "Cancel");
    if (cancel) { cancel.click(); await __w(600); }
    await __tap("Restock", 900);
    return isSheet() ? "Restock button" : "not found";
  `);
  console.log("Restock sheet opened by:", opened);
  await run(`await __tap("Search", 700);`);
  await run(`
    const row = [...document.querySelectorAll('[role=dialog] button')].find(b => /Ideal/.test(b.innerText));
    if (!row) throw new Error("Ideal milk not in the list: " + document.querySelector('[role=dialog]').innerText.slice(0, 300));
    row.click(); await __w(700);
  `);
  await shot("restock-today");
  const data = await run(`
    const get = k => JSON.parse(localStorage.getItem(k) || "[]");
    const products = get("dukan_products"), sales = get("dukan_sales"), purchases = get("dukan_purchases"), suppliers = get("dukan_suppliers"), accounts = get("dukan_accounts");
    const erp = await import("/src/utils/erpCalculations.ts");
    const advice = erp.calculateRestockAdvisory({ products, sales }).filter(a => a.tier === "urgent" || a.tier === "soon");
    const lastFrom = name => purchases.filter(p => p.items.some(i => i.product.toLowerCase() === name.toLowerCase())).map(p => ({ supplier: p.supplier, date: p.date, line: p.items.find(i => i.product.toLowerCase() === name.toLowerCase()) }));
    return {
      advice: advice.map(a => { const p = products.find(x => x.id === a.productId); return { name: a.productName, stock: a.stock, min: a.min, perDay: a.perDay, daysLeft: a.daysLeft, tier: a.tier, qty: a.suggestedQty, budget: a.budget, buy: p.buyPrice, sell: p.sellPrice, pack: p.packSize || null, packLabel: p.packLabel || null, unit: p.unit, boughtFrom: lastFrom(a.productName) }; }),
      suppliers: suppliers.map(s => ({ name: s.name, due: s.due, category: s.category, next: s.nextPayment })),
      accounts: accounts.map(a => ({ id: a.id, name: a.name, balance: a.balance })),
      purchases: purchases.slice(0, 8).map(p => ({ supplier: p.supplier, date: p.date, items: p.items.map(i => i.product + " " + i.qty + "x" + i.cost).join(", "), total: p.total, status: p.status })),
    };
  `);
  console.log(JSON.stringify(data, null, 1));
};
