// Settings as the demo shop sees it on a phone, for the SettingsNew board. Run with snap.mjs:
//   node tools/snap.mjs "$PWD/now" tools/scn-settings.mjs
// Writes now/settings-new.jpg and prints the shop's own values, which the board reuses.
export default async ({ go, run, shot, send }) => {
  // An iPhone, so the page shows "Install app" the way it does on a phone that has not installed it
  await send("Emulation.setUserAgentOverride", {
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  });
  await go("/");
  await run(`localStorage.setItem("haid-session", "244123456"); localStorage.setItem("haid-install-snoozed-at", String(Date.now()));`);
  await go("/");
  await run(`await __tap("Profile Settings", 900);`);
  await shot("settings-new");
  const values = await run(`
    const s = JSON.parse(localStorage.getItem("dukan_settings") || "{}");
    const pick = ["shopName", "ownerName", "businessType", "phone", "address", "receiptFooter", "vatRegistered", "tin", "lowStockAlerts", "soundEnabled"];
    return { page: document.querySelector("main")?.innerText.replace(/\\n+/g, " | "), settings: Object.fromEntries(pick.map(k => [k, s[k]])) };
  `);
  console.log(JSON.stringify(values, null, 1));
};
