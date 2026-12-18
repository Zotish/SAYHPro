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
