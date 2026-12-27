# HAID

HAID is a mobile-first business app for small shops in Ghana. It covers sales, stock, customer credit, purchases, expenses, reports and VAT, in English and Twi, with prices in Ghana cedi (₵).

For how to use the app, see the [User Guide](docs/USER_GUIDE.md).

## Features

- **Sell:** point of sale with bargaining, free extras, camera barcode scanning, and five payment methods (Cash, MTN MoMo, Telecel Cash, Card / GhQR, Credit / Due); carts on hold, add-ons with a price, barcodes from a scale, and a second screen for the customer
- **Points:** a share of each sale back in points for customers the shop knows, with a card the till can scan
- **Returns:** take back some or all of a sale, or cancel it, with stock, money, dues and profit put right
- **Stock:** items, services, sizes and colours, batches with expiry dates, low-stock alerts, restocking, import from Excel or CSV, and CSV export; a full stock count, the history of each item, printed labels with barcodes, and goods made from other goods
- **Customers and dues:** credit sales, payment collection, SMS reminders, notes and everything a customer bought
- **Suppliers and purchases:** orders to a supplier that are received whole or in parts, purchases that update stock, and supplier balances
- **Money:** cash and mobile money accounts, income, transfers and expenses, with a monthly limit for personal spending, and a drawer count that shows what is short or over, with a shift report to print
- **Staff:** a PIN for each person, nine rights the owner ticks, the name of who did it on every sale, return, expense and count, and the hours each one worked
- **Cloud:** the shop on several phones at once, also without a network, and back again after a phone is lost
- **Shops:** several shops for one owner, with their sales side by side and stock sent from one to another
- **Financial statements:** profit and loss, balance sheet (statement of financial position) and cash flow, for any period, with CSV export
- **Reports and Tax & VAT:** sales, expenses, dues, discount costs, and GRA VAT returns
- **Planning tools:** restock and price advisory, stock movement rates, volume predictor, performance comparison and business analytics
- **More:** employees, marketing SMS, delivery hub, banking and loans, reselling, and restaurant, job order or farm modes depending on business type
- **Account:** phone sign-up (+233) with SMS code, password, recovery code and fingerprint (passkey) login
- **Installable:** PWA with offline caching, home screen shortcuts and an install prompt
- **Dark theme:** switched on for each phone in Settings

## Tech stack

- React 19, TypeScript 5.7
- Vite 8
- Tailwind CSS v4 (via `@tailwindcss/vite`, no config file)
- Recharts for charts, lucide-react for icons
- `@zxing/library` for barcode scanning on browsers without a built-in `BarcodeDetector` (for example iPhone Safari)
- `tesseract.js` for reading product labels
- The cloud server (`server/`) is plain Node.js with no packages of its own

## Getting started

Requirements: Node.js 22 and pnpm 10 (versions are pinned in `.mise.toml`).

```bash
pnpm install
pnpm dev
```

The dev server listens on the port in `PORT`, or 8444 by default. The cloud runs inside it and keeps its records in `.haid-data/`, which is not in git.

`pnpm dev` can be opened from other phones on the same Wi-Fi, at the "Network" address it prints. To try a second phone, go to **Settings → Cloud → Phones → Add a phone** and scan the picture.

### Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Start the development server |
| `pnpm build` | Build for production into `dist/` |
| `pnpm preview` | Serve the production build locally |
| `pnpm start` | Serve the production build together with the cloud (see [Deployment](#deployment)) |
| `pnpm test` | Run all tests in `scripts/` |
| `pnpm format` | Format the code with oxfmt (review the diff before committing) |

## Project structure

```
src/
  main.tsx              Entry point; registers the service worker in production
  App.tsx               Screen routing and sign-in state
  index.css             Tailwind import, theme colours and global styles
  context/AppContext.tsx  App data, settings and actions (saved on the phone)
  context/useBooks.ts   The records in the shape the financial statements read
  screens/              One file per screen (POS, Inventory, Expenses, Login, StaffLogin, Shops, ...)
  components/           Shared UI: Layout, BottomSheet, PlainPage, BarcodeScanner, FinancialStatements, PWA install prompt
  utils/
    auth.ts             Phone, password and passkey sign-in
    rights.ts           Staff PINs, and which pages each right opens
    returns.ts          What a return does to stock, money, dues and profit
    stock.ts            Batches and expiry dates
    itemImport.ts       Reads item lists from Excel and CSV
    stockCount.ts, itemHistory.ts, parts.ts  A full count, what moved an item, goods made from other goods
    purchaseOrders.ts   Orders to a supplier, and what has come of them
    points.ts, addOns.ts  Customers' points and cards, extras on an item
    timeClock.ts, shiftReport.ts  Hours at work, and the sales between two drawer counts
    barcodes.ts, labels.ts, printPages.ts, tickets.ts  Drawing barcodes, labels and small papers, and printing them
    customerDisplay.ts  The screen turned to the customer
    theme.ts            Light or dark
    shopStore.ts        Where each shop's records are kept on the phone
    shops.ts, sendStock.ts, backup.ts, emptyShop.ts  Several shops, stock between them, backup files, a new shop
    pwaInstall.ts       Install prompt handling
    erpCalculations.ts  Profit, restock, pricing and limit calculations
    financialStatements.ts  Profit and loss, balance sheet and cash flow
    demoTrading.ts      Keeps the demo shop's sales and costs running up to today
    productRecognition.ts  Barcode and label matching
  sync/                 The cloud, on the phone's side
    records.ts          The lists that are kept, and how two changes to one record are joined
    ops.ts, merge.ts    The difference between two states, and putting changes together
    settle.ts           Puts stock and books right when two phones changed the same thing
    engine.ts           Outbox, and one exchange with the server
    saved.ts            The records as one open tab has them
    cloud.ts            Accounts, phones, and keeping the open shop up to date
server/
  start.ts              Serves the built app and the cloud (`pnpm start`)
  api.ts                The questions the app can ask, under /api/
  accounts.ts           Accounts, phones, codes and passwords
  shops.ts, files.ts    Each shop's records, as files
public/
  manifest.json         PWA manifest
  sw.js                 Service worker
  icons/                App icons
scripts/
  test-*.ts             Tests run by `pnpm test`
docs/
  USER_GUIDE.md         Guide for shop owners
```

## Financial statements

`src/utils/financialStatements.ts` builds the three statements from one set of records, with no React in it, so it is tested directly.

- **Records.** Sales, purchases and expenses are read as they are. Everything else that moves money or value is written to a dated ledger (`LedgerEntry`): money the owner puts in, loans and repayments, interest, equipment bought and sold, dues collected, supplier payments, bad debts, stock lost or re-priced, other income and VAT paid. Every action in `AppContext.tsx` that changes an account, stock or a debt posts its entry.
- **Balance sheet.** Assets and liabilities come from the current data. Capital is opening capital + money put in + profit to date − drawings. `difference` is what the two sides disagree by; it is 0 when every change went through an action, and shows as "Not recorded" otherwise.
- **Opening capital** is worked out once, when the books are opened, as the figure that makes the sheet balance on that day (`computeOpeningCapital`).
- **Cost of a sale** is booked on the sale (`Sale.cogs`) at the buying price of the day. A line with no known cost counts as 0 and is reported, never guessed.
- **Cash flow** starts on the day the books were opened (`BooksMeta.openedAt`). Demo data opens before its first sale. Data saved before this feature opens on the day of the upgrade, because its earlier cash history is incomplete.
- **Other screens.** Home, Dashboard, Business Analytics and Compare add `otherProfitItems()` to their quick profit, so they show the statement's net profit for the same days.

Not covered yet: unpaid salaries are not accrued automatically (record them as a "Not paid yet" expense), and VAT on purchases is not tracked. Tax & VAT lists the VAT inside the shop's own sales month by month; in the demo shop it still shows sample returns.

## Data and sign-in

Every phone works from its own copy, so the app is fast and goes on without a network. The copy is in `localStorage`; when that is full, the longest list moves to IndexedDB (`src/utils/shopStore.ts`). With the cloud on, each change also goes to the server and from there to the shop's other phones.

- **SMS codes** are not sent. Any 6-digit code is accepted, so a number's owner is not proven. Connect an SMS provider in `sendCode` and `verifyCode` in `src/utils/auth.ts` before real use.
- **Passwords** are kept as a salted SHA-256 hash on the phone, and as a salted scrypt hash on the server.
- **Passkeys** use the device's fingerprint, face or screen lock through WebAuthn. Browsers allow them only on `https://` or `localhost`, not on IP addresses such as `127.0.0.1`. They open the app on that phone; the signature is not verified by the server.
- **Staff PINs and rights** are checked in the app. They keep staff on their own pages, but someone who can read the browser's storage can get around them.

### The cloud

- **What travels.** `diffRecords` turns a save into small changes ("stock −2", "a new sale"). They wait in an outbox on the phone until the server says it has them, so nothing is lost or counted twice when an answer gets lost.
- **Two phones at once.** Amounts and counts are added up, so two sales of one item both count. For other fields the later change wins. If the stock or an account would go below zero, or a debt is paid twice, `settle.ts` puts it right with an entry in the ledger, and the books still balance.
- **Two tabs.** Only one tab of a browser saves a shop at a time (`inTurn` in `src/utils/shopStore.ts`), so windows side by side do not wipe out each other's changes. This needs `https://` or `localhost`.
- **Whole copies.** A phone that was away for long, or whose totals differ from the server's, gets the whole shop again. What only that phone has goes up first.
- **On the server.** Each shop is a folder in `HAID_DATA`: the last whole copy and the changes since. Files are written so that a power cut cannot spoil them.
- **Phones.** The owner signs in with number and password and gets all their shops. A staff phone is let into one shop with a code that works once, for a few minutes. The owner can take any phone out again.

Without a server the app works as before, on one phone, and Settings › Cloud says "Not set up at this address yet".

### Demo data

A new shop starts empty. "Try it with demo data" at sign-up opens the demo shop instead: sixty days of sales, purchases and expenses dated up to the day it is first loaded. Because that history is saved in the browser, it would go stale: the next day "Today" would be empty, a week later the whole Home.

`src/utils/demoTrading.ts` keeps the demo shop trading. When the app opens, when it returns to the front and every minute while it is open, it adds what happened since the last sale on record:

- **Sales** through the day (9 to 13, paid by cash, MoMo or card), the first at midnight so a new day is never empty.
- **Restock**: one paid purchase a day from "Makola Market Wholesale" for exactly the goods sold, so stock levels do not change.
- **Expenses**: small daily costs (a data bundle, transport, sometimes lunch or supplies), rent on the 1st, electricity on the 3rd, marketing on the 5th and salaries on the 28th. A bill already on record that month is not repeated.

Each entry moves the cash accounts like a real one, so the three statements stay balanced. A gap longer than sixty days is filled for the last sixty only.

It only runs for a shop that still holds demo sales (ids `sale-1001…` or `sale-d…`), and stops at 2,400 sales so the browser's storage does not fill up; **Settings → Data → Reset demo data** starts over, and **Start with an empty shop** ends the demo. A demo shop that goes into the cloud is no longer continued. Set `DEMO_TRADING` to `false` in that file to switch it off everywhere. When its rules change, raise `DEMO_BUILD`: each browser then removes the demo's own entries since the shop's last other sale and trades those days again.

## Deployment

The app alone is a static site and is deployed on Vercel, which installs with pnpm and a frozen lockfile. The repo has both `pnpm-lock.yaml` and `package-lock.json`. When you add or update a dependency, update both lockfiles, or the Vercel build fails.

The service worker runs only in production builds. Change `CACHE_NAME` in `public/sw.js` when cached files must be refreshed.

### With the cloud

The cloud needs a host that runs Node.js 22 all the time and has a disk that lasts, such as a small virtual server. Vercel has neither. One process serves everything:

```bash
npm install && npm run build && npm start
```

| Setting | Meaning |
|---|---|
| `PORT` | The port it listens on (8080) |
| `HAID_DATA` | The folder all records are kept in (`.haid-data`). **Back it up.** |
| `HAID_PROXY` | `1` when it stands behind a proxy that adds `X-Forwarded-For`, so that limits count per visitor |
| `HAID_ORIGINS` | Other sites the app may be opened from, separated by commas |

Put it behind `https://`: phones need that for the camera, fingerprints and installing. Run one process only, because the shops' files belong to it.

To leave the app on Vercel and run only the cloud elsewhere, build the app with `VITE_HAID_API` set to the server's address and put the app's address in `HAID_ORIGINS`.
