// The New Product form as the demo shop sees it on a phone, for the NewProduct board. Run with snap.mjs:
//   node tools/snap.mjs "$PWD/now" tools/scn-newproduct.mjs
// Writes now/new-product.jpg (the form today) and now/stock-behind.jpg (the Stock page it opens over),
// and prints the demo products the board takes its example from.
export default async ({ go, run, shot, sleep }) => {
  await go("/");
  await run(`localStorage.setItem("haid-session", "244123456"); localStorage.setItem("haid-install-snoozed-at", String(Date.now()));`);
  await go("/");
  await run(`await __tap("Stock", 900);`);
  await shot("stock-behind");
  // Whichever of the two top buttons opens the form (their actions have been swapped before)
  const opened = await run(`
    const isForm = () => [...document.querySelectorAll("form h3")].some(h => h.innerText.trim() === "New Product");
    await __tap("New Product", 900);
    if (isForm()) return "New Product button";
    const close = [...document.querySelectorAll("[role=dialog] button")].find(b => b.getAttribute("aria-label") === "Close");
    if (close) { close.click(); await __w(600); }
    await __tap("Restock", 900);
    return isForm() ? "Restock button" : "not found";
  `);
  console.log("form opened by:", opened);
  await shot("new-product");
  const data = await run(`
    const products = JSON.parse(localStorage.getItem("dukan_products") || "[]");
    return {
      categories: [...new Set(products.map(p => p.category))],
      units: [...new Set(products.map(p => p.unit))],
      products: products.map(p => [p.name, p.category, p.unit, p.buyPrice, p.sellPrice, p.stock, p.min, p.packSize || "", p.packLabel || ""].join(" | ")),
    };
  `);
  console.log(JSON.stringify(data, null, 1));
};
