# Board tools

The three statement boards are generated, not hand-written, so their numbers and chart sizes always match the app.

1. Start the dev server on port 8443.
2. `node tools/shoot.mjs "$PWD/now"` takes the "Now" screenshots in headless Chrome and writes the app's real figures to `now/figures.json`.
3. `python3 tools/make_boards.py "$PWD"` writes `ProfitLoss.html`, `BalanceSheet.html`, `CashFlow.html` and `StatementsInApp.html` from those figures.
4. `node tools/render.mjs "$PWD" ProfitLoss BalanceSheet CashFlow StatementsInApp` renders them to `png/` and reports anything cut off or colliding inside a phone.

Run the commands from `design/redesign-v2`. `render.mjs` works for any board in this folder.

## Home boards

`HomeBC.html` (and the earlier `HomeSix.html`) are generated too, from figures taken off the running app:

1. `node tools/snap.mjs /tmp/out tools/scn-bc.mjs` — drives the app in headless Chrome with the clock moved to 6:40 PM, so a whole demo trading day is on record, and writes `now/bc-figures.json`.
2. `python3 tools/make_bc.py "$PWD"` — writes `HomeBC.html` from those figures (it reuses the header and the six icons out of `HomeSix.html`, so the artwork matches the app).
3. `node tools/render-bc.mjs "$PWD" HomeBC` — renders to `png/` and reports gaps, wrapped labels and anything that runs under the tab bar.

The demo data is deterministic for a given day, so step 1 gives the same figures on every run.

## Home at a glance board

`HomeGlance.html` shows Home as it is today next to three ways to draw the middle of the page as graphs. The header, period tabs, three figures, six icons and tab bar are the same in all of them. It is generated too:

1. `node tools/snap.mjs "$PWD/now" tools/scn-glance.mjs` — the demo shop at 11:52 AM. Writes `now/home-glance.jpg` and the app's real figures to `now/glance-figures.json`: sales by the hour for today and yesterday, the money, and every debt, low item and bill.
2. `node tools/make_glance.mjs "$PWD"` — writes `HomeGlance.html` from those figures. It stops if a graph would not add up to the amount the app shows.
3. `node tools/render.mjs "$PWD" HomeGlance` — renders to `png/` and reports anything cut off.

The dark part of each job's graph is what comes first: debts older than 30 days (the same line as the credit-aging alert), items the restock advice calls urgent, and bills that are late or due today.

`snap.mjs` and the render scripts carry the Mac path to Chrome and port 8443 at the top. On another machine, change those two lines locally before running them.

## Settings, new directions

`SettingsNew.html` shows Settings as it is today next to three new directions: A icon list, B switches on the page, C receipt preview. It is written by hand with the demo shop's own values. The header and tab bar in every phone are cut from today's screenshot, so only the page between them changes.

1. `node tools/snap.mjs "$PWD/now" tools/scn-settings.mjs`: retakes `now/settings-new.jpg` (as an iPhone, so "Install app" shows) and prints the shop's values.
2. `node tools/render.mjs "$PWD" SettingsNew`: renders to `png/` and reports anything cut off.

## New product

`NewProduct.html` shows the New Product form as it is today next to three directions: A plain lines, B profit shown as you type, C two steps. All three use the bottom sheet the Restock and New purchase sheets already use. It is written by hand; the example is the demo shop's own Shito Pepper Sauce 350g.

1. `node tools/snap.mjs "$PWD/now" tools/scn-newproduct.mjs`: retakes `now/new-product.jpg` and `now/stock-behind.jpg` and prints the demo products.
2. `node tools/render.mjs "$PWD" NewProduct`: renders to `png/` and reports anything cut off.

## Restock

`Restock.html` shows what pressing Restock does today (it opens New Product, and the real Restock sheet records only a count) next to three ways to record a delivery: A one item on one sheet, B stock level first, C the delivery note. All three add what a paid delivery needs and the sheet lacks today: the cost, the supplier and how it was paid. It is written by hand; every figure is the demo shop's own (Ideal Milk 160g from Nestlé Ghana Ltd).

1. `node tools/snap.mjs "$PWD/now" tools/scn-restock.mjs`: retakes `now/restock-today.jpg` and prints the low-stock advice, suppliers, past purchases and accounts.
2. `node tools/render.mjs "$PWD" Restock`: renders to `png/` and reports anything cut off.

## Toasts

Ten ways the app can answer "done", "deleted" and "that failed", each drawn on the same three real screens of the demo shop (`toast/bg/`, taken on Dec 24, 2026 at 360 x 760).

`node tools/make-toast.mjs` writes `toast/*.html` and `toast/png/*.png`: `Toast-Now` (today), `Toast-All` (all ten on one page) and `Toast-01` to `Toast-10`. Give names (`All 03`) to redo only those. It reports text that wraps, touches or leaves its box, and anything that covers the bottom bar.

The one picked from them is 1 and 10 together, a black pill whose green line is the time left to undo: `Toast-New` (money in, deleted, saved, problem), `Toast-Steps` (what happens when Undo is pressed, and when it is not) and `Toast-Motion.gif` (the same thing moving, 7 seconds; `node tools/make-toast.mjs Motion`, needs ffmpeg). The line shows only where there is something to undo.
