# HAID

HAID is a mobile-first business app for small shops in Ghana. It covers sales, stock, customer credit, purchases, expenses, reports and VAT, in English and Twi, with prices in Ghana cedi (₵).

For how to use the app, see the [User Guide](docs/USER_GUIDE.md).

## Features

- **Sell:** point of sale with bargaining, free extras, camera barcode scanning, and five payment methods (Cash, MTN MoMo, Telecel Cash, Card / GhQR, Credit / Due)
- **Stock:** items, services, low-stock alerts, restocking and CSV export
- **Customers and dues:** credit sales, payment collection and SMS reminders
- **Suppliers and purchases:** purchases that update stock, and supplier balances
- **Money:** cash and mobile money accounts, income, transfers and expenses, with a monthly limit for personal spending
- **Financial statements:** profit and loss, balance sheet (statement of financial position) and cash flow, for any period, with CSV export
- **Reports and Tax & VAT:** sales, expenses, dues, discount costs, and GRA VAT returns
- **Planning tools:** restock and price advisory, stock movement rates, volume predictor, performance comparison and business analytics
- **More:** employees, marketing SMS, delivery hub, banking and loans, reselling, and restaurant, job order or farm modes depending on business type
- **Account:** phone sign-up (+233) with SMS code, password and fingerprint (passkey) login
- **Installable:** PWA with offline caching, home screen shortcuts and an install prompt

## Tech stack

- React 19, TypeScript 5.7
- Vite 8
- Tailwind CSS v4 (via `@tailwindcss/vite`, no config file)
- Recharts for charts, lucide-react for icons
- `@zxing/library` for barcode scanning on browsers without a built-in `BarcodeDetector` (for example iPhone Safari)
- `tesseract.js` for reading product labels

## Getting started

Requirements: Node.js 22 and pnpm 10 (versions are pinned in `.mise.toml`).

```bash
pnpm install
pnpm dev
```

The dev server listens on the port in `PORT`, or 8444 by default.

### Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Start the development server |
| `pnpm build` | Build for production into `dist/` |
| `pnpm preview` | Serve the production build locally |
| `pnpm test` | Run the business-calculation, financial-statement and demo-data tests |
| `pnpm format` | Format the code with oxfmt (review the diff before committing) |

## Project structure

```
src/
  main.tsx              Entry point; registers the service worker in production
  App.tsx               Screen routing and sign-in state
  index.css             Tailwind import, theme colours and global styles
  context/AppContext.tsx  App data, settings and actions (saved to localStorage)
  context/useBooks.ts   The records in the shape the financial statements read
  screens/              One file per screen (POS, Inventory, Expenses, Login, ...)
  components/           Shared UI: Layout, BottomSheet, PlainPage, BarcodeScanner, FinancialStatements, PWA install prompt
  utils/
    auth.ts             Phone, password and passkey sign-in
    pwaInstall.ts       Install prompt handling
    erpCalculations.ts  Profit, restock, pricing and limit calculations
    financialStatements.ts  Profit and loss, balance sheet and cash flow
    demoTrading.ts      Keeps the demo shop's sales and costs running up to today
    productRecognition.ts  Barcode and label matching
public/
  manifest.json         PWA manifest
  sw.js                 Service worker
  icons/                App icons
scripts/
  test-erp-calculations.ts     Tests run by `pnpm test`
  test-financial-statements.ts Tests run by `pnpm test`
  test-demo-trading.ts         Tests run by `pnpm test`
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

Not covered yet: unpaid salaries are not accrued automatically (record them as a "Not paid yet" expense), VAT on purchases is not tracked, and the Tax & VAT tab still shows its own estimate.

## Data and sign-in

There is no backend yet. All records, settings and sign-in details are stored in the browser's `localStorage`.

- **SMS codes** are not sent. Any 6-digit code is accepted. Connect an SMS provider in `sendCode` and `verifyCode` in `src/utils/auth.ts`.
- **Passwords** are stored as a salted SHA-256 hash on the device.
- **Passkeys** use the device's fingerprint, face or screen lock through WebAuthn. Browsers allow them only on `https://` or `localhost`, not on IP addresses such as `127.0.0.1`. Without a server, the passkey signature is not verified.
- Sign-in details exist only on the device where the account was created.

Before production, move data, password checks and passkey verification to a server.

### Demo data

Every account opens on the same demo shop: sixty days of sales, purchases and expenses dated up to the day it is first loaded. Because that history is saved in the browser, it would go stale: the next day "Today" would be empty, a week later the whole Home.

`src/utils/demoTrading.ts` keeps the demo shop trading. When the app opens, when it returns to the front and every minute while it is open, it adds what happened since the last sale on record:

- **Sales** through the day (9 to 13, paid by cash, MoMo or card), the first at midnight so a new day is never empty.
- **Restock**: one paid purchase a day from "Makola Market Wholesale" for exactly the goods sold, so stock levels do not change.
- **Expenses**: small daily costs (a data bundle, transport, sometimes lunch or supplies), rent on the 1st, electricity on the 3rd, marketing on the 5th and salaries on the 28th. A bill already on record that month is not repeated.

Each entry moves the cash accounts like a real one, so the three statements stay balanced. A gap longer than sixty days is filled for the last sixty only.

It only runs for a shop that still holds demo sales (ids `sale-1001…` or `sale-d…`), and stops at 2,400 sales so the browser's storage does not fill up; **Settings → Data → Reset demo data** starts over. Set `DEMO_TRADING` to `false` in that file before real shops use the app. When its rules change, raise `DEMO_BUILD`: each browser then removes the demo's own entries since the shop's last other sale and trades those days again.

## Deployment

The app is a static site and is deployed on Vercel, which installs with pnpm and a frozen lockfile. The repo has both `pnpm-lock.yaml` and `package-lock.json`. When you add or update a dependency, update both lockfiles, or the Vercel build fails.

The service worker runs only in production builds. Change `CACHE_NAME` in `public/sw.js` when cached files must be refreshed.
