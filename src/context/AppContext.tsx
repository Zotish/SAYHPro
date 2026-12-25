import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { flushSync } from "react-dom";
import {
  monthKey,
  monthRange,
  recordTime,
  inRange,
  evaluateThreshold,
  isNonOperationalExpense,
  saleHaggleReduction,
  itemMatchesProduct,
} from "../utils/erpCalculations";
import { computeOpeningCapital, loanBalances } from "../utils/financialStatements";
import type { LedgerEntry, FixedAsset } from "../utils/financialStatements";
import { continueDemo, removeDemoTail, addRestocks, moveMoney, runningCosts, demoCostId, DEMO_BUILD } from "../utils/demoTrading";
import { shortName, tradingName } from "../utils/avatar";
import { undoFields, undoRows } from "../utils/undo";
import { newId } from "../utils/ids";
import { openShopId, recordsOf, shopStore, watchOtherTabs } from "../utils/shopStore";
import { ARRIVES, sendOut, takeIn, worthOf } from "../utils/sendStock";
import { keepInSync, pushSoon, syncOthers } from "../sync/cloud";
import { changeKept, readLink, readRecords, saveChange } from "../sync/engine";
import { savedRecords } from "../sync/saved";
import { mergeOne } from "../sync/merge";
import { intoBatch, moveBatches, stockStatus, takeFromBatches } from "../utils/stock";
import type { Batch, BatchPart } from "../utils/stock";
import { planReturn, returnRecord } from "../utils/returns";
import { fixPurchase, itemOf, supplierNamed } from "../utils/purchaseFix";
import { withItems } from "../utils/purchaseHistory";
import { dropCart } from "../utils/cart";
import { buildTables, emptyRecords, MONITORING_RULES } from "../utils/emptyShop";
import type { ShopProfile } from "../utils/emptyShop";
import { RIGHTS, rightsOfRole } from "../utils/rights";
import type { Pin, Right } from "../utils/rights";
import { asFields, fromFields, isList, nameOfKey, RECORD_NAMES } from "../sync/records";
import type { RecordName } from "../sync/records";
import type { Records } from "../sync/ops";
import { toast } from "../components/Toast";

export type { LedgerEntry, FixedAsset } from "../utils/financialStatements";
export type { Batch } from "../utils/stock";

export const toBnDigits = (val: number | string | undefined | null): string => {
  if (val === undefined || val === null) return "";
  return val.toString();
};

/** Two soft notes via Web Audio — no sound files needed. */
let chimeCtx: AudioContext | null = null;
const playSaleChime = () => {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    chimeCtx = chimeCtx || new Ctx();
    const ctx = chimeCtx;
    [880, 1318.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + i * 0.12;
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  } catch {
    /* sound is optional */
  }
};

export const formatNum = (val: number | string | undefined | null, _lang?: string): string => {
  if (val === undefined || val === null) return "";
  // Only real numbers get thousands separators — text like "7:19 PM" or "2 min ago" is left alone
  if (typeof val === "string" && !/^\s*-?\d+(\.\d+)?\s*$/.test(val)) return val;
  const num = typeof val === "number" ? val : parseFloat(val);
  return !isNaN(num) ? num.toLocaleString("en-US") : val.toString();
};

export const formatCedi = (val: number | string | undefined | null, _lang?: string): string => {
  if (val === undefined || val === null) return "";
  const num = typeof val === "number" ? val : parseFloat(val.toString()) || 0;
  const isNeg = num < 0;
  const absNum = Math.abs(num);
  const formattedStr = absNum.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(absNum) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return isNeg ? `-₵${formattedStr}` : `₵${formattedStr}`;
};

export const formatTaka = formatCedi;

export interface Product {
  id: number;
  name: string;
  nameBn: string;
  sku: string;
  category: string;
  buyPrice: number;
  sellPrice: number;
  stock: number;
  min: number;
  unit: string;
  status: "in-stock" | "low-stock" | "out-of-stock";
  brand?: string;
  image?: string;
  barcode?: string;
  /** "service" = no stock is tracked (tailoring, repairs, haircuts…). Defaults to goods. */
  type?: "goods" | "service";
  /** Units in one wholesale pack, e.g. 48 tins per carton. */
  packSize?: number;
  packLabel?: string;
  /** Sizes and colours of one item are items of their own, each with its own stock. This is what they share. */
  group?: string;
  /** The name they share: "T-shirt". */
  groupName?: string;
  size?: string;
  colour?: string;
}

export interface CartItem {
  id: number;
  name: string;
  nameBn: string;
  price: number;
  originalPrice?: number;
  buyPrice?: number;
  qty: number;
  discount: number;
  freeQty?: number;
  freeItemValue?: number;
  image?: string;
}

export interface SaleItem {
  name: string;
  nameBn: string;
  qty: number;
  price: number;
  originalPrice?: number;
  buyPrice?: number;
  discount: number;
  freeQty?: number;
  freeItemValue?: number;
  productId?: number;
  /** Restaurant dish — stock is taken from its recipe ingredients. */
  menuItemId?: number;
  note?: string;
  /** The batches the units came from, so a return goes back to the right one. */
  batches?: BatchPart[];
  /** On a return: which line of the sale this is. */
  line?: number;
}

export interface SaleTax {
  vat: number;
  nhil: number;
  getfund: number;
  total: number;
}

export interface Sale {
  id: string;
  invoiceNo: string;
  customer: string;
  customerPhone?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  cashDiscount?: number;
  nonCashDiscount?: number;
  /** Haggled price reductions across the items (list price − agreed price). */
  priceReduction?: number;
  vat: number;
  tax?: SaleTax;
  serviceCharge?: number;
  grandTotal: number;
  paid: number;
  due: number;
  paymentMethod: "cash" | "bkash" | "nagad" | "rocket" | "card" | "due";
  cashGiven?: number;
  change?: number;
  date: string;
  time: string;
  /** Exact ISO timestamp — used for period filters; `date` is for display. */
  createdAt?: string;
  orderType?: "retail" | "dine-in" | "takeaway" | "delivery";
  tableName?: string;
  status: "completed" | "due" | "partial";
  /** What the goods in this sale cost: stock that left the shelf plus costs entered on the lines. Booked when the sale is made. */
  cogs?: number;
  /** Lines whose cost was not known when the sale was booked (profit on them is overstated). */
  costMissing?: number;
  /** Who made the sale, when staff sign in with their own PIN. */
  by?: string;
  byId?: UserId;
  /**
   * Goods that came back are a sale the other way round: every amount in it is
   * negative, so the statements and reports need nothing special. This is the
   * sale they came from.
   */
  returnOf?: string;
  returnOfNo?: string;
  /** The goods that came back are damaged, so they did not go back on the shelf. */
  damaged?: boolean;
}

export const isReturn = (s: Pick<Sale, "returnOf">) => !!s.returnOf;

/** Is a sale kept on a customer's record? A sale on credit always is: someone owes it. */
const isNamed = (s: Pick<Sale, "customer" | "due">) => !["", "Walk-in", "Walk-in Customer"].includes((s.customer || "").trim()) || s.due > 0;
/** Where that customer is in the list, by name or number. */
const customerAt = (list: Customer[], s: Pick<Sale, "customer" | "customerPhone">) => {
  const name = ((s.customer || "").trim() || "Walk-in Customer").toLowerCase();
  return list.findIndex(c => c.name.toLowerCase() === name || (!!s.customerPhone && c.phone === s.customerPhone));
};
/** The customer whose record a sale is on, if it is on one. */
export const customerOf = (list: Customer[], s: Pick<Sale, "customer" | "customerPhone" | "due">): Customer | undefined =>
  isNamed(s) ? list[customerAt(list, s)] : undefined;

/** "owner", or the id of someone on the staff list. */
export type UserId = "owner" | number;

/** Who is using the app now. Without staff sign-in that is always the owner. */
export interface ShopUser {
  id: UserId;
  name: string;
  rights: readonly Right[];
}

/** A new item, with the batch it came in when it has a number or a date on it. */
export type NewProduct = Omit<Product, "id" | "status"> & { batchNo?: string; expiry?: string };

/** The cash in the drawer, counted by hand, against what the records say should be there. */
export interface DrawerCount {
  id: string;
  /** ISO */
  at: string;
  expected: number;
  counted: number;
  /** How many of each note and coin, when they were counted one by one: { "200": 3 }. */
  notes?: Record<string, number>;
  /** All the money that had gone into and out of the drawer by then, so the next count can say what moved since. */
  in?: number;
  out?: number;
  note?: string;
  by?: string;
  byId?: UserId;
}

/** Display names for the stored payment ids (the ids are kept for old records). */
export const PAYMENT_LABELS: Record<Sale["paymentMethod"], string> = {
  cash: "Cash",
  bkash: "MTN MoMo",
  nagad: "Telecel Cash",
  rocket: "AT Money",
  card: "Card / GhQR",
  due: "Credit",
};

export const paymentLabel = (id?: string): string =>
  (id && PAYMENT_LABELS[id as Sale["paymentMethod"]]) || (id ? id.toUpperCase() : "—");

/** Ghana VAT Act 2025 (Act 1151): 15% VAT + 2.5% NHIL + 2.5% GETFund on the same base = 20%. */
export const GHANA_TAX_RATES = { vat: 15, nhil: 2.5, getfund: 2.5 } as const;

/** Splits a VAT-inclusive total into its tax parts. */
export function taxFromInclusiveTotal(total: number): SaleTax {
  const rate = GHANA_TAX_RATES.vat + GHANA_TAX_RATES.nhil + GHANA_TAX_RATES.getfund;
  const base = total / (1 + rate / 100);
  const r = (n: number) => Math.round(n * 100) / 100;
  const vat = r((base * GHANA_TAX_RATES.vat) / 100);
  const nhil = r((base * GHANA_TAX_RATES.nhil) / 100);
  const getfund = r((base * GHANA_TAX_RATES.getfund) / 100);
  return { vat, nhil, getfund, total: r(vat + nhil + getfund) };
}

/** One list for onboarding and settings. Covers retail, food, artisans and farmers. */
export const BUSINESS_TYPES = [
  { id: "grocery", emoji: "🛒", label: "Provisions & Grocery", labelBn: "Provisions & Nnuane" },
  { id: "supermarket", emoji: "🏬", label: "Supermarket & Mart", labelBn: "Dukan Kɛseɛ" },
  { id: "restaurant", emoji: "🍲", label: "Restaurant / Chop Bar", labelBn: "Adidibea / Chop Bar" },
  { id: "clothing", emoji: "👕", label: "Clothing & Boutique", labelBn: "Atadeɛ & Ntomago" },
  { id: "electronics", emoji: "📱", label: "Electronics & Phones", labelBn: "Anyinam Nnoɔma" },
  { id: "pharmacy", emoji: "💊", label: "Pharmacy & Chemist", labelBn: "Aduro Dukan" },
  { id: "hardware", emoji: "🔧", label: "Hardware & Building", labelBn: "Nnoɔma Den & Hardware" },
  { id: "cosmetics", emoji: "💄", label: "Cosmetics & Beauty", labelBn: "Ahoɔfɛ Nnoɔma" },
  { id: "artisan", emoji: "🧵", label: "Artisan / Workshop (tailor, carpenter, mechanic)", labelBn: "Adwumayɛfoɔ / Workshop" },
  { id: "farm", emoji: "🌽", label: "Farm & Agro Produce", labelBn: "Afuo & Nnɔbae" },
  { id: "wholesale", emoji: "🏪", label: "Wholesale Depot", labelBn: "Bɔkisi So (Wholesale)" },
  { id: "other", emoji: "🏢", label: "General Merchant", labelBn: "Foforɔ (General)" },
] as const;

/** Which BUSINESS_TYPES id the saved business type belongs to (it is stored as a label). */
export function businessKindOf(businessType: string): (typeof BUSINESS_TYPES)[number]["id"] | "" {
  const t = (businessType || "").toLowerCase();
  const hit = BUSINESS_TYPES.find(b => b.id === t || b.label.toLowerCase() === t || b.labelBn.toLowerCase() === t);
  if (hit) return hit.id;
  if (/tailor|artisan|workshop|carpent|mechanic|seamstress|welder/.test(t)) return "artisan";
  if (/farm|agro|crop|poultry/.test(t)) return "farm";
  if (/restaurant|chop bar|food/.test(t)) return "restaurant";
  return "";
}

// ---------- Limit popup ----------
export interface LimitAlert {
  key: "cashDiscount" | "nonCashDiscount" | "nonOpExpense";
  reached: boolean;
  total: number;
  limit: number;
  pct: number;
}

/** A payment its account cannot make alone, waiting for the owner's word. */
export interface ShortPay {
  account: CashAccount;
  amount: number;
  pay: () => void;
}

// ---------- Artisan jobs ----------
export type JobStatus = "waiting" | "working" | "ready" | "collected";
export interface Job {
  id: string;
  customer: string;
  phone?: string;
  /** What to make or fix — "Kaba & slit", "Gearbox repair". */
  title: string;
  /** Measurements, colour, parts… */
  notes?: string;
  price: number;
  /** Deposit and later part-payments. */
  paid: number;
  /** Cloth, parts and other material bought for this job. */
  materialCost: number;
  /** YYYY-MM-DD */
  dueDate: string;
  status: JobStatus;
  createdAt: string;
  saleId?: string;
}

// ---------- Farm ----------
export interface FarmCost { id: string; label: string; amount: number; date: string }
export interface FarmHarvest { id: string; qty: number; date: string }
export interface FarmSale { id: string; qty: number; amount: number; date: string; buyer?: string }
export interface FarmCrop {
  id: string;
  crop: string;
  /** "Back field · 2 acres" */
  field?: string;
  /** "Major season 2026" */
  season: string;
  /** Unit the harvest is counted in — bags, crates, kg… */
  unit: string;
  costs: FarmCost[];
  harvests: FarmHarvest[];
  sold: FarmSale[];
  closed?: boolean;
  createdAt: string;
}

// ---------- Restaurant ----------
export interface RecipeLine {
  productId: number;
  qty: number; // in the ingredient's own stock unit (fractions allowed)
}

export interface MenuItem {
  id: number;
  name: string;
  category: string;
  price: number;
  emoji?: string;
  available: boolean;
  recipe: RecipeLine[];
}

export interface RestaurantTable {
  id: number;
  name: string;
  seats: number;
}

export type KitchenStatus = "new" | "preparing" | "ready" | "served";

export interface OrderLine {
  lineId: string;
  menuItemId: number;
  name: string;
  price: number;
  qty: number;
  note?: string;
  sent: boolean; // already sent to the kitchen
}

export interface RestaurantOrder {
  id: string;
  ticketNo: number;
  orderType: "dine-in" | "takeaway" | "delivery";
  tableId?: number;
  tableName?: string;
  customer: string;
  customerPhone?: string;
  guests?: number;
  lines: OrderLine[];
  createdAt: string;
}

export interface KitchenTicket {
  id: string;
  orderId: string;
  ticketNo: number;
  label: string; // "Table 3" / "Takeaway #12"
  items: Array<{ name: string; qty: number; note?: string }>;
  status: KitchenStatus;
  createdAt: string;
}

export interface Customer {
  id: number;
  name: string;
  nameBn: string;
  phone: string;
  address?: string;
  totalPurchases: number;
  due: number;
  visits: number;
  lastVisit: string;
  lastPayment?: string;
  dueSince?: string;
  status: "vip" | "regular" | "due" | "new";
  rating: number;
  avatar: string;
}

export interface Supplier {
  id: number;
  name: string;
  nameBn: string;
  contact: string;
  totalPurchases: number;
  paid: number;
  due: number;
  nextPayment: string;
  avatar: string;
  category: string;
}

export interface PurchaseItem {
  product: string;
  qty: number;
  cost: number;
  /** For goods with a date on them. */
  batchNo?: string;
  /** YYYY-MM-DD */
  expiry?: string;
  /** The item on the stock list, and its buying price before this purchase, for when the purchase is put right. */
  productId?: number;
  was?: number;
}

export interface Purchase {
  id: string;
  supplier: string;
  date: string;
  items: PurchaseItem[];
  itemCount: number;
  total: number;
  paid: number;
  due: number;
  status: "paid" | "partial" | "credit";
  invoiceNo?: string;
  /** Paid on the day of the purchase. `paid` also grows with later payments to the supplier. */
  paidUpfront?: number;
  /** The account that was paid from, and the part the owner covered because it was short. */
  paidFrom?: string;
  ownerPaid?: number;
  createdAt?: string;
  /** ISO: when it was last put right. */
  correctedAt?: string;
  by?: string;
}

export interface Expense {
  id: string;
  category: string;
  categoryBn: string;
  amount: number;
  date: string;
  paidFrom: string;
  note: string;
  type?: "operational" | "non-operational";
  createdAt?: string;
  /** A bill that is still to be paid. It already counts as a cost in Profit & Loss. */
  unpaid?: boolean;
  /** When an unpaid bill was paid later (ISO). */
  paidAt?: string;
  by?: string;
}

/** A monthly VAT return marked as paid: when, how, and GRA's reference. */
export interface VatPayment {
  paidDate: string;
  paymentMethod?: string;
  challanNo?: string;
}

/** The books: what the business was worth when its records started. */
export interface BooksMeta {
  openingCapital: number;
  openedAt: string;
}

export interface CashAccount {
  id: string;
  name: string;
  nameBn: string;
  balance: number;
  color: string;
  bg: string;
  in: number;
  out: number;
}

export interface CashTransaction {
  id: string;
  type: "in" | "out" | "transfer";
  desc: string;
  descBn: string;
  account: string;
  amount: number;
  time: string;
  date?: string;
  by?: string;
}

export interface Employee {
  id: number;
  name: string;
  nameBn: string;
  role: string;
  roleBn: string;
  phone: string;
  salary: number;
  salesThisMonth: number;
  joined: string;
  avatar: string;
  photo?: string;
  status: "active" | "inactive";
  lastPaid?: string;
  /** Lets this person sign in. Without one they are only on the staff list. */
  pin?: Pin;
  /** What they may open. Missing: what their role usually needs (utils/rights). */
  rights?: Right[];
}

export interface NotificationItem {
  id: number;
  type: "alert" | "sale" | "due" | "stock" | "supplier" | "system";
  title: string;
  titleBn: string;
  body: string;
  bodyBn: string;
  time: string;
  read: boolean;
  color: string;
  badge: string;
}

export interface ShopSettings {
  shopName: string;
  shopNameBn: string;
  ownerName: string;
  businessType: string;
  phone: string;
  address: string;
  currency: string;
  taxRate: number;
  autoPrint: boolean;
  soundEnabled: boolean;
  smsReminderTemplate: string;
  branch: string;
  cashDiscountMonthlyThreshold?: number;
  nonCashDiscountMonthlyThreshold?: number;
  nonOpExpenseMonthlyThreshold?: number;
  /** Registered for VAT with GRA: receipts then show the VAT/NHIL/GETFund split. */
  vatRegistered?: boolean;
  tin?: string;
  receiptFooter?: string;
  /** Restaurant service charge in %, applied when a bill is settled. */
  serviceChargePct?: number;
  /** Notify when a sale takes an item to its minimum stock or below (default on). */
  lowStockAlerts?: boolean;
  /** The app asks who is using it, and staff sign in with their own PIN. */
  staffLogin?: boolean;
  ownerPin?: Pin;
}

export interface NewPurchase {
  supplier: string;
  invoiceNo?: string;
  date: string;
  items: PurchaseItem[];
  paid: number;
  paymentMethod: string;
}

export interface PriceChange {
  productId: number;
  name: string;
  oldCost: number;
  newCost: number;
  sellPrice: number;
}

// VGO Value Economy Models (Record. Recognize. Move. Share.)
export interface VGOContribution {
  id: string;
  contributor: string;
  contributorType: "customer" | "supplier" | "employee" | "store";
  action: string;
  actionBn: string;
  category: "transaction" | "loyalty" | "logistics" | "governance" | "collaboration";
  impactUnits: number;
  vgoRewarded: number;
  proofHash: string;
  timestamp: string;
  status: "verified" | "minted" | "shared";
}

export interface VGOWallet {
  id: string;
  ownerName: string;
  ownerType: "customer" | "supplier" | "employee" | "store_treasury";
  balanceVGO: number;
  stakedVGO: number;
  totalEarned: number;
  reputationScore: number;
  impactBadge: string;
}

export interface VGONetworkPool {
  totalPoolVGO: number;
  distributedToday: number;
  activeNetworkNodes: number;
  communityDividendsRate: number;
  networkVelocity: number;
  lastDistributionTime: string;
}

// 1. Marketing Models (SMS & Facebook / Meta)
export interface SMSCampaign {
  id: string;
  title: string;
  titleBn: string;
  type: "promotional" | "due_reminder" | "festival" | "new_arrival";
  recipientCount: number;
  message: string;
  messageBn: string;
  date: string;
  status: "sent" | "scheduled" | "draft";
  cost: number;
}

export interface MetaAdSync {
  catalogSynced: boolean;
  syncedProductsCount: number;
  pixelId: string;
  pixelActive: boolean;
  adSpend: number;
  conversions: number;
}

// 2. Delivery Aggregator Models (Steadfast, Pathao, RedX, eCourier)
export interface CourierParcel {
  id: string;
  trackingCode: string;
  courier: "steadfast" | "pathao" | "redx" | "ecourier";
  customerName: string;
  customerPhone: string;
  destination: string;
  invoiceNo: string;
  codAmount: number;
  deliveryFee: number;
  status: "booked" | "picked_up" | "in_transit" | "delivered" | "returned";
  date: string;
  codSettled: boolean;
}

// 3. Fintech, Banking & SME Loan Models
export interface BankAccountApplication {
  id: string;
  bankName: string;
  bankLogo: string;
  accountType: "current" | "merchant_wallet" | "islamic_business";
  accountNumber?: string;
  status: "active" | "pending_kyc" | "approved";
  nidNumber: string;
  tradeLicense: string;
  kycProgress: number;
}

export interface SMELoanOffer {
  id: string;
  bankPartner: string;
  eligibleAmount: number;
  interestRate: number;
  tenureMonths: number;
  monthlyEMI: number;
  status: "pre_approved" | "applied" | "disbursed" | "none";
  activeLoanAmount?: number;
  paidInstallments?: number;
  totalInstallments?: number;
}

export interface DigitalPaymentConfig {
  banglaQRActive: boolean;
  merchantQrString: string;
  bkashMerchantNumber: string;
  nagadMerchantNumber: string;
  paymentGatewayActive: boolean;
}

export interface PaymentLinkItem {
  id: string;
  customerName: string;
  amount: number;
  linkUrl: string;
  purpose: string;
  createdDate: string;
  status: "paid" | "pending" | "expired";
}

// 4. Reselling & Drop-Shipping Models
export interface ResellProduct {
  id: string;
  name: string;
  nameBn: string;
  category: string;
  wholesalePrice: number;
  suggestedRetailPrice: number;
  stock: number;
  image: string;
  supplier: string;
  rating: number;
  isAddedToStore: boolean;
  mySellingPrice?: number;
  myProfit?: number;
}

// 5. No-Code Website Builder Models
export interface StorefrontConfig {
  subdomain: string;
  customDomain?: string;
  heroHeadline: string;
  heroHeadlineBn: string;
  heroSubheadline: string;
  heroSubheadlineBn: string;
  themeColor: string;
  bannerImage: string;
  logo: string;
  announcementText: string;
  announcementTextBn: string;
  showWhatsAppButton: boolean;
  whatsAppNumber: string;
  allowCOD: boolean;
  showReviews: boolean;
  featuredProductIds: number[];
  published: boolean;
}

// 6. Monitoring & Alert System Models
export interface MonitoringRule {
  id: string;
  name: string;
  nameBn: string;
  type: "low_stock" | "high_due" | "cash_discrepancy" | "daily_profit_sms";
  enabled: boolean;
  thresholdValue: number;
  channel: "sms" | "push" | "whatsapp" | "email";
  lastTriggered?: string;
}

export interface BusinessAlert {
  id: string;
  ruleType: string;
  title: string;
  titleBn: string;
  message: string;
  messageBn: string;
  severity: "critical" | "warning" | "info";
  time: string;
  resolved: boolean;
}

interface AppContextType {
  lang: "en" | "bn";
  setLang: (l: "en" | "bn") => void;
  // Who is using the app (null: it asks for a PIN first)
  user: ShopUser | null;
  can: (right: Right) => boolean;
  /** Someone signed in with their PIN. */
  setUser: (id: UserId) => void;
  /** Back to the question who is using the app. */
  lock: () => void;

  // Products
  products: Product[];
  addProduct: (product: NewProduct) => void;
  /** Several in one tap: the sizes of one item, or a list from a file. `changes` are for items already there. Returns the new ones. */
  addProducts: (list: NewProduct[], changes?: Array<{ id: number; change: Partial<Product> }>) => Product[];
  updateProduct: (id: number, product: Partial<Product>) => void;
  deleteProduct: (id: number) => void;
  /** `batch`: which batch the units go out of, or the number and date they came in with. */
  adjustStock: (id: number, qtyDelta: number, reason: string, batch?: { id?: string; no?: string; expiry?: string }) => void;
  batches: Batch[];

  // Sales
  sales: Sale[];
  currentInvoice: Sale | null;
  setCurrentInvoice: (sale: Sale | null) => void;
  completeSale: (saleData: Omit<Sale, "id" | "invoiceNo" | "date" | "time" | "status">) => Sale;
  /**
   * Takes goods back: `qty` of each line of the sale. What was never paid for comes
   * off the customer's due; the rest is paid out of the account, or also comes off
   * their due when `accountId` is "due".
   */
  returnSale: (saleId: string, qty: number[], back: { accountId: string; damaged?: boolean }) => Sale | null;
  lastSaleIncome: number | null;
  setLastSaleIncome: (val: number | null) => void;

  // Customers
  customers: Customer[];
  addCustomer: (customer: Omit<Customer, "id" | "totalPurchases" | "visits" | "lastVisit" | "rating" | "avatar"> & { totalPurchases?: number }) => void;
  updateCustomer: (id: number, customer: Partial<Customer>) => void;
  deleteCustomer: (id: number) => void;
  recordCustomerPayment: (customerId: number, amount: number, accountId: string, note?: string) => void;
  addCustomerDue: (customerId: number, amount: number, note?: string) => void;

  // Suppliers
  suppliers: Supplier[];
  addSupplier: (sup: Omit<Supplier, "id" | "totalPurchases" | "paid" | "avatar">) => void;
  updateSupplier: (id: number, sup: Partial<Pick<Supplier, "name" | "nameBn" | "contact" | "category" | "nextPayment">>) => void;
  /** One with unpaid orders stays: those have to be paid or put right first. */
  deleteSupplier: (id: number) => boolean;
  /** Pay a supplier. Settles `purchaseId` if given, otherwise the supplier's unpaid orders oldest-first. */
  recordSupplierPayment: (supplierId: number, amount: number, accountId: string, purchaseId?: string) => void;

  // Purchases
  purchases: Purchase[];
  /** Records the purchase and returns the products whose cost changed (for price advice). */
  addPurchase: (purchase: NewPurchase) => PriceChange[];
  /** Several purchases saved in one tap, one per supplier. No item may be on more than one of them. */
  addPurchases: (list: NewPurchase[]) => PriceChange[];
  /** Puts a saved purchase right. Stock, prices, money and what is owed move by the difference. */
  updatePurchase: (id: string, purchase: NewPurchase) => PriceChange[];
  /** Takes a purchase out as if it had never been written down. */
  deletePurchase: (id: string) => void;

  // Restaurant
  menuItems: MenuItem[];
  saveMenuItem: (item: Omit<MenuItem, "id"> & { id?: number }) => void;
  deleteMenuItem: (id: number) => void;
  restaurantTables: RestaurantTable[];
  setTableCount: (count: number) => void;
  restaurantOrders: RestaurantOrder[];
  kitchenTickets: KitchenTicket[];
  openRestaurantOrder: (o: { orderType: RestaurantOrder["orderType"]; tableId?: number; customer?: string; customerPhone?: string; guests?: number }) => RestaurantOrder;
  updateOrderLines: (orderId: string, lines: OrderLine[]) => void;
  sendOrderToKitchen: (orderId: string) => void;
  setTicketStatus: (ticketId: string, status: KitchenStatus) => void;
  cancelRestaurantOrder: (orderId: string) => void;
  settleRestaurantOrder: (orderId: string, payment: { paymentMethod: Sale["paymentMethod"]; discount: number; serviceChargePct: number; cashGiven?: number; customer?: string; customerPhone?: string }) => Sale | null;

  // Limit popup (shown once when a monthly limit is near or reached)
  limitAlert: LimitAlert | null;
  dismissLimitAlert: () => void;
  /** Re-checks this month's family & personal spending, e.g. after the limit is changed. */
  checkPersonalLimit: (limitOverride?: number) => void;

  // Artisan jobs
  jobs: Job[];
  addJob: (job: Omit<Job, "id" | "createdAt" | "status"> & { status?: JobStatus }) => Job;
  updateJob: (id: string, patch: Partial<Job>) => void;
  addJobPayment: (id: string, amount: number) => void;
  collectJob: (id: string, payNow: number, paymentMethod: Sale["paymentMethod"]) => Sale | null;
  deleteJob: (id: string) => void;

  // Farm
  farmCrops: FarmCrop[];
  addFarmCrop: (crop: Pick<FarmCrop, "crop" | "field" | "season" | "unit">) => FarmCrop;
  updateFarmCrop: (id: string, patch: Partial<FarmCrop>) => void;
  addFarmCost: (cropId: string, cost: { label: string; amount: number; paidFrom: string }) => void;
  addFarmHarvest: (cropId: string, qty: number) => void;
  sellFarmHarvest: (cropId: string, sale: { qty: number; amount: number; buyer?: string; buyerPhone?: string; paymentMethod: Sale["paymentMethod"] }) => Sale | null;
  deleteFarmCrop: (id: string) => void;

  // Expenses
  expenses: Expense[];
  /** `unpaid: true` books a bill that is still to be paid: a cost now, no cash yet. */
  addExpense: (expense: Omit<Expense, "id">) => void;
  deleteExpense: (id: string) => void;
  /** Pays a bill that was recorded as not paid yet. */
  payExpense: (id: string, accountId: string) => void;

  // Cash & Accounts
  accounts: CashAccount[];
  transactions: CashTransaction[];
  /** Money into an account: the owner's own money (default), a loan, or other income. */
  addCashDeposit: (accountId: string, amount: number, note: string, source?: "capital" | "loan" | "income") => void;
  transferCash: (fromId: string, toId: string, amount: number, note?: string) => void;
  drawerCounts: DrawerCount[];
  /** The drawer was counted by hand: its balance becomes what is really in it, and the difference goes into the books. */
  countDrawer: (count: { counted: number; notes?: Record<string, number>; note?: string }) => void;

  // Books: everything the three financial statements need beyond sales, purchases and expenses
  ledger: LedgerEntry[];
  fixedAssets: FixedAsset[];
  books: BooksMeta;
  /** Equipment: paid from an account, or `paidFrom: "owner"` when the owner already had it. */
  addFixedAsset: (asset: { name: string; cost: number; lifeYears: number; paidFrom: string }) => void;
  /** Sells or writes off equipment. `amount` 0 means it was thrown away. */
  sellFixedAsset: (id: string, amount: number, accountId: string) => void;
  /** Pays back part of a loan. Interest is a cost; principal lowers the debt. */
  repayLoan: (ref: string, principal: number, interest: number, accountId: string) => void;
  /** VAT paid to GRA. */
  payVat: (amount: number, accountId: string) => void;
  /** Monthly VAT returns marked as paid, by return id. A note only: no money moves (see payVat). */
  vatPayments: Record<string, VatPayment>;
  markVatPaid: (returnId: string, payment: VatPayment) => void;

  // Employees
  employees: Employee[];
  addEmployee: (emp: Omit<Employee, "id" | "salesThisMonth" | "avatar" | "status">) => void;
  updateEmployee: (id: number, emp: Partial<Employee>) => void;
  deleteEmployee: (id: number) => void;
  paySalary: (empId: number, accountId: string) => void;

  // Messages: the conversations already opened, so the home badge counts only what is new
  messagesRead: string[];
  markMessagesRead: (id: string) => void;

  // Notifications
  notifications: NotificationItem[];
  markNotificationRead: (id: number) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  addNotification: (item: Omit<NotificationItem, "id" | "time" | "read">) => void;

  // Settings
  settings: ShopSettings;
  updateSettings: (s: Partial<ShopSettings>) => void;

  // Global search modal
  /** For a toast's `undo`: takes back everything the tap being handled changes. */
  undoThis: () => () => void;
  /**
   * Runs `pay` at once when the account holds enough. If not, the owner is asked first:
   * the rest then comes out of their own pocket.
   */
  askIfShort: (account: string, amount: number, pay: () => void) => void;
  shortPay: ShortPay | null;
  closeShortPay: () => void;
  isSearchOpen: boolean;
  setIsSearchOpen: (v: boolean) => void;
  
  // Quick action modal
  quickModal: string | null;
  setQuickModal: (m: string | null) => void;

  // VGO Value Economy (Record, Recognize, Move, Share)
  vgoContributions: VGOContribution[];
  vgoWallets: VGOWallet[];
  vgoPool: VGONetworkPool;
  recordVgoContribution: (c: Omit<VGOContribution, "id" | "proofHash" | "timestamp" | "status">) => void;
  transferVgoValue: (fromWalletId: string, toWalletId: string, amount: number, note?: string) => void;
  stakeVgoTokens: (walletId: string, amount: number) => void;
  distributeVgoPool: (amount: number, poolType?: string) => void;

  // 1. Marketing
  smsCampaigns: SMSCampaign[];
  smsBalance: number;
  metaAdSync: MetaAdSync;
  sendSMSCampaign: (c: Omit<SMSCampaign, "id" | "date" | "status">) => void;
  updateMetaSync: (sync: Partial<MetaAdSync>) => void;
  topupSMSBalance: (amountCredits: number, price: number, accountId: string) => void;

  // 2. Delivery Aggregator
  courierParcels: CourierParcel[];
  bookCourierParcel: (parcel: Omit<CourierParcel, "id" | "trackingCode" | "date" | "status" | "codSettled">) => void;
  updateParcelStatus: (id: string, status: CourierParcel["status"]) => void;

  // 3. Fintech, Banking & Loans
  bankApplications: BankAccountApplication[];
  smeLoanOffers: SMELoanOffer[];
  digitalPayments: DigitalPaymentConfig;
  paymentLinks: PaymentLinkItem[];
  applyBankKYC: (bankName: string, accountType: BankAccountApplication["accountType"], nid: string, tradeLicense: string) => void;
  applySMELoan: (offerId: string, amount: number) => void;
  createPaymentLink: (customerName: string, amount: number, purpose: string) => void;
  updatePaymentConfig: (config: Partial<DigitalPaymentConfig>) => void;

  // 4. Reselling & Drop-Shipping
  resellProducts: ResellProduct[];
  toggleResellProduct: (id: string, mySellingPrice?: number) => void;

  // 5. No-Code Website Builder
  storefront: StorefrontConfig;
  updateStorefront: (s: Partial<StorefrontConfig>) => void;

  // 6. Monitoring & Alerts
  monitoringRules: MonitoringRule[];
  businessAlerts: BusinessAlert[];
  toggleMonitoringRule: (id: string) => void;
  resolveBusinessAlert: (id: string) => void;

  // Number & Currency Translation Helpers
  tNum: (val: number | string | undefined | null) => string;
  formatTaka: (val: number | string | undefined | null) => string;

  // Reset demo data
  resetToDefaultData: () => void;
  /** True once the shop holds the owner's own records, not the demo's. */
  ownShop: boolean;
  /** From now on it does: the demo adds nothing to it any more. */
  makeOwn: () => void;
  /** Clears the shop, for an owner who starts with their own records. Returns the way back. */
  startEmpty: (profile: ShopProfile) => () => void;
  /** Puts these records in place of what is there: from a backup file. Returns the way back. */
  loadRecords: (records: Partial<Record<RecordName, unknown>>) => () => void;
  /** Everything the shop is made of, for a backup file. */
  allRecords: () => Record<RecordName, unknown>;
  /** Moves goods to another shop on this phone, with their batches and what they are worth. */
  sendStock: (to: { id: string; name: string }, lines: Array<{ id: number; qty: number }>) => void;
}

/** Before the message of an action no service stands behind yet: SMS, banks, couriers. */
const DEMO = "Demo ·";

/** What the Expenses page calls the kinds that go by another name in the books. */
const EXPENSE_NAMES: Record<string, string> = {
  Miscellaneous: "Other",
  "Other Non-Business": "Other",
  "Personal Emergency": "Emergency",
  "Donations & Gifts": "Gifts & Donations",
  "Personal Withdrawal": "Cash for self",
};

// Helpers to keep product names short, crisp and understandable for fast POS operations
export function cleanProductName(name: string): string {
  if (!name) return "";
  let s = name.trim();
  s = s.replace(/^Pran Frooto Mango Drink.*$/i, "Pran Frooto Mango");
  s = s.replace(/^Radhuni Turmeric Powder.*$/i, "Radhuni Turmeric");
  s = s.replace(/^Fresh Fortified Soybean Oil.*$/i, "Fresh Soybean Oil 1L");
  s = s.replace(/^ACI Pure Vacuum Evaporated Salt.*$/i, "ACI Pure Salt 1kg");
  s = s.replace(/^Maggi 2-Minute Masala Noodles.*$/i, "Maggi Noodles 4-Pack");
  s = s.replace(/^Dettol Original Soap.*$/i, "Dettol Soap 75g");
  s = s.replace(/^Dano Daily Pushti Milk Powder.*$/i, "Dano Milk 500g");
  s = s.replace(/^Frytol Cooking Oil 5L$/i, "Frytol Cooking Oil 5L");
  s = s.replace(/^Indomie Instant Noodles Carton$/i, "Indomie Instant Noodles");
  s = s.replace(/^Ideal Evaporated Milk 160g$/i, "Ideal Milk 160g");
  s = s.replace(/^Soft Facial Tissue Box$/i, "Tissue Box");
  s = s.replace(/^Milo Malt Beverage 400g$/i, "Milo Drink 400g");
  s = s.replace(/^Key Soap Laundry Bar$/i, "Key Soap Bar");
  s = s.replace(/^Annapurna Iodized Salt 1kg$/i, "Annapurna Salt 1kg");
  s = s.replace(/^Gino Jasmine Rice 5kg$/i, "Gino Rice 5kg");
  s = s.replace(/^Shito Hot Pepper Sauce 350g$/i, "Shito Pepper Sauce 350g");
  s = s.replace(/^Golden Tree Kingsbite Chocolate$/i, "Kingsbite Chocolate");
  s = s.replace(/^Voltic Natural Mineral Water 1.5L$/i, "Voltic Water 1.5L");
  s = s.replace(/^Geisha Mackerel in Tomato Sauce$/i, "Geisha Mackerel");
  return s;
}

export function cleanProductNameBn(nameBn: string): string {
  if (!nameBn) return "";
  let s = nameBn.trim();
  s = s.replace(/^Pran Frooto Mango Drink.*$/i, "Pran Frooto Mango");
  s = s.replace(/^Radhuni Turmeric Powder.*$/i, "Radhuni Turmeric");
  return s;
}

// ---------- Seed-data helpers: demo records are dated relative to today ----------
const SEED_DAY = 24 * 60 * 60 * 1000;
const seedToday = (() => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
})();
const fmtSeedDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const fmtSeedTime = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const daysAgo = (n: number, hour = 10) => new Date(seedToday.getTime() - n * SEED_DAY + hour * 60 * 60 * 1000);
/** Day `day` of the month `monthOffset` months back, never later than today. */
const dayOfMonth = (monthOffset: number, day: number, hour = 10) => {
  const d = new Date(seedToday.getFullYear(), seedToday.getMonth() - monthOffset, day, hour);
  return d.getTime() > Date.now() ? new Date(seedToday.getTime() + 8 * 60 * 60 * 1000) : d;
};
const seededRandom = (seed: number) => {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
};

const initialProducts: Product[] = [
  { id: 13, name: "Potato Bulk Regular", nameBn: "Ntwea / Potato (1kg)", sku: "VEG-013", category: "Grocery", buyPrice: 15, sellPrice: 25, stock: 50, min: 10, unit: "1kg", status: "in-stock", brand: "Local Farm", image: "/products/potato.png", barcode: "89411000113", packSize: 50, packLabel: "Sack" },
  { id: 1, name: "Frytol Cooking Oil 5L", nameBn: "Frytol Angwa 5L", sku: "OIL-001", category: "Grocery", buyPrice: 110, sellPrice: 135, stock: 24, min: 10, unit: "5L", status: "in-stock", brand: "Wilmar", image: "/products/sunflower-oil.jpg", barcode: "89411000101", packSize: 4, packLabel: "Carton" },
  { id: 2, name: "Indomie Instant Noodles Carton", nameBn: "Indomie Carton (40pcs)", sku: "SNA-002", category: "Snacks", buyPrice: 70, sellPrice: 85, stock: 48, min: 20, unit: "Carton", status: "in-stock", brand: "Indomie Ghana", image: "/products/chanachur.jpg", barcode: "89411000102" },
  { id: 3, name: "Ideal Evaporated Milk 160g", nameBn: "Ideal Nufusuo 160g", sku: "DAI-003", category: "Dairy", buyPrice: 9.5, sellPrice: 12, stock: 8, min: 20, unit: "160g Tin", status: "low-stock", brand: "Nestlé Ghana", image: "/products/milk.jpg", barcode: "89411000103", packSize: 48, packLabel: "Carton" },
  { id: 4, name: "Soft Facial Tissue Box", nameBn: "Tissue Box", sku: "HH-004", category: "Household", buyPrice: 15, sellPrice: 22, stock: 32, min: 10, unit: "Box", status: "in-stock", brand: "Flora Ghana", image: "/products/tissue-box.jpg", barcode: "89411000104", packSize: 12, packLabel: "Carton" },
  { id: 5, name: "Milo Malt Beverage 400g", nameBn: "Milo Kookoo 400g", sku: "BEV-005", category: "Beverages", buyPrice: 32, sellPrice: 42, stock: 96, min: 30, unit: "400g Refill", status: "in-stock", brand: "Nestlé Ghana", image: "/products/frooto.jpg", barcode: "89411000105", packSize: 24, packLabel: "Carton" },
  { id: 6, name: "Key Soap Laundry Bar", nameBn: "Key Soap Kɛseɛ", sku: "PC-006", category: "Personal Care", buyPrice: 11, sellPrice: 14, stock: 0, min: 10, unit: "Bar", status: "out-of-stock", brand: "Unilever Ghana", image: "/products/soap.jpg", barcode: "89411000106", packSize: 36, packLabel: "Box" },
  { id: 7, name: "Annapurna Iodized Salt 1kg", nameBn: "Nkyene 1kg", sku: "GRO-007", category: "Grocery", buyPrice: 6, sellPrice: 9, stock: 3, min: 15, unit: "1kg", status: "low-stock", brand: "Unilever Ghana", image: "/products/salt.jpg", barcode: "89411000107", packSize: 20, packLabel: "Bale" },
  { id: 8, name: "Gino Jasmine Rice 5kg", nameBn: "Gino Ɛmo 5kg", sku: "GRO-008", category: "Grocery", buyPrice: 85, sellPrice: 105, stock: 22, min: 8, unit: "5kg Bag", status: "in-stock", brand: "Gino Ghana", image: "/products/chilli-powder.jpg", barcode: "89411000108" },
  { id: 9, name: "Shito Hot Pepper Sauce 350g", nameBn: "Shito Mako 350g", sku: "GRO-009", category: "Grocery", buyPrice: 20, sellPrice: 28, stock: 40, min: 10, unit: "350g Jar", status: "in-stock", brand: "Homowo", image: "/products/chilli-powder.jpg", barcode: "89411000109", packSize: 12, packLabel: "Carton" },
  { id: 10, name: "Golden Tree Kingsbite Chocolate", nameBn: "Kingsbite Choclete", sku: "SNA-010", category: "Snacks", buyPrice: 14, sellPrice: 20, stock: 72, min: 20, unit: "100g Bar", status: "in-stock", brand: "CPC Ghana", image: "/products/biscuit.jpg", barcode: "89411000110", packSize: 24, packLabel: "Box" },
  { id: 11, name: "Voltic Natural Mineral Water 1.5L", nameBn: "Voltic Nsuo 1.5L", sku: "BEV-011", category: "Beverages", buyPrice: 5, sellPrice: 8, stock: 30, min: 10, unit: "1.5L Bottle", status: "in-stock", brand: "Voltic Ghana", image: "/products/juice.jpg", barcode: "89411000111", packSize: 12, packLabel: "Pack" },
  { id: 12, name: "Geisha Mackerel in Tomato Sauce", nameBn: "Geisha Nam 425g", sku: "GRO-012", category: "Grocery", buyPrice: 18, sellPrice: 24, stock: 44, min: 12, unit: "425g Tin", status: "in-stock", brand: "Geisha", image: "/products/dove-soap.jpg", barcode: "89411000112", packSize: 24, packLabel: "Carton" },
];

const initialCustomers: Customer[] = [
  { id: 1, name: "Kwame Mensah", nameBn: "Kwame Mensah", phone: "024 412 3456", address: "Plot 12, East Legon, Accra", totalPurchases: 4520, due: 850, visits: 28, lastVisit: "Today", lastPayment: "3 days ago", dueSince: "Dec 10", status: "regular", rating: 5, avatar: "KM" },
  { id: 2, name: "Abena Osei", nameBn: "Abena Osei", phone: "055 892 1234", address: "Adum Central, Kumasi", totalPurchases: 3210, due: 1200, visits: 19, lastVisit: "Yesterday", lastPayment: "7 days ago", dueSince: "Nov 28", status: "due", rating: 4, avatar: "AO" },
  { id: 3, name: "Kofi Boateng", nameBn: "Kofi Boateng", phone: "020 781 4567", address: "Oxford Street, Osu, Accra", totalPurchases: 1850, due: 320, visits: 12, lastVisit: "2 days ago", lastPayment: "Today", dueSince: "Dec 12", status: "regular", rating: 4, avatar: "KB" },
  { id: 4, name: "Ama Serwaa", nameBn: "Ama Serwaa", phone: "024 331 9988", address: "Community 1, Tema", totalPurchases: 2800, due: 580, visits: 22, lastVisit: "3 days ago", lastPayment: "5 days ago", dueSince: "Dec 5", status: "due", rating: 5, avatar: "AS" },
  { id: 5, name: "Yaw Addo", nameBn: "Yaw Addo", phone: "054 662 3120", address: "Spintex Road, Accra", totalPurchases: 980, due: 150, visits: 7, lastVisit: "Today", lastPayment: "2 days ago", dueSince: "Dec 13", status: "new", rating: 3, avatar: "YA" },
  { id: 6, name: "Akosua Frimpong", nameBn: "Akosua Frimpong", phone: "027 554 8899", address: "Airport Residential Area, Accra", totalPurchases: 5240, due: 480, visits: 35, lastVisit: "1 week ago", lastPayment: "2 weeks ago", dueSince: "Nov 15", status: "vip", rating: 5, avatar: "AF" },
  { id: 7, name: "Kwabena Asante", nameBn: "Kwabena Asante", phone: "024 991 7733", address: "Bantama High Street, Kumasi", totalPurchases: 1520, due: 0, visits: 11, lastVisit: "4 days ago", status: "regular", rating: 4, avatar: "KA" },
  { id: 8, name: "Efua Nyarko", nameBn: "Efua Nyarko", phone: "020 334 5511", address: "Market Circle, Takoradi", totalPurchases: 6200, due: 0, visits: 41, lastVisit: "Today", status: "vip", rating: 5, avatar: "EN" },
];

const initialSuppliers: Supplier[] = [
  { id: 1, name: "Wilmar Africa Ltd (Frytol)", nameBn: "Wilmar Africa Ltd", contact: "030 330 4560", totalPurchases: 18500, paid: 16360, due: 2140, nextPayment: "Dec 20", avatar: "W", category: "Edible Oils & Rice" },
  { id: 2, name: "Nestlé Ghana Ltd", nameBn: "Nestlé Ghana Ltd", contact: "030 250 0700", totalPurchases: 9200, paid: 9200, due: 0, nextPayment: "—", avatar: "N", category: "Dairy & Beverage" },
  { id: 3, name: "Unilever Ghana PLC", nameBn: "Unilever Ghana PLC", contact: "030 222 1100", totalPurchases: 5800, paid: 4500, due: 1300, nextPayment: "Dec 22", avatar: "U", category: "Personal Care & Household" },
  { id: 4, name: "De-United Foods (Indomie)", nameBn: "Indomie Ghana Ltd", contact: "030 281 2940", totalPurchases: 3400, paid: 3400, due: 0, nextPayment: "—", avatar: "I", category: "Noodles & FMCG" },
  { id: 5, name: "Cocoa Processing Co. (CPC)", nameBn: "CPC Golden Tree", contact: "030 320 2911", totalPurchases: 4200, paid: 3000, due: 1200, nextPayment: "Dec 18", avatar: "C", category: "Confectionery & Cocoa" },
];

const seedPurchase = (
  id: string, supplier: string, d: Date, items: PurchaseItem[], paid: number, invoiceNo: string
): Purchase => {
  const total = items.reduce((sum, i) => sum + i.qty * i.cost, 0);
  const due = Math.max(0, total - paid);
  return { id, supplier, date: fmtSeedDate(d), items, itemCount: items.length, total, paid, due, status: due === 0 ? "paid" : paid > 0 ? "partial" : "credit", invoiceNo };
};

// Frytol was bought at ₵100 seven weeks ago and at ₵110 last week — the cost rise
// the price-advisory screens pick up.
const initialPurchases: Purchase[] = [
  seedPurchase("PUR-1007", "Cocoa Processing Co. (CPC)", daysAgo(3), [{ product: "Golden Tree Kingsbite Chocolate", qty: 60, cost: 14 }], 400, "CPC-882"),
  seedPurchase("PUR-1006", "De-United Foods (Indomie)", daysAgo(5), [{ product: "Indomie Instant Noodles", qty: 30, cost: 70 }], 2100, "IND-551"),
  seedPurchase("PUR-1005", "Unilever Ghana PLC", daysAgo(8), [{ product: "Key Soap Laundry Bar", qty: 80, cost: 11 }], 0, "UNI-108"),
  seedPurchase("PUR-1004", "Wilmar Africa Ltd (Frytol)", daysAgo(10), [{ product: "Frytol Cooking Oil 5L", qty: 40, cost: 110 }], 4400, "WIL-9921"),
  seedPurchase("PUR-1003", "Nestlé Ghana Ltd", daysAgo(20), [{ product: "Milo Drink 400g", qty: 50, cost: 32 }, { product: "Ideal Milk 160g", qty: 96, cost: 9.5 }], 1800, "NES-412"),
  seedPurchase("PUR-1002", "Wilmar Africa Ltd (Frytol)", daysAgo(50), [{ product: "Frytol Cooking Oil 5L", qty: 40, cost: 100 }, { product: "Gino Rice 5kg", qty: 30, cost: 85 }], 6550, "WIL-9710"),
];

const seedExpense = (
  id: string, category: string, categoryBn: string, amount: number, d: Date, paidFrom: string, note: string,
  type: "operational" | "non-operational"
): Expense => ({ id, category, categoryBn, amount, date: fmtSeedDate(d), createdAt: d.toISOString(), paidFrom, note, type });

// Salaries are paid on the 28th: the two most recent paydays are on record.
const seedPaydayPassed = seedToday.getDate() >= 28;
const initialExpenses: Expense[] = [
  // This month
  seedExpense("EXP-1", "Salary", "Akatua / Salary", 4800, dayOfMonth(seedPaydayPassed ? 0 : 2, 28), "Cash Drawer", "Staff salary", "operational"),
  seedExpense("EXP-2", "Shop Rent", "Ofie Ka / Rent", 2500, dayOfMonth(0, 1, 11), "MTN MoMo", "Monthly shop rent - Osu Oxford St", "operational"),
  seedExpense("EXP-3", "Electricity", "Anyinam Ahooden / ECG", 550, dayOfMonth(0, 3), "MTN MoMo", "ECG prepaid meter recharge", "operational"),
  seedExpense("EXP-4", "Transport", "Akwantuo / Transport", 220, dayOfMonth(0, 4), "Cash Drawer", "Dispatch rider fuel & logistics", "operational"),
  seedExpense("EXP-5", "Marketing", "Dawubɔ / Marketing", 350, dayOfMonth(0, 5), "MTN MoMo", "Instagram & WhatsApp local promo", "operational"),
  seedExpense("EXP-6", "School Fees", "Sukuu Ka / School Fees", 1200, dayOfMonth(0, 3, 15), "MTN MoMo", "Children school fees", "non-operational"),
  seedExpense("EXP-7", "Family Support", "Abusua Mmoa / Family Support", 400, dayOfMonth(0, 6, 17), "Cash Drawer", "Family medical & home support", "non-operational"),
  // Last month
  seedExpense("EXP-8", "Salary", "Akatua / Salary", 4800, dayOfMonth(1, 28), "Cash Drawer", "Staff salary", "operational"),
  seedExpense("EXP-9", "Shop Rent", "Ofie Ka / Rent", 2500, dayOfMonth(1, 1, 11), "MTN MoMo", "Monthly shop rent - Osu Oxford St", "operational"),
  seedExpense("EXP-10", "Electricity", "Anyinam Ahooden / ECG", 520, dayOfMonth(1, 4), "MTN MoMo", "ECG prepaid meter recharge", "operational"),
  seedExpense("EXP-11", "Transport", "Akwantuo / Transport", 260, dayOfMonth(1, 9), "Cash Drawer", "Dispatch rider fuel", "operational"),
  seedExpense("EXP-12", "Maintenance", "Nsiesie / Maintenance", 120, dayOfMonth(1, 14), "Cash Drawer", "Store lighting & shelf fixing", "operational"),
  seedExpense("EXP-13", "Personal Withdrawal", "Sika a Woyii", 900, dayOfMonth(1, 12, 18), "Cash Drawer", "Owner took cash from the till", "non-operational"),
  seedExpense("EXP-14", "Donations & Gifts", "Akyɛdeɛ & Mmoa", 250, dayOfMonth(1, 20, 16), "Cash Drawer", "Funeral donation", "non-operational"),
];
/** The demo first shipped with exactly these bills (used to recognise that untouched first demo). */
const FIRST_DEMO_EXPENSES = initialExpenses.length;
// The small costs of each trading day (the trip to the market, lunch…) for the
// same sixty days as the sales. From here on utils/demoTrading keeps adding them.
for (let d = 0; d < 60; d++) {
  const day = new Date(seedToday.getFullYear(), seedToday.getMonth(), seedToday.getDate() - d);
  runningCosts(day)
    .filter(c => c.at <= Date.now())
    .forEach(c => initialExpenses.push(seedExpense(demoCostId(c), c.category, c.categoryBn, c.amount, new Date(c.at), c.paidFrom, c.note, "operational")));
}

const initialAccounts: CashAccount[] = [
  { id: "cash", name: "Cash Drawer", nameBn: "Sika Pɔtee (Cash)", balance: 4850, color: "#16A34A", bg: "#F0FDF4", in: 3420, out: 1100 },
  { id: "bkash", name: "MTN MoMo", nameBn: "MTN MoMo", balance: 8420, color: "#EAB308", bg: "#FEFCE8", in: 6100, out: 1800 },
  { id: "nagad", name: "Telecel Cash", nameBn: "Telecel Cash", balance: 3150, color: "#E11D48", bg: "#FFF1F2", in: 2200, out: 650 },
  { id: "rocket", name: "AT Money", nameBn: "AT Money", balance: 1200, color: "#0284C7", bg: "#F0F9FF", in: 950, out: 200 },
  { id: "bank", name: "Ecobank Ghana", nameBn: "Ecobank Ghana", balance: 24500, color: "#1E3A8A", bg: "#EFF6FF", in: 12000, out: 4500 },
];

const initialTransactions: CashTransaction[] = [
  { id: "TX-1", type: "in", desc: "Sale Collection — Kwame Mensah", descBn: "Tɔn Nnoɔma — Kwame Mensah", account: "Cash", amount: 285, time: "Today 6:32 PM" },
  { id: "TX-2", type: "in", desc: "MoMo Sale Collection — Abena Osei", descBn: "MTN MoMo Akatua", account: "MTN MoMo", amount: 185, time: "Today 5:48 PM" },
  { id: "TX-3", type: "out", desc: "Stock Purchase — Wilmar Africa", descBn: "Tɔ Nnoɔma — Wilmar", account: "Cash", amount: 1200, time: "Today 2:15 PM" },
  { id: "TX-4", type: "transfer", desc: "Cash Drawer to MTN MoMo Deposit", descBn: "Sika Firi Drawer Kɔ MoMo", account: "Cash → MTN MoMo", amount: 800, time: "Today 11:00 AM" },
  { id: "TX-5", type: "in", desc: "Customer Credit Settled — Ama Serwaa", descBn: "Aka Tua — Ama Serwaa", account: "MTN MoMo", amount: 350, time: "Yesterday" },
  { id: "TX-6", type: "out", desc: "Store ECG Electricity Recharge", descBn: "ECG Anyinam Ahooden", account: "MTN MoMo", amount: 250, time: "Dec 5" },
];

const initialEmployees: Employee[] = [
  { id: 1, name: "Kwesi Appiah", nameBn: "Kwesi Appiah", role: "Store Manager", roleBn: "Panyin / Manager", phone: "024 400 1122", salary: 2200, salesThisMonth: 18500, joined: "Jan 2023", avatar: "KA", status: "active", lastPaid: "Dec 1, 2024" },
  { id: 2, name: "Abena Darko", nameBn: "Abena Darko", role: "Chief Cashier", roleBn: "Sika Sohwɛfoɔ", phone: "055 330 2211", salary: 1400, salesThisMonth: 14200, joined: "Mar 2023", avatar: "AD", status: "active", lastPaid: "Dec 1, 2024" },
  { id: 3, name: "Kojo Antwi", nameBn: "Kojo Antwi", role: "Sales Associate", roleBn: "Tɔnfoɔ / Sales", phone: "020 889 3344", salary: 1200, salesThisMonth: 9800, joined: "Aug 2023", avatar: "KA", status: "active", lastPaid: "Dec 1, 2024" },
  { id: 4, name: "Akwasi Mensah", nameBn: "Akwasi Mensah", role: "Inventory & Dispatch", roleBn: "Akorae Sohwɛfoɔ", phone: "024 771 9900", salary: 1100, salesThisMonth: 0, joined: "Nov 2023", avatar: "AM", status: "active", lastPaid: "Dec 1, 2024" },
];

const initialNotifications: NotificationItem[] = [
  { id: 1, type: "alert", title: "Low Stock Alert", titleBn: "Nneɛma a Aka Wɔ Fom", body: "Annapurna Salt 1kg has only 3 units left. Restock now.", bodyBn: "Annapurna Nkyene 1kg aka 3 pɛ. Tɔ bi bio.", time: "2 min ago", read: false, color: "bg-em-50 text-ink", badge: "bg-em-100 text-ink" },
  { id: 2, type: "sale", title: "Sale Completed", titleBn: "Wɔatɔ Nnoɔma Awie", body: "Latest sale completed for Kwame Mensah — ₵ 285.00", bodyBn: "Tɔn foforɔ awie ma Kwame Mensah — ₵ 285.00", time: "15 min ago", read: false, color: "bg-em-50 text-ink", badge: "bg-em-100 text-ink" },
  { id: 3, type: "due", title: "Credit Overdue Reminder", titleBn: "Aka / Bosea Kɔkɔbɔ", body: "Abena Osei has ₵ 1,200.00 overdue since Nov 28.", bodyBn: "Abena Osei de ₵ 1,200.00 firi Nov 28.", time: "1 hour ago", read: false, color: "bg-em-50 text-ink", badge: "bg-em-100 text-ink" },
  { id: 4, type: "stock", title: "Low Stock Warning", titleBn: "Akorae Kɔkɔbɔ", body: "Ideal Milk 160g — 8 tins left (min: 20)", bodyBn: "Ideal Nufusuo — aka 8 (min: 20)", time: "2 hours ago", read: true, color: "bg-em-50 text-ink", badge: "bg-em-100 text-ink" },
  { id: 5, type: "supplier", title: "Supplier Payment Due", titleBn: "Agorɔfoɔ Akatua", body: "Wilmar Africa payment of ₵ 2,140.00 is due on Dec 20.", bodyBn: "Wilmar Africa akatua ₵ 2,140.00 bɛba Dec 20.", time: "3 hours ago", read: true, color: "bg-nv-50 text-ink", badge: "bg-nv-100 text-ink" },
];

/**
 * Sixty days of realistic demo sales ending today: about ten sales a day, some
 * haggled prices, small discounts at the till, free extras on potatoes, and a
 * Frytol cost rise (₵100 → ₵110) halfway through.
 */
function buildSeedSales(): Sale[] {
  const rand = seededRandom(20261111);
  const methods: Sale["paymentMethod"][] = ["cash", "cash", "cash", "cash", "bkash", "bkash", "bkash", "nagad", "card", "due"];
  const list: Sale[] = [];
  let invoice = 1001;
  for (let d = 59; d >= 0; d--) {
    const count = 9 + Math.floor(rand() * 5); // 9–13 sales a day, spread over 8am–8pm
    for (let k = 0; k < count; k++) {
      const minutes = Math.floor(((8 * 60) + (k * 12 * 60) / count) + rand() * ((12 * 60) / count - 5));
      const when = new Date(seedToday.getTime() - d * SEED_DAY + minutes * 60 * 1000);
      if (when.getTime() > Date.now()) continue;
      const items: SaleItem[] = [];
      const lines = 1 + Math.floor(rand() * 3);
      for (let l = 0; l < lines; l++) {
        const p = initialProducts[Math.floor(rand() * initialProducts.length)];
        if (items.some(i => i.productId === p.id)) continue;
        const qty = 1 + Math.floor(rand() * 3);
        const haggled = rand() < 0.12;
        const price = haggled ? Math.max(p.buyPrice + 0.5, p.sellPrice - (1 + Math.floor(rand() * 2))) : p.sellPrice;
        const cost = p.id === 1 && d > 10 ? 100 : p.buyPrice;
        const freeQty = (p.id === 13 && rand() < 0.5) || rand() < 0.04 ? 1 : 0;
        items.push({
          productId: p.id,
          name: cleanProductName(p.name),
          nameBn: cleanProductNameBn(p.nameBn),
          qty,
          price,
          originalPrice: p.sellPrice,
          buyPrice: cost,
          discount: Math.max(0, (p.sellPrice - price) * qty),
          freeQty: freeQty || undefined,
          freeItemValue: freeQty ? p.sellPrice : undefined,
        });
      }
      if (items.length === 0) continue;
      const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
      const checkout = rand() < 0.22 ? Math.min(Math.floor(subtotal * 0.08), 1 + Math.floor(rand() * 5)) : 0;
      const grandTotal = subtotal - checkout;
      const method = methods[Math.floor(rand() * methods.length)];
      const named = method === "due" || rand() < 0.4;
      const c = initialCustomers[Math.floor(rand() * initialCustomers.length)];
      const nonCash = items.reduce((sum, i) => sum + (i.freeQty || 0) * (i.freeItemValue || 0), 0);
      list.push({
        id: `sale-${invoice}`,
        invoiceNo: `INV-${invoice}`,
        customer: named ? c.name : "Walk-in Customer",
        customerPhone: named ? c.phone : undefined,
        items,
        subtotal,
        discount: checkout,
        cashDiscount: checkout,
        nonCashDiscount: nonCash,
        priceReduction: items.reduce((sum, i) => sum + i.discount, 0),
        vat: 0,
        grandTotal,
        paid: method === "due" ? 0 : grandTotal,
        due: method === "due" ? grandTotal : 0,
        paymentMethod: method,
        cashGiven: method === "cash" ? Math.ceil(grandTotal / 10) * 10 : undefined,
        change: method === "cash" ? Math.ceil(grandTotal / 10) * 10 - grandTotal : undefined,
        date: fmtSeedDate(when),
        time: fmtSeedTime(when),
        createdAt: when.toISOString(),
        orderType: "retail",
        status: method === "due" ? "due" : "completed",
        cogs: items.reduce((sum, i) => sum + (i.buyPrice || 0) * (i.qty + (i.freeQty || 0)), 0),
        costMissing: 0,
      });
      invoice++;
    }
  }
  return list.reverse(); // newest first, like completeSale prepends
}

const initialSales: Sale[] = buildSeedSales();

// Customers who bought on credit have paid most of it back since. Those
// collections belong to the demo's history, so cash from customers ties up with
// sales less what is still owed.
const initialLedger: LedgerEntry[] = initialCustomers.flatMap((c, i) => {
  const onCredit = initialSales.filter(s => s.due > 0 && s.customer === c.name).reduce((sum, s) => sum + s.due, 0);
  const collected = Math.round((onCredit - c.due) * 100) / 100;
  if (!(collected > 0)) return [];
  return [
    {
      id: `LG-SEED-${c.id}`,
      kind: "due_collected" as const,
      amount: collected,
      at: daysAgo(2 + i * 3, 16).toISOString(),
      accountId: i % 2 === 0 ? "cash" : "bkash",
      ref: String(c.id),
      party: c.name,
      note: "Due collected",
    },
  ];
});

/** True when nothing has been saved on this device yet: the app starts on its demo data. */
const isFreshStart = () => {
  try {
    return shopStore.getItem("dukan_sales") === null && shopStore.getItem("dukan_accounts") === null;
  } catch {
    return true;
  }
};

// The demo's cash has to be what its own history leaves behind: the money held
// before the first seeded day, plus everything received since, less everything
// paid. The bank account takes up the difference, so the cash flow statement
// starts from a sensible figure instead of a negative one.
const SEED_OPENING_CASH = 6500;
{
  const received = initialSales.reduce((sum, s) => sum + s.paid, 0) + initialLedger.reduce((sum, e) => sum + e.amount, 0);
  const paidOut = initialPurchases.reduce((sum, p) => sum + p.paid, 0) + initialExpenses.reduce((sum, e) => sum + e.amount, 0);
  const bank = initialAccounts.find(a => a.id === "bank");
  const others = initialAccounts.filter(a => a.id !== "bank").reduce((sum, a) => sum + a.balance, 0);
  if (bank) bank.balance = Math.max(0, Math.round(SEED_OPENING_CASH + received - paidOut - others));
}

/** Books for the demo data: opened just before its first seeded record. */
const initialBooks = (): BooksMeta => ({
  openingCapital: computeOpeningCapital({
    sales: initialSales,
    expenses: initialExpenses,
    purchases: initialPurchases,
    products: initialProducts,
    customers: initialCustomers,
    suppliers: initialSuppliers,
    accounts: initialAccounts,
    ledger: initialLedger,
    fixedAssets: [],
  }),
  openedAt: daysAgo(62, 0).toISOString(),
});

// ---------- Restaurant seed ----------
const initialMenuItems: MenuItem[] = [
  { id: 1, name: "Jollof Rice & Chicken", category: "Mains", price: 60, emoji: "🍛", available: true, recipe: [{ productId: 8, qty: 0.04 }, { productId: 1, qty: 0.01 }] },
  { id: 2, name: "Waakye Special", category: "Mains", price: 45, emoji: "🍲", available: true, recipe: [{ productId: 8, qty: 0.03 }, { productId: 9, qty: 0.05 }, { productId: 12, qty: 0.25 }] },
  { id: 3, name: "Fried Rice", category: "Mains", price: 55, emoji: "🍳", available: true, recipe: [{ productId: 8, qty: 0.04 }, { productId: 1, qty: 0.015 }] },
  { id: 4, name: "Banku & Tilapia", category: "Mains", price: 85, emoji: "🐟", available: true, recipe: [] },
  { id: 5, name: "Kelewele", category: "Sides", price: 20, emoji: "🍌", available: true, recipe: [{ productId: 1, qty: 0.02 }] },
  { id: 6, name: "Sobolo", category: "Drinks", price: 10, emoji: "🥤", available: true, recipe: [] },
  { id: 7, name: "Voltic Water 1.5L", category: "Drinks", price: 10, emoji: "💧", available: true, recipe: [{ productId: 11, qty: 1 }] },
  { id: 8, name: "Hot Milo", category: "Drinks", price: 15, emoji: "☕", available: true, recipe: [{ productId: 5, qty: 0.1 }, { productId: 3, qty: 0.25 }] },
];

const initialSettings: ShopSettings = {
  shopName: "Kofi Provisions & Retail Mart",
  shopNameBn: "Kofi Nsɛm Supermarket",
  ownerName: "Kofi Boateng",
  businessType: "Supermarket & Provisions / Nnoɔma Fie",
  phone: "+233 24 412 3456",
  address: "Plot 14, Oxford Street, Osu, Accra, Ghana",
  currency: "₵",
  taxRate: 0,
  autoPrint: true,
  soundEnabled: true,
  smsReminderTemplate: "Dear [Name], friendly reminder that your outstanding balance at Kofi Provisions is ₵[Amount]. Kindly settle via MTN MoMo to 0244123456. Medaase (Thank you)!",
  branch: "Accra Central (Osu)",
  cashDiscountMonthlyThreshold: 1000,
  nonCashDiscountMonthlyThreshold: 500,
  nonOpExpenseMonthlyThreshold: 2000,
};

const initialVgoContributions: VGOContribution[] = [
  { id: "VGO-1092", contributor: "Kwame Mensah", contributorType: "customer", action: "Purchased weekly grocery bundle", actionBn: "Wɔatɔ dapɛn nnoɔma nkyɛmu", category: "transaction", impactUnits: 120, vgoRewarded: 24, proofHash: "0x8f4c...91b2", timestamp: "10 mins ago", status: "verified" },
  { id: "VGO-1091", contributor: "Wilmar Africa Ltd", contributorType: "supplier", action: "100% On-Time Supply Delivery", actionBn: "Wɔde nnoɔma bae pɛpɛɛpɛ wɔ berɛ mu", category: "logistics", impactUnits: 350, vgoRewarded: 70, proofHash: "0x3e1a...44f0", timestamp: "45 mins ago", status: "minted" },
  { id: "VGO-1090", contributor: "Abena Darko", contributorType: "employee", action: "Fast Checkout & Customer Delight", actionBn: "Ntɛmntɛm dwumadie & anigyeɛ", category: "loyalty", impactUnits: 95, vgoRewarded: 19, proofHash: "0x11bb...cc29", timestamp: "2 hours ago", status: "verified" },
  { id: "VGO-1089", contributor: "Kofi Boateng", contributorType: "customer", action: "Store Referral (Referred 2 Neighbors)", actionBn: "Ɔfrɛɛ afipamfoɔ 2 baa dukan mu", category: "collaboration", impactUnits: 250, vgoRewarded: 50, proofHash: "0x4a99...fe12", timestamp: "Yesterday", status: "shared" },
  { id: "VGO-1088", contributor: "Unilever Ghana PLC", contributorType: "supplier", action: "Direct Manufacturer Eco-Packaging", actionBn: "Mfididwuma kwan so nnoɔma ahyɛase", category: "governance", impactUnits: 180, vgoRewarded: 36, proofHash: "0x98dd...71ca", timestamp: "2 days ago", status: "minted" },
];

const initialVgoWallets: VGOWallet[] = [
  { id: "W-STORE", ownerName: "Kofi Provisions Treasury", ownerType: "store_treasury", balanceVGO: 48500, stakedVGO: 25000, totalEarned: 95000, reputationScore: 980, impactBadge: "Master Node" },
  { id: "W-01", ownerName: "Kwame Mensah", ownerType: "customer", balanceVGO: 1420, stakedVGO: 500, totalEarned: 3200, reputationScore: 890, impactBadge: "Diamond Patron" },
  { id: "W-02", ownerName: "Abena Osei", ownerType: "customer", balanceVGO: 860, stakedVGO: 200, totalEarned: 1900, reputationScore: 820, impactBadge: "Pioneer" },
  { id: "W-03", ownerName: "Wilmar Africa Ltd", ownerType: "supplier", balanceVGO: 12400, stakedVGO: 8000, totalEarned: 28000, reputationScore: 950, impactBadge: "Verified Partner" },
  { id: "W-04", ownerName: "Kwesi Appiah", ownerType: "employee", balanceVGO: 640, stakedVGO: 150, totalEarned: 1400, reputationScore: 860, impactBadge: "Star Contributor" },
];

const initialVgoPool: VGONetworkPool = {
  totalPoolVGO: 250000,
  distributedToday: 4250,
  activeNetworkNodes: 1420,
  communityDividendsRate: 4.8,
  networkVelocity: 8.4,
  lastDistributionTime: "Just now",
};

// Initial Data: 1. Marketing
const initialSmsCampaigns: SMSCampaign[] = [
  { id: "SMS-101", title: "Weekend Market Discount", titleBn: "Weekend Special Nkabuom", type: "promotional", recipientCount: 350, message: "Dear Customer, Enjoy 10% off all groceries this Saturday at Kofi Provisions, Osu! Free delivery on MoMo orders.", messageBn: "Mema wo akwaaba! Tɔ nnoɔma wɔ Kofi Provisions na nya 10% discount nnɛ Memeneda yi.", date: "Aug 22, 2026", status: "sent", cost: 35 },
  { id: "SMS-102", title: "Customer Credit Friendly Reminder", titleBn: "Aka / Bosea Nkaebɔ SMS", type: "due_reminder", recipientCount: 7, message: "Dear Customer, Friendly reminder of your pending balance at Kofi Provisions. Kindly settle via MTN MoMo to 0244123456. Medaase!", messageBn: "Yɛsrɛ wo, kae wo bosea a ɛda hɔ wɔ Kofi Provisions. Wubetumi atua wɔ MTN MoMo so. Medaase!", date: "Aug 24, 2026", status: "sent", cost: 1.5 },
  { id: "SMS-103", title: "Akwasidae Festive Promo", titleBn: "Akwasidae Afahyɛ Promo", type: "festival", recipientCount: 500, message: "Happy Celebrations from Kofi Provisions! Free delivery across Accra on all orders above ₵ 150.", messageBn: "Afahyɛ pa firi Kofi Provisions! Yɛde nnoɔma bɛbrɛ wo kwa sɛ wotɔ boro ₵ 150 a.", date: "Scheduled for next week", status: "scheduled", cost: 50 },
];

const initialMetaAdSync: MetaAdSync = {
  catalogSynced: true,
  syncedProductsCount: 12,
  pixelId: "META-PIXEL-GH-89410",
  pixelActive: true,
  adSpend: 340,
  conversions: 48,
};

// Initial Data: 2. Delivery Aggregator (Ghana Couriers)
const initialCourierParcels: CourierParcel[] = [
  { id: "PAR-901", trackingCode: "YNG-ACC-89211", courier: "steadfast", customerName: "Kwame Mensah", customerPhone: "024 412 3456", destination: "East Legon, Accra", invoiceNo: "INV-2026-001", codAmount: 285, deliveryFee: 20, status: "delivered", date: "Aug 24, 2026", codSettled: true },
  { id: "PAR-902", trackingCode: "BLT-EXP-44019", courier: "pathao", customerName: "Abena Osei", customerPhone: "055 892 1234", destination: "Adum, Kumasi", invoiceNo: "INV-2026-002", codAmount: 420, deliveryFee: 35, status: "in_transit", date: "Today, 11:30 AM", codSettled: false },
  { id: "PAR-903", trackingCode: "GLV-TEM-10928", courier: "redx", customerName: "Ama Serwaa", customerPhone: "024 331 9988", destination: "Community 1, Tema", invoiceNo: "INV-2026-003", codAmount: 195, deliveryFee: 25, status: "picked_up", date: "Today, 02:15 PM", codSettled: false },
  { id: "PAR-904", trackingCode: "SWF-TAK-55102", courier: "ecourier", customerName: "Efua Nyarko", customerPhone: "020 334 5511", destination: "Market Circle, Takoradi", invoiceNo: "INV-2026-004", codAmount: 560, deliveryFee: 45, status: "booked", date: "Today, 04:00 PM", codSettled: false },
];

// Initial Data: 3. Fintech, Banking & Loans (Ghanaian Financial Institutions)
const initialBankApplications: BankAccountApplication[] = [
  { id: "BNK-01", bankName: "Ecobank Ghana Merchant Account", bankLogo: "🏦", accountType: "current", accountNumber: "1441002948201", status: "active", nidNumber: "GHA-718294019-2", tradeLicense: "CS192842024/GRA-TIN", kycProgress: 100 },
  { id: "BNK-02", bankName: "MTN MoMo Enterprise Merchant", bankLogo: "📱", accountType: "merchant_wallet", accountNumber: "024 412 3456", status: "active", nidNumber: "GHA-718294019-2", tradeLicense: "CS192842024/GRA-TIN", kycProgress: 100 },
  { id: "BNK-03", bankName: "GCB Bank SME Commercial", bankLogo: "🏛️", accountType: "islamic_business", accountNumber: "20184910294", status: "approved", nidNumber: "GHA-718294019-2", tradeLicense: "CS192842024/GRA-TIN", kycProgress: 100 },
];

const initialLoanOffers: SMELoanOffer[] = [
  { id: "LOAN-ECO-01", bankPartner: "Ecobank SME Express Credit", eligibleAmount: 15000, interestRate: 18.0, tenureMonths: 12, monthlyEMI: 1475, status: "pre_approved", activeLoanAmount: 0, paidInstallments: 0, totalInstallments: 12 },
  { id: "LOAN-MOMO-02", bankPartner: "MTN MoMo Business Qwikee Loan", eligibleAmount: 7500, interestRate: 12.5, tenureMonths: 6, monthlyEMI: 1350, status: "pre_approved", activeLoanAmount: 0, paidInstallments: 0, totalInstallments: 6 },
  { id: "LOAN-GCB-03", bankPartner: "GCB Kudi Nkosuo Micro Loan", eligibleAmount: 25000, interestRate: 16.5, tenureMonths: 18, monthlyEMI: 1680, status: "pre_approved", activeLoanAmount: 0, paidInstallments: 0, totalInstallments: 18 },
];

const initialDigitalPayments: DigitalPaymentConfig = {
  banglaQRActive: true,
  merchantQrString: "00020101021226500010gh.gov.ghqr010102441234565204599953039365802GH5911Kofi Store6005Accra",
  bkashMerchantNumber: "024 412 3456",
  nagadMerchantNumber: "020 781 4567",
  paymentGatewayActive: true,
};

const initialPaymentLinks: PaymentLinkItem[] = [
  { id: "PLK-8801", customerName: "Kwame Mensah", amount: 285, linkUrl: "https://pay.haid.app/l/kofi-8801", purpose: "Grocery Home Delivery", createdDate: "Aug 24, 2026", status: "paid" },
  { id: "PLK-8802", customerName: "Abena Osei", amount: 420, linkUrl: "https://pay.haid.app/l/kofi-8802", purpose: "Monthly Provisions Order", createdDate: "Today, 10:15 AM", status: "pending" },
  { id: "PLK-8803", customerName: "Ama Serwaa", amount: 195, linkUrl: "https://pay.haid.app/l/kofi-8803", purpose: "Credit Settlement via MoMo", createdDate: "Today, 01:40 PM", status: "pending" },
];

// Initial Data: 4. Reselling Products
const initialResellProducts: ResellProduct[] = [
  { id: "RSL-01", name: "T500 Ultra Smartwatch Series 8", nameBn: "T500 Ultra Dɔnhwere", category: "Electronics", wholesalePrice: 95, suggestedRetailPrice: 150, stock: 120, image: "⌚", supplier: "Global Tech Imports", rating: 4.8, isAddedToStore: true, mySellingPrice: 140, myProfit: 45 },
  { id: "RSL-02", name: "Kemei KM-6330 3-in-1 Grooming Trimmer", nameBn: "Kemei 3-in-1 Yi Ti Trimmer", category: "Electronics", wholesalePrice: 85, suggestedRetailPrice: 140, stock: 85, image: "🪒", supplier: "Apex Electronics Ghana", rating: 4.7, isAddedToStore: true, mySellingPrice: 130, myProfit: 45 },
  { id: "RSL-03", name: "Pure Unrefined Organic Shea Butter 1kg", nameBn: "Nkuto Pa Kɛseɛ 1kg", category: "Personal Care", wholesalePrice: 40, suggestedRetailPrice: 65, stock: 60, image: "🫙", supplier: "Northern Ghana Shea Hub", rating: 4.9, isAddedToStore: true, mySellingPrice: 60, myProfit: 20 },
  { id: "RSL-04", name: "Royal Aroma Fragrant Jasmine Rice 5kg", nameBn: "Royal Aroma Ɛmo 5kg", category: "Grocery", wholesalePrice: 85, suggestedRetailPrice: 110, stock: 45, image: "🌾", supplier: "Tema Grains & Commodities", rating: 4.8, isAddedToStore: false },
  { id: "RSL-05", name: "Pro Wireless Noise Cancelling Earbuds", nameBn: "Wireless Bluetooth Earbuds", category: "Electronics", wholesalePrice: 65, suggestedRetailPrice: 115, stock: 140, image: "🎧", supplier: "SoundMax Ghana", rating: 4.6, isAddedToStore: false },
  { id: "RSL-06", name: "Authentic Kente Print Smock / Fabric", nameBn: "Kente Ntoma Fɛfɛɛfɛ", category: "Fashion", wholesalePrice: 180, suggestedRetailPrice: 280, stock: 90, image: "👘", supplier: "Bonwire Kente Weavers", rating: 4.9, isAddedToStore: false },
];

// Initial Data: 5. No-Code Website Storefront
const initialStorefrontConfig: StorefrontConfig = {
  subdomain: "kofiprovisions",
  customDomain: "kofimart.com.gh",
  heroHeadline: "Kofi Provisions — Accra's Trusted Daily Groceries & Essentials",
  heroHeadlineBn: "Kofi Provisions — Wo Fi Ne Wo Nnoɔma Fie Pa",
  heroSubheadline: "Fast delivery across Accra, Tema & Kumasi. Best quality and fresh staples guaranteed.",
  heroSubheadlineBn: "Ntɛmntɛm kɔmafoɔ wɔ Accra, Tema ne Kumasi. Nnoɔma papa pa ara.",
  themeColor: "#16A34A",
  bannerImage: "🛒",
  logo: "KP",
  announcementText: "⚡ Free Express Delivery on all orders above ₵ 150! Pay via MTN MoMo or Cash on Delivery.",
  announcementTextBn: "⚡ Nnoɔma a wotɔ boro ₵ 150 no, yɛde brɛ wo kwa! Tua wɔ MTN MoMo anaa Cash so.",
  showWhatsAppButton: true,
  whatsAppNumber: "+233 24 412 3456",
  allowCOD: true,
  showReviews: true,
  featuredProductIds: [1, 2, 3, 4],
  published: true,
};

// Initial Data: 6. Monitoring & Alerts
const RULES_LAST_RAN = ["Today, 09:15 AM", "Yesterday", "3 days ago", "Yesterday, 10:00 PM"];
const initialMonitoringRules: MonitoringRule[] = MONITORING_RULES.map((rule, i) => ({ ...rule, lastTriggered: RULES_LAST_RAN[i] }));

const initialBusinessAlerts: BusinessAlert[] = [
  { id: "ALT-01", ruleType: "low_stock", title: "Low Stock Alert: Ideal Milk 160g", titleBn: "Akorae Fom: Ideal Nufusuo", message: "Only 8 tins remaining in inventory. Please restock immediately.", messageBn: "Ideal Nufusuo aka 8 pɛ wɔ akorae. Tɔ bi bio ntɛm.", severity: "warning", time: "2 hours ago", resolved: false },
  { id: "ALT-02", ruleType: "high_due", title: "High Due Warning: Abena Osei (₵ 1,200)", titleBn: "Aka Kɛseɛ: Abena Osei (₵ 1,200)", message: "Credit overdue for more than 35 days. Send automated MoMo reminder.", messageBn: "Bosea a akyɛ boro nna 35. Mane MoMo nkaebɔ.", severity: "critical", time: "5 hours ago", resolved: false },
  { id: "ALT-03", ruleType: "daily_profit_sms", title: "Daily Sales Summary Dispatched", titleBn: "Da Biara Tɔn Nnoɔma Amanneɛbɔ", message: "Today's Net Profit summary SMS successfully delivered to Owner phone.", messageBn: "Ɛnnɛ mfasoɔ ho amanneɛbɔ akɔ wura no fon so.", severity: "info", time: "Yesterday", resolved: true },
];

/** v6: demo data dated relative to today + restaurant */
const DEMO_VERSION = "ghana_v6";

/** What is saved for a shop that starts with the demo, under a name of its own. */
export const demoStart = (profile: ShopProfile): Record<string, string> => ({
  dukan_loc_version: DEMO_VERSION,
  dukan_settings: JSON.stringify({ ...initialSettings, ...profile, shopNameBn: profile.shopName }),
});

function loadStored<T>(key: string, fallback: T): T {
  try {
    const saved = shopStore.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Something this phone remembers by itself, whichever shop is open. */
const readPhone = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const writePhone = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* not remembered */
  }
};

/** Started empty, or filled from a backup or another phone: no demo records belong in it. */
const isOwnShop = () => shopStore.getItem("dukan_own") === "1";

/** Older versions could give two records of one tap the same id. Each gets its own. */
function ownIds<T extends { id: string | number }>(list: T[]): T[] {
  const seen = new Set<string | number>();
  return list.map(r => {
    if (!seen.has(r.id)) {
      seen.add(r.id);
      return r;
    }
    return { ...r, id: typeof r.id === "number" ? newId() : `${r.id}-${newId()}` };
  });
}

/**
 * Older sales have no booked cost. Book it once: each line's recorded buying
 * price, else the product's buying price today. After this the cost of a sale
 * never moves when product prices change, so past profit stays put.
 */
function stampSaleCosts(list: Sale[], products: Product[]): Sale[] {
  return list.map(sale => {
    if (typeof sale.cogs === "number") return sale;
    let cogs = 0;
    let costMissing = 0;
    sale.items.forEach(i => {
      const known = i.buyPrice ?? (i.menuItemId === undefined ? products.find(p => itemMatchesProduct(i, p))?.buyPrice : undefined);
      if (known === undefined || known === null) costMissing++;
      else cogs += known * ((i.qty || 0) + (i.freeQty || 0));
    });
    return { ...sale, cogs, costMissing };
  });
}

/**
 * The first demo data held account balances its own sales could not explain, so
 * a cash flow statement could not be drawn from it. If that demo is still
 * exactly as it was installed (nothing sold, bought, paid or edited since), it
 * is replaced by the current demo, whose history adds up. Anything the owner
 * has changed is left alone: those books simply open today.
 */
function refreshUntouchedDemo() {
  try {
    if (shopStore.getItem("dukan_books") !== null || shopStore.getItem("dukan_ledger") !== null) return;
    const read = <T,>(key: string): T | null => {
      const raw = shopStore.getItem(key);
      return raw ? (JSON.parse(raw) as T) : null;
    };
    const accounts = read<CashAccount[]>("dukan_accounts");
    const sales = read<Sale[]>("dukan_sales");
    if (!accounts || !sales) return;
    const firstBalances: Record<string, number> = { cash: 4850, bkash: 8420, nagad: 3150, rocket: 1200, bank: 24500 };
    const same = <T extends { id: number }>(stored: T[] | null, seed: T[], field: (x: T) => number) =>
      !stored || (stored.length === seed.length && stored.every(x => seed.some(y => y.id === x.id && field(y) === field(x))));
    const expenses = read<Expense[]>("dukan_expenses");
    const purchases = read<Purchase[]>("dukan_purchases");
    const untouched =
      accounts.length === 5 &&
      accounts.every(a => firstBalances[a.id] === a.balance) &&
      sales.every(x => /^sale-\d{4}$/.test(x.id)) &&
      (!expenses || (expenses.length === FIRST_DEMO_EXPENSES && expenses.every(e => /^EXP-\d{1,2}$/.test(e.id)))) &&
      (!purchases || (purchases.length === initialPurchases.length && purchases.every(x => /^PUR-100\d$/.test(x.id)))) &&
      same(read<Customer[]>("dukan_customers"), initialCustomers, c => c.due) &&
      same(read<Supplier[]>("dukan_suppliers"), initialSuppliers, x => x.due) &&
      same(read<Product[]>("dukan_products"), initialProducts, x => x.stock * 1000 + x.buyPrice);
    if (!untouched) return;
    ["dukan_products", "dukan_sales", "dukan_customers", "dukan_suppliers", "dukan_purchases", "dukan_expenses", "dukan_accounts", "dukan_fixed_assets"].forEach(k =>
      shopStore.removeItem(k)
    );
  } catch {
    /* leave the stored data as it is */
  }
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLang] = useState<"en" | "bn">(() => (readPhone("haid-lang") === "bn" ? "bn" : "en"));
  useEffect(() => writePhone("haid-lang", lang), [lang]);

  /** This shop's place on the phone. It stays the same here when another shop is opened. */
  const [shopId] = useState(openShopId);
  const [store] = useState(() => recordsOf(shopId));
  /** The records as they are saved on the phone. */
  const [onPhone] = useState(() => savedRecords(store));

  // Migration for Ghana localization
  if (typeof window !== "undefined" && !isOwnShop()) {
    try {
      if (shopStore.getItem("dukan_loc_version") !== DEMO_VERSION) {
        shopStore.setItem("dukan_loc_version", DEMO_VERSION);
        shopStore.removeItem("dukan_products");
        shopStore.removeItem("dukan_sales");
        shopStore.removeItem("dukan_customers");
        shopStore.removeItem("dukan_suppliers");
        shopStore.removeItem("dukan_purchases");
        shopStore.removeItem("dukan_expenses");
        shopStore.removeItem("dukan_accounts");
        shopStore.removeItem("dukan_transactions");
        shopStore.removeItem("dukan_employees");
        shopStore.removeItem("dukan_notifications");
        shopStore.removeItem("dukan_settings");
        shopStore.removeItem("dukan_courier_parcels");
        shopStore.removeItem("dukan_bank_apps");
        shopStore.removeItem("dukan_loan_offers");
        shopStore.removeItem("dukan_digital_payments");
        shopStore.removeItem("dukan_payment_links");
        shopStore.removeItem("dukan_storefront");
        shopStore.removeItem("dukan_resell_products");
        shopStore.removeItem("dukan_monitoring_rules");
        shopStore.removeItem("dukan_business_alerts");
        shopStore.removeItem("dukan_menu_items");
        shopStore.removeItem("dukan_tables");
        shopStore.removeItem("dukan_restaurant_orders");
        shopStore.removeItem("dukan_kitchen_tickets");
        shopStore.removeItem("dukan_alert_log");
        shopStore.removeItem("dukan_ledger");
        shopStore.removeItem("dukan_fixed_assets");
        shopStore.removeItem("dukan_books");
        shopStore.removeItem("dukan_vat_payments");
      }
    } catch {}
    refreshUntouchedDemo();
  }

  // A shop that was started empty, or came from a backup or another phone, never falls back on the demo
  const [ownShop, setOwnShop] = useState(isOwnShop);
  const [blank] = useState(() => (ownShop ? emptyRecords({ shopName: "", ownerName: "", phone: "" }) : null));
  const loadSaved = <T,>(name: RecordName, otherwise: T): T => (onPhone.open(name) as T | undefined) ?? otherwise;
  /** What was saved, else the demo's (or nothing, in the owner's own shop). */
  const load = <T,>(name: RecordName, demo: T): T => loadSaved(name, blank ? (blank[name] as T) : demo);

  const [products, setProducts] = useState<Product[]>(() => {
    const list = load("products", initialProducts);
    if (blank || list === initialProducts) return list;
    // Older demo shops: short, understandable names, and the potatoes that were added later
    const clean = list.map(p => ({ ...p, name: cleanProductName(p.name), nameBn: cleanProductNameBn(p.nameBn) }));
    if (!clean.some(p => p.sku === "VEG-013" || p.name.toLowerCase().includes("potato"))) clean.unshift(initialProducts[0]);
    return clean;
  });
  const [batches, setBatches] = useState<Batch[]>(() => load("batches", []));

  const [sales, setSales] = useState<Sale[]>(() => stampSaleCosts(load("sales", initialSales), products));

  const [lastSaleIncome, setLastSaleIncome] = useState<number | null>(null);

  const [customers, setCustomers] = useState<Customer[]>(() => load("customers", initialCustomers));
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => load("suppliers", initialSuppliers));
  const [purchases, setPurchases] = useState<Purchase[]>(() => load("purchases", initialPurchases));
  const [expenses, setExpenses] = useState<Expense[]>(() => load("expenses", initialExpenses));
  const [accounts, setAccounts] = useState<CashAccount[]>(() => load("accounts", initialAccounts));
  const [transactions, setTransactions] = useState<CashTransaction[]>(() => ownIds(load("transactions", initialTransactions)));
  const [drawerCounts, setDrawerCounts] = useState<DrawerCount[]>(() => load("drawerCounts", []));
  const [employees, setEmployees] = useState<Employee[]>(() => load("employees", initialEmployees));
  const [messagesRead, setMessagesRead] = useState<string[]>(() => load("messagesRead", []));
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => ownIds(load("notifications", initialNotifications)));
  const [settings, setSettings] = useState<ShopSettings>(() => load("settings", initialSettings));

  const [currentInvoice, setCurrentInvoice] = useState<Sale | null>(() => sales[0] || null);

  // Books: the dated list of money that is not a sale, purchase or expense, plus equipment
  const [ledger, setLedger] = useState<LedgerEntry[]>(
    () => loadSaved<LedgerEntry[] | null>("ledger", null) ?? (!blank && isFreshStart() ? initialLedger : [])
  );
  const [fixedAssets, setFixedAssets] = useState<FixedAsset[]>(() => load("fixedAssets", []));
  const [vatPayments, setVatPayments] = useState<Record<string, VatPayment>>(() => load("vatPayments", {}));
  // Opened once: the capital figure that makes Assets = Liabilities + Capital on that day.
  // Fresh demo data opens where its history starts. Records kept before the books existed
  // open today: their cash history is not complete, so cash flow is only counted from now on.
  const [books, setBooks] = useState<BooksMeta>(() => {
    const stored = loadSaved<BooksMeta | null>("books", null);
    if (stored) return stored;
    if (!blank && isFreshStart()) return initialBooks();
    return {
      openingCapital: computeOpeningCapital({ sales, expenses, purchases, products, customers, suppliers, accounts, ledger, fixedAssets }),
      openedAt: new Date().toISOString(),
    };
  });

  // Restaurant
  const [menuItems, setMenuItems] = useState<MenuItem[]>(() => load("menuItems", initialMenuItems));
  const [restaurantTables, setRestaurantTables] = useState<RestaurantTable[]>(() => load("restaurantTables", buildTables(8)));
  const [restaurantOrders, setRestaurantOrders] = useState<RestaurantOrder[]>(() => load("restaurantOrders", []));
  const [kitchenTickets, setKitchenTickets] = useState<KitchenTicket[]>(() => load("kitchenTickets", []));

  // Which month each threshold alert already fired in ({ "cashDiscount:reached": "2026-11" }),
  // so an alert is raised once per month instead of on every sale.
  const [alertLog, setAlertLog] = useState<Record<string, string>>(() => load("alertLog", {}));
  const [limitAlert, setLimitAlert] = useState<LimitAlert | null>(null);
  const [shortPay, setShortPay] = useState<ShortPay | null>(null);
  const [jobs, setJobs] = useState<Job[]>(() => load("jobs", []));
  const [farmCrops, setFarmCrops] = useState<FarmCrop[]>(() => load("farmCrops", []));
  const alertLogRef = useRef(alertLog);
  alertLogRef.current = alertLog;

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [quickModal, setQuickModal] = useState<string | null>(null);

  const [vgoContributions, setVgoContributions] = useState<VGOContribution[]>(() => load("vgoContributions", initialVgoContributions));
  const [vgoWallets, setVgoWallets] = useState<VGOWallet[]>(() => load("vgoWallets", initialVgoWallets));
  const [vgoPool, setVgoPool] = useState<VGONetworkPool>(() => load("vgoPool", initialVgoPool));

  // 1. Marketing State
  const [smsCampaigns, setSmsCampaigns] = useState<SMSCampaign[]>(() => load("smsCampaigns", initialSmsCampaigns));
  const [smsBalance, setSmsBalance] = useState<number>(() => load("smsBalance", 420));
  const [metaAdSync, setMetaAdSync] = useState<MetaAdSync>(() => load("metaAdSync", initialMetaAdSync));

  // 2. Delivery Aggregator State
  const [courierParcels, setCourierParcels] = useState<CourierParcel[]>(() => load("courierParcels", initialCourierParcels));

  // 3. Fintech, Banking & Loans State
  const [bankApplications, setBankApplications] = useState<BankAccountApplication[]>(() => load("bankApplications", initialBankApplications));
  const [smeLoanOffers, setSmeLoanOffers] = useState<SMELoanOffer[]>(() => {
    // A loan marked as taken before the books existed never reached an account,
    // so it is not a debt on record: offer it again.
    const booked = new Set(loadStored<LedgerEntry[]>("dukan_ledger", []).filter(e => e.kind === "loan_in").map(e => e.ref));
    return load("smeLoanOffers", initialLoanOffers).map(o =>
      o.status === "disbursed" && !booked.has(o.id) ? { ...o, status: "pre_approved", activeLoanAmount: 0, paidInstallments: 0 } : o
    );
  });
  const [digitalPayments, setDigitalPayments] = useState<DigitalPaymentConfig>(() => load("digitalPayments", initialDigitalPayments));
  const [paymentLinks, setPaymentLinks] = useState<PaymentLinkItem[]>(() => load("paymentLinks", initialPaymentLinks));

  // 4. Reselling State
  const [resellProducts, setResellProducts] = useState<ResellProduct[]>(() => load("resellProducts", initialResellProducts));

  // 5. Storefront State
  const [storefront, setStorefront] = useState<StorefrontConfig>(() => load("storefront", initialStorefrontConfig));

  // 6. Monitoring & Alerts State
  const [monitoringRules, setMonitoringRules] = useState<MonitoringRule[]>(() => load("monitoringRules", initialMonitoringRules));
  const [businessAlerts, setBusinessAlerts] = useState<BusinessAlert[]>(() => load("businessAlerts", initialBusinessAlerts));

  // Who is using the app. With staff sign-in on it asks each time it is opened; a reload keeps the person.
  const userKey = `haid-user:${shopId}`;
  const [userId, setUserId] = useState<UserId | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(userKey) || "null");
    } catch {
      return null;
    }
  });
  const setUser = (id: UserId | null) => {
    setUserId(id);
    try {
      if (id === null) sessionStorage.removeItem(userKey);
      else sessionStorage.setItem(userKey, JSON.stringify(id));
    } catch {
      /* asked again after a reload */
    }
  };
  const user = useMemo((): ShopUser | null => {
    if (!settings.staffLogin || userId === "owner") return { id: "owner", name: settings.ownerName || "Owner", rights: RIGHTS.map(r => r.id) };
    const e = employees.find(x => x.id === userId && x.pin && x.status === "active");
    return e ? { id: e.id, name: e.name, rights: e.rights ?? rightsOfRole(e.role) } : null;
  }, [settings.staffLogin, settings.ownerName, userId, employees]);
  const can = (right: Right) => !!user?.rights.includes(right);
  /** Goes on everything they record, once people sign in by name. */
  const by = settings.staffLogin && user ? { by: user.name, byId: user.id } : {};

  /** Everything the shop is made of, as of this render, and how each part is changed. */
  const records = {
    products, batches, sales, customers, suppliers, purchases, expenses, accounts, transactions, drawerCounts, employees, notifications,
    ledger, fixedAssets, menuItems, restaurantTables, restaurantOrders, kitchenTickets, jobs, farmCrops, smsCampaigns, courierParcels,
    bankApplications, smeLoanOffers, paymentLinks, resellProducts, monitoringRules, businessAlerts, vgoContributions, vgoWallets,
    settings, books, vatPayments, alertLog, metaAdSync, digitalPayments, storefront, vgoPool, smsBalance, messagesRead,
  } satisfies Record<RecordName, unknown>;
  const change = {
    products: setProducts, batches: setBatches, sales: setSales, customers: setCustomers, suppliers: setSuppliers, purchases: setPurchases,
    expenses: setExpenses, accounts: setAccounts, transactions: setTransactions, drawerCounts: setDrawerCounts, employees: setEmployees,
    notifications: setNotifications, ledger: setLedger, fixedAssets: setFixedAssets, menuItems: setMenuItems, restaurantTables: setRestaurantTables,
    restaurantOrders: setRestaurantOrders, kitchenTickets: setKitchenTickets, jobs: setJobs, farmCrops: setFarmCrops, smsCampaigns: setSmsCampaigns,
    courierParcels: setCourierParcels, bankApplications: setBankApplications, smeLoanOffers: setSmeLoanOffers, paymentLinks: setPaymentLinks,
    resellProducts: setResellProducts, monitoringRules: setMonitoringRules, businessAlerts: setBusinessAlerts, vgoContributions: setVgoContributions,
    vgoWallets: setVgoWallets, settings: setSettings, books: setBooks, vatPayments: setVatPayments, alertLog: setAlertLog, metaAdSync: setMetaAdSync,
    digitalPayments: setDigitalPayments, storefront: setStorefront, vgoPool: setVgoPool, smsBalance: setSmsBalance, messagesRead: setMessagesRead,
  } as Record<RecordName, React.Dispatch<React.SetStateAction<any>>>;

  // The demo shop keeps trading (utils/demoTrading): when the app opens, when it
  // comes back to the front and every minute while it is open, its history is
  // continued up to now, so Home never shows an empty day. Entries are added on
  // top of whatever is on record; nothing is replaced.
  /** How far the demo's history has been continued (epoch ms); read from storage on first use. */
  const demoUntil = useRef<number | null | undefined>(undefined);
  /** The records as of this render, for the timer below. */
  const demoRecords = useRef({ sales, expenses, purchases, products, accounts, customers });
  demoRecords.current = { sales, expenses, purchases, products, accounts, customers };
  /** True from the moment a run is added until React has rendered it, so the same records are never continued twice. */
  const demoPending = useRef(false);
  demoPending.current = false;
  const continueDemoNow = () => {
    if (demoPending.current || store.getItem("dukan_own") === "1") return;
    const data = demoRecords.current;
    if (demoUntil.current === undefined) {
      demoUntil.current = loadStored<number | null>("dukan_demo_until", null);
      // Entries the demo made under older rules are taken out once; those days are then traded again
      if (loadStored<number | null>("dukan_demo_build", null) !== DEMO_BUILD) {
        const clean = removeDemoTail(data);
        try {
          store.setItem("dukan_demo_build", JSON.stringify(DEMO_BUILD));
          if (clean) store.removeItem("dukan_demo_until");
        } catch {}
        if (clean) {
          demoPending.current = true;
          demoUntil.current = null;
          setSales(clean.sales);
          setExpenses(clean.expenses);
          setPurchases(clean.purchases);
          setAccounts(clean.accounts);
          setDemoEpoch(n => n + 1);
          return;
        }
      }
    }
    // Another tab may have continued it already
    demoUntil.current = loadStored("dukan_demo_until", demoUntil.current);
    const run = continueDemo(
      { ...data, products: data.products.map(p => ({ ...p, name: cleanProductName(p.name), nameBn: cleanProductNameBn(p.nameBn) })) },
      demoUntil.current,
      Date.now()
    );
    if (!run) return;
    demoPending.current = true;
    demoUntil.current = run.until;
    try {
      store.setItem("dukan_demo_until", JSON.stringify(run.until));
    } catch {}
    setSales(prev => [...run.sales, ...prev]);
    setExpenses(prev => [...run.expenses, ...prev]);
    setPurchases(prev => addRestocks(prev, run));
    setAccounts(prev => moveMoney(prev, run));
  };
  // Runs when the app opens, and again after "Reset demo data"
  const [demoEpoch, setDemoEpoch] = useState(0);
  useEffect(continueDemoNow, [demoEpoch]);
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState === "visible") continueDemoNow();
    };
    const timer = window.setInterval(wake, 60 * 1000);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  // ---------- Saving, and what other tabs and other phones change ----------
  /** The records as they were last drawn, and whether that is saved yet. */
  const latest = useRef(records);
  const unsaved = useRef(false);
  /** Waiting for this tab's turn to save. */
  const queued = useRef(false);
  useLayoutEffect(() => {
    latest.current = records;
    unsaved.current = true;
  });
  /** Puts on the screen what was saved from outside, under anything typed here since. */
  const drawNews = () => {
    const news = onPhone.news();
    if (!news.length) return;
    // Drawn at once: a save in between would take the news for something this phone took out
    const more = unsaved.current;
    unsaved.current = false;
    flushSync(() => news.forEach(({ name, was, is }) => change[name]((now: unknown) => mergeOne(name, was, now, is))));
    unsaved.current ||= more;
  };
  /**
   * Each part is saved when it changes, on its own: another open tab saving its
   * sales must not put its older copy of the rest back. In the cloud, what is
   * different goes to the server too.
   */
  const save = () => {
    if (!unsaved.current) return;
    unsaved.current = false;
    if (!onPhone.save(latest.current)) return;
    pushSoon();
    // In case another tab saved the same part a moment ago
    queueMicrotask(drawNews);
  };
  useEffect(() => {
    if (!unsaved.current || queued.current) return;
    queued.current = true;
    void store.inTurn(() => {
      queued.current = false;
      save();
    });
  });
  useEffect(() => save, []);
  useEffect(
    () =>
      watchOtherTabs(key => {
        const name = nameOfKey(key);
        if (!name) return;
        onPhone.look(name);
        drawNews();
      }),
    []
  );
  useEffect(
    () =>
      keepInSync(shopId, {
        save,
        show: records => {
          onPhone.took(records);
          drawNews();
        },
      }),
    []
  );

  /** Raises a notification at most once per calendar month for a given alert key. */
  const fireMonthlyAlert = (key: string, item: Omit<NotificationItem, "id" | "time" | "read">): boolean => {
    const month = monthKey();
    if (alertLogRef.current[key] === month) return false;
    alertLogRef.current = { ...alertLogRef.current, [key]: month };
    setAlertLog(prev => ({ ...prev, [key]: month }));
    addNotification(item);
    return true;
  };

  /** Checks a month-to-date total against its limit; warns at 80% and again when reached. */
  const checkMonthlyLimit = (
    key: LimitAlert["key"],
    total: number,
    limit: number,
    copy: { title: string; titleBn: string; what: string; whatBn: string },
    /** Show the popup on every check at 80%+ (the notification is still sent once a month). */
    alwaysPopup = false
  ) => {
    const status = evaluateThreshold(total, limit);
    const money = (n: number) => `₵${Math.round(n).toLocaleString("en-US")}`;
    const popup = (reached: boolean) =>
      setLimitAlert({ key, reached, total: status.total, limit: status.limit, pct: status.pct });
    if (status.reached) {
      const fired = fireMonthlyAlert(`${key}:reached`, {
        type: "alert",
        title: copy.title,
        titleBn: copy.titleBn,
        body: `${copy.what} this month reached ${money(total)} (limit ${money(limit)}).`,
        bodyBn: `${copy.whatBn} bosome yi aduru ${money(total)} (botae ${money(limit)}).`,
        color: "bg-em-50 text-ink",
        badge: "bg-em-100 text-ink",
      });
      if (fired || alwaysPopup) popup(true);
    } else if (status.approaching) {
      const fired = fireMonthlyAlert(`${key}:approaching`, {
        type: "alert",
        title: `${copy.title.replace(/ Reached$/, "")} at ${Math.round(status.pct)}%`,
        titleBn: copy.titleBn,
        body: `${copy.what} this month is ${money(total)} of your ${money(limit)} limit.`,
        bodyBn: `${copy.whatBn} bosome yi yɛ ${money(total)} wɔ ${money(limit)} mu.`,
        color: "bg-em-50 text-ink",
        badge: "bg-em-100 text-ink",
      });
      if (fired || alwaysPopup) popup(false);
    }
  };

  // ---------- Undo ----------
  /** The records on both sides of the tap being handled. */
  const tap = useRef<{ before: typeof records; after: typeof records } | null>(null);
  const popup = useRef(limitAlert);
  useLayoutEffect(() => {
    if (tap.current) tap.current.after = records;
    tap.current = null;
    popup.current = limitAlert;
  });

  /** For a toast: takes back everything this tap changes, and leaves what comes after it. */
  const undoThis = () => {
    const step = (tap.current ??= { before: latest.current, after: latest.current });
    const shown = popup.current;
    return () => {
      const { before, after } = step;
      for (const name of RECORD_NAMES) {
        const was = before[name] as any;
        const became = after[name] as any;
        if (was === became) continue;
        change[name]((now: any) =>
          isList(name)
            ? undoRows(now, was, became)
            : now === became
              ? was
              : fromFields(name, undoFields(asFields(name, now), asFields(name, was), asFields(name, became)))
        );
      }
      // A limit this tap reached: its popup goes, and it may warn again
      setLimitAlert(now => (now === shown ? now : null));
    };
  };

  const expenseName = (e: Pick<Expense, "category" | "categoryBn">) =>
    lang === "bn" && e.categoryBn ? shortName(e.categoryBn) : EXPENSE_NAMES[e.category] || e.category;

  const paidTo = (name: string, amount: number) =>
    lang === "bn" ? { lead: `Wɔatua ${name}`, title: formatCedi(amount) } : { title: `${formatCedi(amount)} paid to ${name}` };

  /** Every delete says the same, and can be taken back. */
  const toastDeleted = (what: string) =>
    toast({
      type: "info",
      ...(lang === "bn" ? { title: `Wɔapepa ${what}` } : { lead: what, title: "deleted" }),
      undo: undoThis(),
      undone: `${what} restored`,
    });

  // ---------- Books: one place that records why money or value moved ----------
  /** Adds dated entries to the ledger. Zero amounts are skipped. */
  const post = (...entries: Array<Omit<LedgerEntry, "id" | "at"> & { at?: string }>) => {
    const at = new Date().toISOString();
    const stamped: LedgerEntry[] = entries
      .filter(e => Math.abs(e.amount) > 0.000001)
      .map(e => ({ ...e, id: `LG-${newId()}`, at: e.at || at }));
    if (stamped.length) setLedger(prev => [...stamped, ...prev]);
  };

  /**
   * Takes money out of an account. If the account is short (or unknown), the
   * rest is booked as the owner covering it from their own pocket, so the
   * books still add up. `taken` is what the same tap already took from it.
   * Returns the part the owner covered.
   */
  const takeCash = (accountId: string | undefined, amount: number, what: string, taken = 0, ref?: string): number => {
    const acc = accounts.find(a => a.id === accountId);
    const fromAccount = acc ? Math.min(amount, Math.max(0, acc.balance - taken)) : 0;
    if (acc && fromAccount > 0) {
      setAccounts(prev => prev.map(a => (a.id === acc.id ? { ...a, balance: a.balance - fromAccount, out: a.out + fromAccount } : a)));
    }
    post({ kind: "capital_in", amount: amount - fromAccount, accountId: acc?.id, ref, note: `Owner covered ${what}` });
    return amount - fromAccount;
  };

  /** One line in the list of money in and out. */
  const logMoney = (entry: Omit<CashTransaction, "id" | "time" | "by"> & { time?: string }) =>
    setTransactions(prev => [{ id: `TX-${newId()}`, time: "Today", ...entry, ...(user && settings.staffLogin ? { by: user.name } : {}) }, ...prev]);

  /**
   * The next number of a series: INV-1086 after INV-1085. A deleted number is never
   * used again. Every other phone of the shop puts its own letter behind it
   * (INV-1086-B), so two phones cannot give out the same one.
   */
  const nextNumber = (series: string, used: string[], skip = 0) => {
    const numbered = new RegExp(`^${series}-(\\d+)`);
    const highest = used.reduce((max, no) => Math.max(max, Number(numbered.exec(no)?.[1]) || 0), 1000);
    // Two phones may write a sale at the same moment: each further phone puts its letter behind its numbers
    const letter = readLink(store)?.letter;
    return `${series}-${highest + 1 + skip}${letter ? `-${letter}` : ""}`;
  };

  const isGoods = (p: Pick<Product, "type">) => p.type !== "service";
  const stockWorth = (p: Pick<Product, "type" | "stock" | "buyPrice">) => (isGoods(p) ? Math.max(0, p.stock || 0) * (p.buyPrice || 0) : 0);

  // Products Actions
  /** What a change to an item does to the value of the stock, for the books. */
  const stockPosts = (before: Product, after: Product): Array<Parameters<typeof post>[0]> => {
    const ref = String(before.id);
    if (!isGoods(before) || !isGoods(after))
      return [{ kind: "stock_adjust", amount: stockWorth(after) - stockWorth(before), ref, note: `Item changed: ${before.name}` }];
    // More or fewer units, at the old buying price…
    const units = (Math.max(0, after.stock || 0) - Math.max(0, before.stock || 0)) * (before.buyPrice || 0);
    return [
      units > 0
        ? { kind: "capital_kind", amount: units, ref, note: `Stock added: ${before.name}` }
        : { kind: "stock_adjust", amount: units, ref, note: `Stock removed: ${before.name}` },
      // …then the units in hand re-priced at the new buying price
      {
        kind: "stock_adjust",
        amount: Math.max(0, after.stock || 0) * ((after.buyPrice || 0) - (before.buyPrice || 0)),
        ref,
        note: `Buying price changed: ${before.name}`,
      },
    ];
  };

  /** The item with these changes, and a stock status that fits them. */
  const withChange = (item: Product, change: Partial<Product>): Product => {
    const next = { ...item, ...change };
    return { ...next, status: stockStatus(next.stock, next.min, next.type) };
  };

  /** Fewer units on the shelf: the batches they came out of get smaller too. */
  const fewerInBatches = (item: Product, stock: number): BatchPart[] =>
    stock < item.stock ? takeFromBatches(batches, item.id, item.stock - stock, item.stock, Date.now()) : [];

  const addProducts: AppContextType["addProducts"] = (list, changes = []) => {
    // The newest item comes first in the list, and these keep the order they are in
    const ids = list.map(() => newId()).reverse();
    const fresh = list.map(({ batchNo, expiry, ...p }, i) => ({
      item: { ...p, id: ids[i], status: stockStatus(p.stock, p.min, p.type) } as Product,
      batchNo,
      expiry,
    }));
    const edits = changes.flatMap(({ id, change }) => {
      const before = products.find(p => p.id === id);
      return before ? [{ before, after: withChange(before, change) }] : [];
    });
    const edited = new Map(edits.map(e => [e.after.id, e.after]));
    setProducts(prev => [...fresh.map(f => f.item), ...prev.map(p => edited.get(p.id) ?? p)]);
    setBatches(prev =>
      fresh.reduce(
        (all, f) => intoBatch(all, f.item.id, f.item.stock, f.batchNo, f.expiry),
        moveBatches(prev, edits.flatMap(e => fewerInBatches(e.before, e.after.stock)))
      )
    );
    const posts = [
      // Stock that arrives with a new item was not bought through Purchases: the owner brought it in
      ...fresh.map(f => ({ kind: "capital_kind" as const, amount: stockWorth(f.item), ref: String(f.item.id), note: `Stock added: ${f.item.name}` })),
      ...edits.flatMap(e => stockPosts(e.before, e.after)),
    ];
    const first = fresh[0]?.item;
    const n = fresh.length || edits.length;
    const added = fresh.map(f => f.item);
    if (!n) return added;
    // A whole list is one line in the books for each kind of change, not one for every item
    const kinds = [...new Set(posts.map(x => x.kind))];
    if (fresh.length + edits.length === 1) post(...posts);
    else post(...kinds.map(kind => ({ kind, amount: posts.filter(x => x.kind === kind).reduce((sum, x) => sum + x.amount, 0), note: `Stock of ${fresh.length + edits.length} items` })));
    const what =
      fresh.length === 0 ? `${formatNum(n)} ${n === 1 ? "item" : "items"}`
      : n === 1 ? cleanProductName(first.name)
      : first.group && fresh.every(f => f.item.group === first.group) ? first.groupName || cleanProductName(first.name)
      : `${formatNum(n)} items`;
    toast({
      type: "success",
      lead: what,
      title: fresh.length ? (lang === "bn" ? "aka ho" : "added") : lang === "bn" ? "ayɛ foforɔ" : "updated",
      undo: undoThis(),
      undone: `${what} undone`,
    });
    return added;
  };
  const addProduct = (p: NewProduct) => void addProducts([p]);

  const updateProduct = (id: number, p: Partial<Product>) => {
    const before = products.find(item => item.id === id);
    if (before) {
      const after = withChange(before, p);
      post(...stockPosts(before, after));
      const out = fewerInBatches(before, after.stock);
      if (out.length) setBatches(prev => moveBatches(prev, out));
    }
    setProducts(prev => prev.map(item => (item.id === id ? withChange(item, p) : item)));
    toast({ type: "success", lead: cleanProductName(before?.name || ""), title: lang === "bn" ? "ayɛ foforɔ" : "updated" });
  };

  const deleteProduct = (id: number) => {
    const p = products.find(x => x.id === id);
    setProducts(prev => prev.filter(item => item.id !== id));
    if (batches.some(b => b.productId === id)) setBatches(prev => prev.filter(b => b.productId !== id));
    // Whatever was still on the shelf is written off
    if (p) post({ kind: "stock_adjust", amount: -stockWorth(p), ref: String(id), note: `Item removed: ${p.name}` });
    if (p) toastDeleted(cleanProductName(p.name));
  };

  const adjustStock: AppContextType["adjustStock"] = (id, qtyDelta, reason, batch) => {
    const before = products.find(item => item.id === id);
    if (!before) return;
    const stock = Math.max(0, before.stock + qtyDelta);
    if (isGoods(before)) {
      const moved = (stock - before.stock) * (before.buyPrice || 0);
      // Units added without a purchase are the owner's own stock; units lost or damaged are a cost
      if (moved > 0) post({ kind: "capital_kind", amount: moved, ref: String(id), note: `Stock added: ${before.name}` });
      else post({ kind: "stock_adjust", amount: moved, ref: String(id), note: `${reason}: ${before.name}` });
    }
    const out = batch?.id ? [{ id: batch.id, qty: before.stock - stock }] : fewerInBatches(before, stock);
    if (out.length) setBatches(prev => moveBatches(prev, out));
    else if (qtyDelta > 0 && (batch?.no || batch?.expiry)) setBatches(prev => intoBatch(prev, id, qtyDelta, batch.no, batch.expiry));
    setProducts(prev => prev.map(item => (item.id === id ? withChange(item, { stock: Math.max(0, item.stock + qtyDelta) }) : item)));
    toast({
      type: "success",
      lead: cleanProductName(before.name),
      title: lang === "bn" ? `akorae: ${formatNum(stock)}` : `stock: ${formatNum(stock)}`,
      undo: undoThis(),
      undone: "Stock put back",
    });
  };

  const sendStock: AppContextType["sendStock"] = (to, lines) => {
    const { sent, products: left, batches: leftBatches } = sendOut(products, batches, lines, Date.now());
    if (!sent.length) return;
    setProducts(left);
    setBatches(leftBatches);
    const what = sent.length === 1 ? `${formatNum(sent[0].qty)} × ${sent[0].item.name}` : `${formatNum(sent.length)} items`;
    post({ kind: "capital_kind", amount: -worthOf(sent), note: `Stock to ${to.name}: ${what}` });

    const there = recordsOf(to.id);
    let was: Records = {};
    let became: Records = {};
    const saved = there.inTurn(() => {
      was = readRecords(there, ARRIVES);
      became = takeIn(was, sent, settings.shopName);
      saveChange(there, was, became);
    });
    void saved.then(syncOthers);
    const back = undoThis();
    toast({
      type: "success",
      lead: sent.length === 1 ? cleanProductName(sent[0].item.name) : lang === "bn" ? `Nneɛma ${formatNum(sent.length)}` : `${formatNum(sent.length)} items`,
      title: lang === "bn" ? `kɔ ${to.name}` : `sent to ${to.name}`,
      undo: () => {
        back();
        const undone = there.inTurn(() =>
          changeKept(there, ARRIVES, now => Object.fromEntries(ARRIVES.map(name => [name, undoRows((now[name] as any[]) || [], (was[name] as any[]) || [], (became[name] as any[]) || [])])))
        );
        void undone.then(syncOthers);
      },
      undone: "Stock put back",
    });
  };

  /**
   * Stock that leaves the shelf for a sale: paid + free units of goods, and the
   * recipe ingredients of restaurant dishes. Services take nothing.
   */
  const stockDeductionsFor = (items: SaleItem[]): { deductions: Map<number, number>; tookStock: boolean[]; parts: BatchPart[][] } => {
    const out = new Map<number, number>();
    const add = (id: number, qty: number) => out.set(id, (out.get(id) || 0) + qty);
    let batchesLeft = batches;
    const parts: BatchPart[][] = items.map(() => []);
    const tookStock = items.map((i, line) => {
      if (i.menuItemId !== undefined) {
        const dish = menuItems.find(m => m.id === i.menuItemId);
        dish?.recipe.forEach(r => add(r.productId, r.qty * i.qty));
        return !!dish && dish.recipe.length > 0;
      }
      const product =
        (i.productId !== undefined && products.find(p => p.id === i.productId)) ||
        products.find(p => p.name === i.name || (!!i.nameBn && p.nameBn === i.nameBn));
      if (!product || product.type === "service") return false;
      const units = (i.qty || 0) + (i.freeQty || 0);
      const gone = out.get(product.id) || 0;
      add(product.id, units);
      const from = takeFromBatches(batchesLeft, product.id, units, product.stock - gone, Date.now());
      batchesLeft = moveBatches(batchesLeft, from);
      parts[line] = from;
      return true;
    });
    return { deductions: out, tookStock, parts };
  };

  // POS & Sale Action
  const completeSale = (saleData: Omit<Sale, "id" | "invoiceNo" | "date" | "time" | "status">): Sale => {
    const invoiceNumber = nextNumber("INV", sales.map(s => s.invoiceNo));
    const now = new Date();
    const dateStr = now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const timeStr = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

    const tax = settings.vatRegistered ? taxFromInclusiveTotal(saleData.grandTotal) : undefined;

    // What this sale cost. Stock that leaves the shelf is valued at today's buying
    // price (exactly what comes off the stock value). Lines that take no stock
    // (services, jobs) use the cost entered on the line: nothing was paid from the
    // accounts for it, so it is booked as paid by the owner.
    const { deductions, tookStock, parts } = stockDeductionsFor(saleData.items);
    let stockCost = 0;
    deductions.forEach((qty, id) => {
      const p = products.find(x => x.id === id);
      if (!p || p.type === "service") return;
      const newStock = Math.max(0, Math.round((p.stock - qty) * 1000) / 1000);
      stockCost += (p.stock - newStock) * (p.buyPrice || 0);
    });
    let otherCost = 0;
    let costMissing = 0;
    saleData.items.forEach((i, idx) => {
      if (tookStock[idx]) return;
      if (i.buyPrice === undefined || i.buyPrice === null) costMissing++;
      else otherCost += i.buyPrice * ((i.qty || 0) + (i.freeQty || 0));
    });

    const saleId = `sale-${newId()}`;
    const newSale: Sale = {
      ...saleData,
      ...by,
      items: saleData.items.map((i, line) => (parts[line].length ? { ...i, batches: parts[line] } : i)),
      priceReduction: saleData.priceReduction ?? saleHaggleReduction(saleData),
      vat: tax ? tax.total : saleData.vat || 0,
      tax,
      orderType: saleData.orderType || "retail",
      id: saleId,
      invoiceNo: invoiceNumber,
      date: dateStr,
      time: timeStr,
      createdAt: now.toISOString(),
      status: saleData.due > 0 ? (saleData.paid > 0 ? "partial" : "due") : "completed",
      cogs: stockCost + otherCost,
      costMissing,
    };
    post({ kind: "capital_kind", amount: otherCost, ref: saleId, note: `Costs paid outside the accounts (${invoiceNumber})` });

    // 1. Deduct stock (paid + free units, recipe ingredients)
    if (parts.some(x => x.length)) setBatches(prev => moveBatches(prev, parts.flat()));
    if (deductions.size > 0) {
      setProducts(prev =>
        prev.map(p => {
          const qty = deductions.get(p.id);
          if (!qty) return p;
          const newStock = Math.max(0, Math.round((p.stock - qty) * 1000) / 1000);
          return { ...p, stock: newStock, status: stockStatus(newStock, p.min, p.type) };
        })
      );

      // Low-stock alert when this sale takes an item down to its minimum (or out)
      if (settings.lowStockAlerts !== false) {
        products.forEach(p => {
          const qty = deductions.get(p.id);
          if (!qty || p.type === "service") return;
          const after = Math.max(0, p.stock - qty);
          if (p.stock > p.min && after <= p.min) {
            addNotification({
              type: "stock",
              title: after <= 0 ? `Out of stock: ${p.name}` : `Low stock: ${p.name}`,
              titleBn: after <= 0 ? `Asa: ${p.name}` : `Ɛso aba fam: ${p.name}`,
              body: `${Math.round(after * 10) / 10} left (minimum ${p.min}). Time to restock.`,
              bodyBn: `${Math.round(after * 10) / 10} aka (min ${p.min}). Tɔ bi ka ho.`,
              color: "bg-em-50 text-ink",
              badge: "bg-em-100 text-ink",
            });
          }
        });
      }
    }

    // A short chime for a completed sale (Settings → Sale sound)
    if (settings.soundEnabled) playSaleChime();

    // 2. Add Money to Account if Paid
    if (saleData.paid > 0) {
      const accId = saleData.paymentMethod === "due" ? "cash" : saleData.paymentMethod === "card" ? "bank" : saleData.paymentMethod;
      const acc = accounts.find(a => a.id === accId) || accounts.find(a => a.id === "cash");
      setAccounts(prev =>
        prev.map(a => (a.id === (acc?.id || "cash") ? { ...a, balance: a.balance + saleData.paid, in: a.in + saleData.paid } : a))
      );
      logMoney({
        type: "in",
        desc: `Sale ${invoiceNumber} — ${saleData.customer}`,
        descBn: `Tɔn Sika ${invoiceNumber}`,
        account: acc?.name || "Cash Drawer",
        amount: saleData.paid,
        time: `${timeStr} Today`,
        date: dateStr,
      });
    }

    // 3. Update the customer's record. A sale on credit always needs someone who owes it,
    //    so an unknown name (a walk-in too) is added when there is a due.
    if (isNamed(saleData)) {
      const holder = saleData.customer?.trim() || "Walk-in Customer";
      setCustomers(prev => {
        const idx = customerAt(prev, saleData);
        if (idx === -1) {
          if (saleData.due <= 0) return prev;
          return [
            {
              id: newId(),
              name: holder,
              nameBn: holder,
              phone: saleData.customerPhone || "",
              totalPurchases: saleData.grandTotal,
              due: saleData.due,
              visits: 1,
              lastVisit: "Today",
              dueSince: now.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
              rating: 5,
              avatar: holder.slice(0, 1).toUpperCase(),
              status: "due",
            },
            ...prev,
          ];
        }
        return prev.map((c, i) =>
          i === idx
            ? {
                ...c,
                totalPurchases: c.totalPurchases + saleData.grandTotal,
                due: c.due + saleData.due,
                visits: c.visits + 1,
                lastVisit: "Today",
                status: c.due + saleData.due > 0 ? "due" : c.status,
              }
            : c
        );
      });
    }

    // 4. Record notification
    addNotification({
      type: "sale",
      title: "Sale Completed",
      titleBn: "Wɔatɔ Nnoɔma Awie",
      body: `${invoiceNumber} for ${saleData.customer} — ₵${saleData.grandTotal.toLocaleString()}`,
      bodyBn: `${saleData.customer} — ${invoiceNumber} awie — ₵${saleData.grandTotal.toLocaleString()}`,
      color: "bg-em-50 text-ink",
      badge: "bg-em-100 text-ink",
    });

    // 5. Discount limits — month-to-date only, alerted once per month
    const month = monthRange(now);
    const monthSales = [newSale, ...sales.filter(s => inRange(recordTime(s), month))];
    const cashMonth = monthSales.reduce(
      (sum, s) => sum + (s.cashDiscount ?? s.discount ?? 0) + (s.priceReduction ?? saleHaggleReduction(s)),
      0
    );
    const freeMonth = monthSales.reduce((sum, s) => sum + (s.nonCashDiscount || 0), 0);
    if ((newSale.cashDiscount ?? newSale.discount ?? 0) + (newSale.priceReduction || 0) > 0) {
      checkMonthlyLimit("cashDiscount", cashMonth, settings.cashDiscountMonthlyThreshold || 1000, {
        title: "Cash Discount Limit Reached",
        titleBn: "Sika Teɛ Kɔkɔbɔ",
        what: "Cash discounts and price cuts",
        whatBn: "Sika teɛ",
      });
    }
    if ((newSale.nonCashDiscount || 0) > 0) {
      checkMonthlyLimit("nonCashDiscount", freeMonth, settings.nonCashDiscountMonthlyThreshold || 500, {
        title: "Free Items Limit Reached",
        titleBn: "Nneɛma a Wɔde Kyɛ Kɔkɔbɔ",
        what: "Value of free extra items",
        whatBn: "Nnoɔma kwa boɔ",
      });
    }

    setSales(prev => [newSale, ...prev]);
    setCurrentInvoice(newSale);
    setLastSaleIncome(saleData.grandTotal);

    toast({ type: "success", lead: lang === "bn" ? "Wɔatɔ nnoɔma awie" : "Sale saved", title: `· ${formatCedi(saleData.grandTotal)}` });

    return newSale;
  };

  const returnSale: AppContextType["returnSale"] = (saleId, qty, { accountId, damaged = false }) => {
    const sale = sales.find(s => s.id === saleId);
    if (!sale || sale.returnOf) return null;
    const holder = customerOf(customers, sale);
    const plan = planReturn(sale, qty, { sales, products, customer: holder }, damaged);
    if (!plan) return null;

    const offDue = accountId === "due" ? Math.min(plan.total, Math.max(0, holder?.due || 0)) : plan.offDue;
    const money = Math.round((plan.total - offDue) * 100) / 100;
    const acc = accounts.find(a => a.id === accountId) || accounts.find(a => a.id === "cash");
    const now = new Date();
    const no = nextNumber("RET", sales.map(s => s.invoiceNo));
    const back: Sale = {
      ...returnRecord(plan, offDue),
      ...by,
      id: `sale-${newId()}`,
      invoiceNo: no,
      customer: sale.customer,
      customerPhone: sale.customerPhone,
      paymentMethod: money > 0 ? (acc?.id === "bank" ? "card" : ((acc?.id || "cash") as Sale["paymentMethod"])) : "due",
      date: now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      time: now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
      createdAt: now.toISOString(),
      orderType: sale.orderType,
      status: "completed",
      returnOf: sale.id,
      returnOfNo: sale.invoiceNo,
      damaged: damaged || undefined,
    };

    // The goods go back on the shelf at today's buying price; what that differs from their cost is a stock adjustment
    if (plan.shelf.size) {
      setProducts(prev => prev.map(p => (plan.shelf.has(p.id) ? withChange(p, { stock: Math.round((p.stock + plan.shelf.get(p.id)!) * 1000) / 1000 }) : p)));
      post({ kind: "stock_adjust", amount: plan.worth - plan.cost, ref: back.id, note: `Goods returned (${no})` });
    }
    if (plan.batches.length) setBatches(prev => moveBatches(prev, plan.batches));

    if (money > 0) {
      takeCash(acc?.id, money, `a return (${no})`);
      logMoney({ type: "out", desc: `Return ${no} — ${sale.customer}`, descBn: `Wɔde asan aba ${no}`, account: acc?.name || "Cash Drawer", amount: money, date: back.date });
    }
    if (holder) {
      setCustomers(prev =>
        prev.map(c => {
          if (c.id !== holder.id) return c;
          const due = Math.round((c.due - offDue) * 100) / 100;
          return { ...c, due, totalPurchases: Math.max(0, c.totalPurchases - plan.total), status: due > 0 ? "due" : c.status === "due" ? "regular" : c.status };
        })
      );
    }
    addNotification({
      type: "sale",
      title: plan.last ? "Sale cancelled" : "Goods returned",
      titleBn: "Wɔde nneɛma asan aba",
      body: `${sale.invoiceNo} for ${sale.customer} — ${formatCedi(plan.total)}${back.by ? ` · ${back.by}` : ""}`,
      bodyBn: `${sale.customer} — ${sale.invoiceNo} — ${formatCedi(plan.total)}`,
      color: "bg-em-50 text-ink",
      badge: "bg-em-100 text-ink",
    });
    setSales(prev => [back, ...prev]);
    toast({
      type: "success",
      lead: plan.last ? sale.invoiceNo : formatCedi(plan.total),
      title: plan.last ? "cancelled" : money > 0 ? "given back" : "off their due",
      undo: undoThis(),
      undone: "Return undone",
    });
    return back;
  };

  // Customers Actions
  const toastOwes = (name: string, amount: number, more = false) =>
    toast({
      type: "success",
      lead: name,
      title: lang === "bn" ? `de wo ka ${formatCedi(amount)}` : more ? `+${formatCedi(amount)} due` : `owes ${formatCedi(amount)}`,
      undo: undoThis(),
      undone: "Due undone",
    });

  const addCustomer = (c: Omit<Customer, "id" | "totalPurchases" | "visits" | "lastVisit" | "rating" | "avatar"> & { totalPurchases?: number }) => {
    const id = newId();
    const avatar = c.nameBn ? c.nameBn.slice(0, 1) : c.name.slice(0, 1);
    const newCust: Customer = {
      ...c,
      id,
      totalPurchases: c.totalPurchases ?? 0,
      visits: 1,
      lastVisit: "Today",
      rating: 5,
      avatar,
      status: c.due > 0 ? "due" : "new",
    };
    setCustomers(prev => [newCust, ...prev]);
    // A due that comes with goods given on credit is income; a debt from before the records is an old balance
    if (c.due > 0) {
      post({
        kind: (c.totalPurchases ?? 0) > 0 ? "credit_given" : "opening_adjust",
        amount: c.due,
        ref: String(id),
        party: c.name,
        note: (c.totalPurchases ?? 0) > 0 ? "Goods given on credit" : "Old customer debt",
      });
    }
    if (c.due > 0) toastOwes(c.name, c.due);
    else toast({ type: "success", lead: c.name, title: lang === "bn" ? "aka ho" : "added" });
  };

  const updateCustomer = (id: number, c: Partial<Customer>) => {
    const before = customers.find(item => item.id === id);
    if (before && c.due !== undefined && c.due !== before.due) {
      // Raised by hand: goods given on credit. Lowered by hand: a debt that will not be collected.
      const change = c.due - before.due;
      post({
        kind: change > 0 ? "credit_given" : "bad_debt",
        amount: Math.abs(change),
        ref: String(id),
        party: before.name,
        note: change > 0 ? "Goods given on credit" : "Debt written off",
      });
    }
    setCustomers(prev => prev.map(item => (item.id === id ? { ...item, ...c } : item)));
    if (before) renameCustomer(before, { ...before, ...c });
    if (before && c.due !== undefined && c.due > before.due) toastOwes(before.name, c.due - before.due, before.due > 0);
    else toast({ type: "success", lead: c.name ?? before?.name, title: lang === "bn" ? "ayɛ foforɔ" : "updated" });
  };

  /** Sales, jobs, orders, links and parcels know a customer by name and number, so they take the new ones over. */
  const renameCustomer = (was: Customer, now: Customer) => {
    if (was.name === now.name && was.phone === now.phone) return;
    const isTheirs = (name: string | undefined) => (name || "").trim().toLowerCase() === was.name.toLowerCase();
    setSales(prev =>
      // Sales without a name are nobody's, except those that somebody still had to pay
      prev.map(s => (isTheirs(s.customer) && isNamed(s) ? { ...s, customer: now.name, customerPhone: s.customerPhone && now.phone } : s))
    );
    setJobs(prev => prev.map(j => (isTheirs(j.customer) ? { ...j, customer: now.name, phone: j.phone && now.phone } : j)));
    setRestaurantOrders(prev =>
      prev.map(o => (isTheirs(o.customer) ? { ...o, customer: now.name, customerPhone: o.customerPhone && now.phone } : o))
    );
    setPaymentLinks(prev => prev.map(l => (isTheirs(l.customerName) ? { ...l, customerName: now.name } : l)));
    setCourierParcels(prev => prev.map(p => (isTheirs(p.customerName) ? { ...p, customerName: now.name, customerPhone: now.phone } : p)));
  };

  const deleteCustomer = (id: number) => {
    const gone = customers.find(item => item.id === id);
    // Whatever they still owed can no longer be collected
    if (gone && gone.due > 0) post({ kind: "bad_debt", amount: gone.due, ref: String(id), party: gone.name, note: "Customer removed" });
    setCustomers(prev => prev.filter(item => item.id !== id));
    if (gone) toastDeleted(gone.name);
  };

  const recordCustomerPayment = (customerId: number, amount: number, accountId: string, note?: string) => {
    const cust = customers.find(c => c.id === customerId);
    if (!cust) return;
    // Never collect more than is owed
    amount = Math.min(amount, cust.due);
    if (!(amount > 0)) return;

    const newDue = Math.max(0, cust.due - amount);
    setCustomers(prev =>
      prev.map(c =>
        c.id === customerId
          ? {
              ...c,
              due: newDue,
              lastPayment: "Today",
              status: newDue === 0 ? "regular" : "due",
            }
          : c
      )
    );

    // Add money to account
    setAccounts(prev =>
      prev.map(a =>
        a.id === accountId
          ? { ...a, balance: a.balance + amount, in: a.in + amount }
          : a
      )
    );

    // Record cash transaction
    logMoney({
      type: "in",
      desc: `Due Collected — ${cust.name}`,
      descBn: `Aka a Wɔagye — ${cust.nameBn || cust.name}`,
      account: accountId.toUpperCase(),
      amount,
    });
    post({ kind: "due_collected", amount, accountId, ref: String(customerId), party: cust.name, note });

    toast({
      type: "success",
      lead: cust.name,
      title: lang === "bn" ? `atua ${formatCedi(amount)}` : `paid ${formatCedi(amount)}`,
      undo: undoThis(),
      undone: "Payment undone",
    });
  };

  const addCustomerDue = (customerId: number, amount: number, note?: string) => {
    if (!(amount > 0) || !customers.some(c => c.id === customerId)) return;
    post({ kind: "credit_given", amount, ref: String(customerId), party: customers.find(c => c.id === customerId)?.name, note: note || "Goods given on credit" });
    setCustomers(prev =>
      prev.map(c =>
        c.id === customerId
          ? {
              ...c,
              due: c.due + amount,
              status: "due",
            }
          : c
      )
    );
    const cust = customers.find(c => c.id === customerId);
    toastOwes(cust?.name || "", amount, !!cust?.due);
  };

  // Suppliers Actions
  const addSupplier = (sup: Omit<Supplier, "id" | "totalPurchases" | "paid" | "avatar">) => {
    const id = newId();
    const avatar = sup.name.slice(0, 1).toUpperCase();
    const newSup: Supplier = {
      ...sup,
      id,
      totalPurchases: sup.due,
      paid: 0,
      avatar,
    };
    setSuppliers(prev => [newSup, ...prev]);
    // A debt that already exists when the supplier is added is an old balance, not a new cost
    post({ kind: "opening_adjust", amount: -Math.max(0, sup.due), ref: String(id), party: sup.name, note: "Old supplier debt" });
    toast({ type: "success", lead: tradingName(sup.name), title: lang === "bn" ? "aka ho" : "added" });
  };

  const ordersFrom = (sup: Supplier) => purchases.filter(p => p.supplier.toLowerCase() === sup.name.toLowerCase());

  const updateSupplier: AppContextType["updateSupplier"] = (id, sup) => {
    const before = suppliers.find(s => s.id === id);
    if (!before) return;
    const after = { ...before, ...sup };
    setSuppliers(prev => prev.map(s => (s.id === id ? { ...s, ...sup, avatar: after.name.slice(0, 1).toUpperCase() } : s)));
    // Purchases know their supplier by name
    if (after.name !== before.name) {
      const theirs = new Set(ordersFrom(before).map(p => p.id));
      setPurchases(prev => prev.map(p => (theirs.has(p.id) ? { ...p, supplier: after.name } : p)));
    }
    toast({ type: "success", lead: tradingName(after.name), title: lang === "bn" ? "ayɛ foforɔ" : "updated" });
  };

  const deleteSupplier = (id: number): boolean => {
    const gone = suppliers.find(s => s.id === id);
    if (!gone) return false;
    const unpaid = ordersFrom(gone).reduce((sum, p) => sum + p.due, 0);
    if (unpaid > 0.005) {
      toast({
        type: "warning",
        lead: lang === "bn" ? "Wontumi mpepa" : "Can't delete",
        title: `· ${formatCedi(unpaid)} ${lang === "bn" ? "aka" : "in unpaid orders"}`,
      });
      return false;
    }
    // An old debt that goes with them is no longer owed
    post({ kind: "opening_adjust", amount: gone.due, ref: String(id), party: gone.name, note: "Supplier removed" });
    setSuppliers(prev => prev.filter(s => s.id !== id));
    toastDeleted(tradingName(gone.name));
    return true;
  };

  const recordSupplierPayment = (supplierId: number, amount: number, accountId: string, purchaseId?: string) => {
    const sup = suppliers.find(s => s.id === supplierId);
    if (!sup || !(amount > 0)) return;

    // Settle orders too: the chosen one, or this supplier's unpaid orders oldest-first
    setPurchases(prev => {
      const settle = (p: Purchase, pay: number): Purchase => {
        const paid = Math.min(p.total, p.paid + pay);
        const due = Math.max(0, p.total - paid);
        // Keep what was paid on the day of the purchase apart from payments made later
        return { ...p, paidUpfront: p.paidUpfront ?? p.paid, paid, due, status: due <= 0 ? "paid" : paid > 0 ? "partial" : "credit" };
      };
      if (purchaseId) return prev.map(p => (p.id === purchaseId ? settle(p, amount) : p));
      const time = (d: string) => new Date(d).getTime() || 0;
      const order = prev
        .filter(p => p.supplier === sup.name && p.due > 0)
        .sort((a, b) => time(a.date) - time(b.date))
        .map(p => p.id);
      let left = amount;
      const pays = new Map<string, number>();
      for (const id of order) {
        if (left <= 0) break;
        const due = prev.find(p => p.id === id)!.due;
        const pay = Math.min(due, left);
        pays.set(id, pay);
        left -= pay;
      }
      return prev.map(p => (pays.has(p.id) ? settle(p, pays.get(p.id)!) : p));
    });

    setSuppliers(prev =>
      prev.map(s =>
        s.id === supplierId
          ? {
              ...s,
              paid: s.paid + amount,
              due: Math.max(0, s.due - amount),
            }
          : s
      )
    );

    // Take the money from the account
    takeCash(accountId, amount, `a payment to ${sup.name}`);
    // An order can show a balance the supplier's record does not (older records): book that part as an old debt first
    post(
      { kind: "opening_adjust", amount: -Math.max(0, amount - sup.due), ref: String(supplierId), party: sup.name, note: "Supplier debt not on record" },
      { kind: "supplier_paid", amount, accountId, ref: String(supplierId), party: sup.name }
    );

    logMoney({
      type: "out",
      desc: `Supplier Payment — ${sup.name}`,
      descBn: `Adwumawura Akatua — ${sup.nameBn || sup.name}`,
      account: accountId.toUpperCase(),
      amount,
    });

    toast({
      type: "success",
      ...paidTo(tradingName(sup.name), amount),
      undo: undoThis(),
      undone: "Payment undone",
    });
  };

  // Purchases Actions
  /** Books one purchase. `before` others were booked in the same tap, and took `taken` from the account. */
  const bookPurchase = (purchase: NewPurchase, before: number, taken: number): { id: string; total: number; changes: PriceChange[] } => {
    const totalCost = purchase.items.reduce((sum, item) => sum + item.qty * item.cost, 0);
    const dueAmount = Math.max(0, totalCost - purchase.paid);
    const purchaseId = nextNumber("PUR", purchases.map(x => x.id), before);
    const acc = purchase.paid > 0 ? accounts.find(a => a.id === purchase.paymentMethod || a.name === purchase.paymentMethod) : undefined;

    const newPurchase: Purchase = {
      id: purchaseId,
      supplier: purchase.supplier,
      date: purchase.date || new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      items: purchase.items.map(line => {
        const item = itemOf(line, products);
        return item ? { ...line, productId: item.id, was: item.buyPrice } : line;
      }),
      itemCount: purchase.items.length,
      total: totalCost,
      paid: purchase.paid,
      due: dueAmount,
      status: dueAmount === 0 ? "paid" : purchase.paid > 0 ? "partial" : "credit",
      invoiceNo: purchase.invoiceNo,
      paidUpfront: purchase.paid,
      paidFrom: acc?.id,
      createdAt: (() => {
        const d = new Date(purchase.date);
        return (isNaN(d.getTime()) ? new Date() : d).toISOString();
      })(),
      by: by.by,
    };

    // 1. Add stock and take the new cost as the product's buying price.
    //    Cost changes are returned so the screen can offer a new selling price.
    const changes: PriceChange[] = [];
    const byId = new Map<number, { qty: number; cost: number }>();
    let stockedCost = 0; // what was paid for the lines that go onto the stock list
    const dated: Array<{ id: number; item: PurchaseItem }> = [];
    purchase.items.forEach(pItem => {
      const match = itemOf(pItem, products);
      if (!match) return;
      const prev = byId.get(match.id);
      byId.set(match.id, { qty: (prev?.qty || 0) + pItem.qty, cost: pItem.cost });
      if (pItem.batchNo || pItem.expiry) dated.push({ id: match.id, item: pItem });
      stockedCost += pItem.qty * pItem.cost;
    });
    // Books: stock value rises by what these goods cost. Anything else that moves it
    // (units already in hand re-priced at the new cost) is a stock adjustment, and
    // lines that are not on the stock list are a cost straight away.
    let stockValueChange = 0;
    byId.forEach((got, id) => {
      const p = products.find(x => x.id === id);
      if (!p) return;
      const newStock = Math.round((p.stock + got.qty) * 1000) / 1000;
      stockValueChange += newStock * (got.cost > 0 ? got.cost : p.buyPrice) - Math.max(0, p.stock) * p.buyPrice;
    });
    post(
      { kind: "stock_adjust", amount: stockValueChange - stockedCost, ref: purchaseId, note: `Buying price changed (${purchaseId})` },
      { kind: "purchase_expensed", amount: totalCost - stockedCost, ref: purchaseId, party: purchase.supplier, note: "Goods not on the stock list" }
    );
    byId.forEach(({ cost }, id) => {
      const p = products.find(x => x.id === id);
      if (p && cost > 0 && Math.abs(cost - p.buyPrice) >= 0.01) {
        changes.push({ productId: id, name: p.name, oldCost: p.buyPrice, newCost: cost, sellPrice: p.sellPrice });
      }
    });
    setProducts(prev =>
      prev.map(p => {
        const got = byId.get(p.id);
        if (!got) return p;
        const newStock = Math.round((p.stock + got.qty) * 1000) / 1000;
        return {
          ...p,
          stock: newStock,
          buyPrice: got.cost > 0 ? got.cost : p.buyPrice,
          status: stockStatus(newStock, p.min, p.type),
        };
      })
    );
    if (dated.length) setBatches(prev => dated.reduce((all, d) => intoBatch(all, d.id, d.item.qty, d.item.batchNo, d.item.expiry), prev));
    changes.forEach(c => {
      addNotification({
        type: "stock",
        title: `Cost changed: ${c.name}`,
        titleBn: `Boɔ asesa: ${c.name}`,
        body: `Buying price ₵${c.oldCost} → ₵${c.newCost}. Check the selling price (now ₵${c.sellPrice}) in Price Advisory.`,
        bodyBn: `Tɔ boɔ ₵${c.oldCost} → ₵${c.newCost}. Hwɛ tɔn boɔ (₵${c.sellPrice}).`,
        color: "bg-em-50 text-ink",
        badge: "bg-em-100 text-ink",
      });
    });

    // 2. Deduct from account if paid
    if (purchase.paid > 0) {
      newPurchase.ownerPaid = takeCash(acc?.id, purchase.paid, "a purchase", taken, purchaseId) || undefined;

      logMoney({
        type: "out",
        desc: `Stock Purchase — ${purchase.supplier}`,
        descBn: `Akorae Nnoɔma a Wɔatɔ — ${purchase.supplier}`,
        account: acc?.name || purchase.paymentMethod,
        amount: purchase.paid,
      });
    }

    // 3. Update supplier totals (the full purchase, not only the unpaid part).
    //    A supplier that is not on the list yet is added, so what is owed is never lost.
    setSuppliers(prev => {
      const idx = prev.findIndex(s => s.name.toLowerCase() === purchase.supplier.toLowerCase());
      if (idx === -1) return [supplierNamed(purchase.supplier, { totalPurchases: totalCost, paid: purchase.paid, due: dueAmount }), ...prev];
      return prev.map((s, i) =>
        i === idx
          ? {
              ...s,
              totalPurchases: s.totalPurchases + totalCost,
              due: s.due + dueAmount,
              paid: s.paid + purchase.paid,
            }
          : s
      );
    });

    setPurchases(prev => [newPurchase, ...prev]);
    return { id: purchaseId, total: totalCost, changes };
  };

  const addPurchases = (list: NewPurchase[]): PriceChange[] => {
    let taken = 0;
    const booked = list.map((purchase, n) => {
      const done = bookPurchase(purchase, n, taken);
      taken += purchase.paid;
      return done;
    });
    if (booked.length === 0) return [];
    toast({
      type: "success",
      lead: lang === "bn" ? "Nnoɔma a wɔatɔ" : "Purchase saved",
      title: `· ${formatCedi(booked.reduce((sum, b) => sum + b.total, 0))}`,
      undo: undoThis(),
      undone: "Purchase undone",
    });
    return booked.flatMap(b => b.changes);
  };
  const addPurchase = (purchase: NewPurchase): PriceChange[] => addPurchases([purchase]);

  /** `after` is the purchase as it should have been, null when there was none (utils/purchaseFix). */
  const correctPurchase = (order: Purchase, after: NewPurchase | null): PriceChange[] => {
    const known = purchases.map(p => withItems(p, products));
    const fix = fixPurchase(withItems(order, products), after, { purchases: known, products, batches, suppliers, accounts, ledger });
    setProducts(fix.products);
    setBatches(fix.batches);
    setSuppliers(fix.suppliers);
    setAccounts(fix.accounts);
    setPurchases(prev => prev.flatMap(p => (p.id !== order.id ? [p] : fix.record ? [fix.record] : [])));
    post(...fix.posts);
    const moved = (type: "in" | "out", accountId: string | undefined, amount: number) => {
      if (!(amount > 0)) return;
      logMoney({
        type,
        desc: `Purchase ${after ? "corrected" : "deleted"} — ${order.supplier}`,
        descBn: `${after ? "Wɔasiesie ntɔdeɛ" : "Wɔapepa ntɔdeɛ"} — ${order.supplier}`,
        account: accounts.find(a => a.id === accountId)?.name || "",
        amount,
      });
    };
    moved("in", fix.money.backTo, fix.money.back);
    moved("out", after?.paymentMethod, fix.money.out);
    return fix.changes;
  };

  const updatePurchase: AppContextType["updatePurchase"] = (id, purchase) => {
    const order = purchases.find(p => p.id === id);
    if (!order) return [];
    const changes = correctPurchase(order, purchase);
    toast({
      type: "success",
      lead: lang === "bn" ? "Ntɔdeɛ" : "Purchase",
      title: lang === "bn" ? "ayɛ foforɔ" : "updated",
      undo: undoThis(),
      undone: "Change undone",
    });
    return changes;
  };

  const deletePurchase = (id: string) => {
    const order = purchases.find(p => p.id === id);
    if (!order) return;
    correctPurchase(order, null);
    toastDeleted(`${tradingName(order.supplier)} ${formatCedi(order.total)}`);
  };

  /** Finds the cash account an expense was paid from (by id or display name). */
  const accountFor = (paidFrom: string): CashAccount | undefined => {
    const key = (paidFrom || "").toLowerCase();
    return (
      accounts.find(a => a.id.toLowerCase() === key || a.name.toLowerCase() === key) ||
      accounts.find(a => key.includes(a.name.toLowerCase()) || a.name.toLowerCase().includes(key)) ||
      accounts.find(a => a.id === "cash")
    );
  };

  const askIfShort = (account: string, amount: number, pay: () => void) => {
    const acc = accountFor(account);
    if (!acc || amount <= Math.max(0, acc.balance) + 0.005) pay();
    else setShortPay({ account: acc, amount, pay });
  };

  const checkPersonalLimit = (limitOverride?: number, list: Expense[] = expenses) => {
    const month = monthRange();
    const monthTotal = list.filter(e => isNonOperationalExpense(e) && inRange(recordTime(e), month)).reduce((s, e) => s + e.amount, 0);
    checkMonthlyLimit(
      "nonOpExpense",
      monthTotal,
      limitOverride || settings.nonOpExpenseMonthlyThreshold || 2000,
      {
        title: "Personal Spending Limit Reached",
        titleBn: "Dukan Akyi Ka Kɔkɔbɔ",
        what: "Family & personal spending from the business",
        whatBn: "Abusua & ankorankoro ka",
      },
      true
    );
  };

  // Expenses Actions
  const addExpense = (expense: Omit<Expense, "id">) => {
    const id = `EXP-${newId()}`;
    const parsed = new Date(expense.date);
    const createdAt = expense.createdAt || (isNaN(parsed.getTime()) ? new Date() : parsed).toISOString();
    const unpaid = !!expense.unpaid;
    const acc = unpaid ? undefined : accountFor(expense.paidFrom);
    const newExp: Expense = { ...expense, id, createdAt, unpaid: unpaid || undefined, paidFrom: unpaid ? "" : expense.paidFrom, by: by.by };

    // A bill that is not paid yet is a cost now, but no money has left an account
    if (!unpaid) {
      takeCash(acc?.id, expense.amount, "an expense");
      logMoney({
        type: "out",
        desc: `Expense: ${expense.category} — ${expense.note || ""}`,
        descBn: `Ka: ${expense.categoryBn || expense.category}`,
        account: acc?.name || expense.paidFrom,
        amount: expense.amount,
        date: expense.date,
      });
    }

    setExpenses(prev => [newExp, ...prev]);

    // Personal / family spending limit — this calendar month only.
    // The popup shows every time spending is at 80%+; the notification goes out once a month.
    if (isNonOperationalExpense(newExp) && inRange(new Date(createdAt).getTime(), monthRange())) {
      checkPersonalLimit(undefined, [...expenses, newExp]);
    }

    toast({
      type: "success",
      lead: expenseName(expense),
      title: `${formatCedi(expense.amount)} ${unpaid ? (lang === "bn" ? "wontuaeɛ" : "to pay") : lang === "bn" ? "akora" : "saved"}`,
      undo: undoThis(),
      undone: "Expense undone",
    });
  };

  const deleteExpense = (id: string) => {
    const exp = expenses.find(e => e.id === id);
    setExpenses(prev => prev.filter(e => e.id !== id));
    // Put the money back into the account it was paid from (an unpaid bill never took any)
    if (exp && !exp.unpaid) {
      const acc = accountFor(exp.paidFrom);
      if (acc) {
        setAccounts(prev =>
          prev.map(a => (a.id === acc.id ? { ...a, balance: a.balance + exp.amount, out: Math.max(0, a.out - exp.amount) } : a))
        );
      }
    }
    if (exp) toastDeleted(`${expenseName(exp)} ${formatCedi(exp.amount)}`);
  };

  /** Pays a bill that was recorded as not paid yet. The cost stays in the period it belongs to. */
  const payExpense = (id: string, accountId: string) => {
    const exp = expenses.find(e => e.id === id);
    const acc = accounts.find(a => a.id === accountId);
    if (!exp || !exp.unpaid || !acc) return;
    takeCash(acc.id, exp.amount, "a bill");
    setExpenses(prev => prev.map(e => (e.id === id ? { ...e, unpaid: undefined, paidAt: new Date().toISOString(), paidFrom: acc.name } : e)));
    logMoney({
      type: "out",
      desc: `Bill paid: ${exp.category}${exp.note ? ` — ${exp.note}` : ""}`,
      descBn: `Ka a wɔatua: ${exp.categoryBn || exp.category}`,
      account: acc.name,
      amount: exp.amount,
    });
    toast({
      type: "success",
      lead: expenseName(exp),
      title: `${formatCedi(exp.amount)} ${lang === "bn" ? "wɔatua" : "paid"}`,
      undo: undoThis(),
      undone: "Payment undone",
    });
  };

  // Cash & Accounts Actions
  const addCashDeposit = (accountId: string, amount: number, note: string, source: "capital" | "loan" | "income" = "capital") => {
    if (!(amount > 0) || !accounts.some(a => a.id === accountId)) return;
    setAccounts(prev =>
      prev.map(a =>
        a.id === accountId
          ? { ...a, balance: a.balance + amount, in: a.in + amount }
          : a
      )
    );
    // Why the money came in decides where it shows in the statements:
    // income is profit, the owner's money is capital, a loan is a debt.
    if (source === "income") post({ kind: "other_income", amount, accountId, note });
    else if (source === "loan") post({ kind: "loan_in", amount, accountId, ref: `LOAN-${newId()}`, party: note || "Loan", note });
    else post({ kind: "capital_in", amount, accountId, note: note || "Owner added money" });

    logMoney({
      type: "in",
      desc: source === "loan" ? `Loan received: ${note || "Loan"}` : `Deposit: ${note || "Cash Added"}`,
      descBn: `Hyɛ Sika Mu: ${note || "Sika (Cash) Ka ho"}`,
      account: accountId.toUpperCase(),
      amount,
    });

    toast({
      type: "success",
      ...(lang === "bn"
        ? { lead: "Sika a wɔde ahyɛ mu", title: `· ${formatCedi(amount)}` }
        : { title: `${formatCedi(amount)} ${source === "loan" ? `loan from ${tradingName(note)}` : `added to ${accounts.find(a => a.id === accountId)?.name}`}` }),
      undo: undoThis(),
      undone: source === "loan" ? "Loan undone" : "Deposit undone",
    });
  };

  const transferCash = (fromId: string, toId: string, amount: number, note?: string) => {
    const fromAcc = accounts.find(a => a.id === fromId);
    if (!fromAcc || fromAcc.balance < amount) {
      toast({
        type: "error",
        title: lang === "bn" ? `Sika a ɛwɔ ${formatCedi(fromAcc?.balance)} wɔ ${fromAcc?.name}` : `Only ${formatCedi(fromAcc?.balance)} in ${fromAcc?.name}`,
      });
      return;
    }

    setAccounts(prev =>
      prev.map(a => {
        if (a.id === fromId) return { ...a, balance: a.balance - amount, out: a.out + amount };
        if (a.id === toId) return { ...a, balance: a.balance + amount, in: a.in + amount };
        return a;
      })
    );

    const toAcc = accounts.find(a => a.id === toId);

    logMoney({
      type: "transfer",
      desc: `${fromAcc.name} → ${toAcc?.name} Transfer`,
      descBn: `${fromAcc.nameBn} kɔ ${toAcc?.nameBn}`,
      account: `${fromId.toUpperCase()} → ${toId.toUpperCase()}`,
      amount,
    });

    toast({
      type: "success",
      ...(lang === "bn" ? { lead: "Wɔatwe sika no", title: `· ${formatCedi(amount)}` } : { title: `${formatCedi(amount)} moved to ${toAcc?.name}` }),
      undo: undoThis(),
      undone: "Transfer undone",
    });
  };

  const countDrawer: AppContextType["countDrawer"] = ({ counted, notes, note }) => {
    const drawer = accounts.find(a => a.id === "cash");
    if (!drawer || !(counted >= 0)) return;
    const expected = Math.round(drawer.balance * 100) / 100;
    const off = Math.round((counted - expected) * 100) / 100;
    const id = `DC-${newId()}`;
    const cents = (n: number) => Math.round(n * 100) / 100;
    setDrawerCounts(prev => [
      {
        id,
        at: new Date().toISOString(),
        expected,
        counted,
        notes,
        in: cents(drawer.in + Math.max(0, off)),
        out: cents(drawer.out + Math.max(0, -off)),
        note: note || undefined,
        ...by,
      },
      ...prev,
    ]);
    if (off) {
      setAccounts(prev =>
        prev.map(a => (a.id === "cash" ? { ...a, balance: a.balance + off, in: a.in + Math.max(0, off), out: a.out + Math.max(0, -off) } : a))
      );
      const what = off > 0 ? "Drawer over" : "Drawer short";
      post({ kind: "drawer_diff", amount: off, accountId: "cash", ref: id, note: note || what });
      logCash(off > 0 ? "in" : "out", note ? `${what}: ${note}` : what, drawer.name, Math.abs(off));
      if (by.by && by.byId !== "owner") {
        addNotification({
          type: "alert",
          title: `${what} ${formatCedi(Math.abs(off))}`,
          titleBn: `${off > 0 ? "Sika no boro so" : "Sika no asua"} ${formatCedi(Math.abs(off))}`,
          body: `${by.by} counted ${formatCedi(counted)}. The records said ${formatCedi(expected)}.`,
          bodyBn: `${by.by} kan ${formatCedi(counted)}. Nwoma no kyerɛ ${formatCedi(expected)}.`,
          color: "bg-em-50 text-ink",
          badge: "bg-em-100 text-ink",
        });
      }
    }
    // Someone who may not see the shop's money counts without being told what should be there
    toast({
      type: "success",
      ...(can("money") && off
        ? { lead: off > 0 ? "Drawer over" : "Drawer short", title: `· ${formatCedi(Math.abs(off))}` }
        : { lead: "Drawer counted", title: `· ${formatCedi(counted)}` }),
      undo: undoThis(),
      undone: "Count undone",
    });
  };

  // ---------- Books: equipment, loans, VAT ----------
  const logCash = (type: "in" | "out", desc: string, account: string, amount: number) => logMoney({ type, desc, descBn: desc, account, amount });

  /** Equipment the shop uses for years (fridge, shelves, machine). It loses value evenly over its life. */
  const addFixedAsset: AppContextType["addFixedAsset"] = asset => {
    const cost = Math.max(0, asset.cost);
    if (!asset.name.trim() || !(cost > 0)) return;
    const id = `FA-${newId()}`;
    const acc = accounts.find(a => a.id === asset.paidFrom);
    setFixedAssets(prev => [
      { id, name: asset.name.trim(), cost, startAt: new Date().toISOString(), lifeYears: Math.max(1, Math.round(asset.lifeYears) || 5) },
      ...prev,
    ]);
    if (acc) {
      takeCash(acc.id, cost, asset.name.trim());
      post({ kind: "asset_bought", amount: cost, accountId: acc.id, ref: id, note: asset.name.trim() });
      logCash("out", `Equipment: ${asset.name.trim()}`, acc.name, cost);
    } else {
      // Already owned: the owner brings it into the business
      post({ kind: "capital_kind", amount: cost, ref: id, note: `Equipment brought in: ${asset.name.trim()}` });
    }
    toast({ type: "success", lead: asset.name.trim(), title: `${formatCedi(cost)} ${lang === "bn" ? "aka ho" : "added"}`, undo: undoThis() });
  };

  const sellFixedAsset: AppContextType["sellFixedAsset"] = (id, amount, accountId) => {
    const asset = fixedAssets.find(a => a.id === id);
    if (!asset || asset.soldAt) return;
    const acc = accounts.find(a => a.id === accountId) || accounts[0];
    const got = Math.max(0, amount);
    setFixedAssets(prev => prev.map(a => (a.id === id ? { ...a, soldAt: new Date().toISOString(), soldFor: got } : a)));
    if (got > 0 && acc) {
      setAccounts(prev => prev.map(a => (a.id === acc.id ? { ...a, balance: a.balance + got, in: a.in + got } : a)));
      post({ kind: "asset_sold", amount: got, accountId: acc.id, ref: id, note: asset.name });
      logCash("in", `Equipment sold: ${asset.name}`, acc.name, got);
    }
    toast({
      type: "success",
      ...(got > 0
        ? lang === "bn" ? { lead: "Wɔatɔn adwinnadeɛ no", title: `· ${formatCedi(got)}` } : { lead: asset.name, title: `sold for ${formatCedi(got)}` }
        : lang === "bn" ? { title: "Wɔayi adwinnadeɛ no" } : { lead: asset.name, title: "removed" }),
      undo: undoThis(),
    });
  };

  const repayLoan: AppContextType["repayLoan"] = (ref, principal, interest, accountId) => {
    const loan = loanBalances(ledger).find(l => l.ref === ref);
    const acc = accounts.find(a => a.id === accountId);
    if (!loan || !acc) return;
    const pay = Math.min(Math.max(0, principal), loan.outstanding);
    const fee = Math.max(0, interest);
    if (!(pay + fee > 0)) return;
    takeCash(acc.id, pay + fee, `a loan payment to ${loan.lender}`);
    post(
      { kind: "loan_repaid", amount: pay, accountId: acc.id, ref, party: loan.lender },
      { kind: "loan_interest", amount: fee, accountId: acc.id, ref, party: loan.lender }
    );
    logCash("out", `Loan payment — ${loan.lender}`, acc.name, pay + fee);
    // A loan taken in Banking & Loans also counts its instalments
    setSmeLoanOffers(prev =>
      prev.map(off => {
        if (off.id !== ref || off.status !== "disbursed") return off;
        const done = (off.paidInstallments || 0) + 1;
        const cleared = loan.outstanding - pay <= 0.005;
        return cleared
          ? { ...off, status: "pre_approved", activeLoanAmount: 0, paidInstallments: 0 }
          : { ...off, paidInstallments: Math.min(done, (off.totalInstallments || off.tenureMonths) - 1) };
      })
    );
    toast({
      type: "success",
      ...(lang === "bn" ? { lead: "Wɔatua bosea no bi", title: `· ${formatCedi(pay + fee)}` } : paidTo(tradingName(loan.lender), pay + fee)),
      undo: undoThis(),
      undone: "Payment undone",
    });
  };

  const payVat: AppContextType["payVat"] = (amount, accountId) => {
    const acc = accounts.find(a => a.id === accountId);
    if (!acc || !(amount > 0)) return;
    takeCash(acc.id, amount, "VAT");
    post({ kind: "vat_paid", amount, accountId: acc.id, note: "VAT paid to GRA" });
    logCash("out", "VAT paid to GRA", acc.name, amount);
    toast({
      type: "success",
      ...(lang === "bn" ? { lead: "Wɔatua VAT", title: `· ${formatCedi(amount)}` } : { lead: "VAT", title: `${formatCedi(amount)} paid` }),
      undo: undoThis(),
      undone: "Payment undone",
    });
  };

  const markVatPaid: AppContextType["markVatPaid"] = (returnId, payment) =>
    setVatPayments(prev => ({ ...prev, [returnId]: payment }));

  // Employees Actions
  const addEmployee = (emp: Omit<Employee, "id" | "salesThisMonth" | "avatar" | "status">) => {
    const id = newId();
    const avatar = emp.nameBn ? emp.nameBn.slice(0, 1) : emp.name.slice(0, 1);
    const newEmp: Employee = {
      ...emp,
      id,
      salesThisMonth: 0,
      avatar,
      status: "active",
    };
    setEmployees(prev => [...prev, newEmp]);
    toast({ type: "success", lead: emp.name, title: lang === "bn" ? "aka ho" : "added" });
  };

  const updateEmployee = (id: number, emp: Partial<Employee>) => {
    setEmployees(prev => prev.map(item => (item.id === id ? { ...item, ...emp } : item)));
    toast({ type: "success", lead: employees.find(item => item.id === id)?.name, title: lang === "bn" ? "ayɛ foforɔ" : "updated" });
  };

  const deleteEmployee = (id: number) => {
    const gone = employees.find(item => item.id === id);
    setEmployees(prev => prev.filter(item => item.id !== id));
    if (gone) toastDeleted(gone.name);
  };

  const paySalary = (empId: number, accountId: string) => {
    const emp = employees.find(e => e.id === empId);
    if (!emp) return;

    const paidOn = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    addExpense({
      category: "Salary",
      categoryBn: "Akatua (Salary)",
      amount: emp.salary,
      date: paidOn,
      paidFrom: accounts.find(a => a.id === accountId)?.name || accountId,
      note: `Salary payment for ${emp.name} (${emp.role})`,
      type: "operational",
    });

    // A real date, so "paid this month" can be worked out later
    setEmployees(prev => prev.map(e => (e.id === empId ? { ...e, lastPaid: paidOn } : e)));

    toast({
      type: "success",
      ...paidTo(emp.name, emp.salary),
      undo: undoThis(),
      undone: "Payment undone",
    });
  };

  // Notifications Actions
  const markNotificationRead = (id: number) => {
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    toast({ type: "success", title: lang === "bn" ? "Wɔakenkan nkaebɔ nyinaa" : "All marked as read" });
  };

  const clearNotifications = () => {
    setNotifications([]);
    toast({
      type: "info",
      title: lang === "bn" ? "Wɔapepa nkaebɔ nyinaa" : "Notifications cleared",
      undo: undoThis(),
      undone: "Notifications restored",
    });
  };

  const addNotification = (item: Omit<NotificationItem, "id" | "time" | "read">) => {
    const id = newId();
    const newN: NotificationItem = {
      ...item,
      id,
      time: "Just now",
      read: false,
    };
    setNotifications(prev => [newN, ...prev]);
  };

  // Restaurant Actions
  const nextTicketNo = () =>
    Math.max(0, ...restaurantOrders.map(o => o.ticketNo), ...kitchenTickets.map(t => t.ticketNo)) + 1;

  const orderLabel = (o: Pick<RestaurantOrder, "orderType" | "tableName" | "ticketNo">) =>
    o.orderType === "dine-in" && o.tableName ? o.tableName : `${o.orderType === "takeaway" ? "Takeaway" : "Delivery"} #${o.ticketNo}`;

  /** Ingredient cost of one plate, from the recipe and current buying prices. */
  const recipeCost = (menuItemId: number) => {
    const dish = menuItems.find(m => m.id === menuItemId);
    if (!dish || dish.recipe.length === 0) return undefined; // unknown cost → reports estimate it
    const cost = dish.recipe.reduce((s, r) => s + r.qty * (products.find(p => p.id === r.productId)?.buyPrice || 0), 0);
    return Math.round(cost * 100) / 100;
  };

  const saveMenuItem = (item: Omit<MenuItem, "id"> & { id?: number }) => {
    if (item.id !== undefined && menuItems.some(m => m.id === item.id)) {
      setMenuItems(prev => prev.map(m => (m.id === item.id ? { ...m, ...item, id: m.id } : m)));
      toast({ type: "success", lead: item.name, title: lang === "bn" ? "ayɛ foforɔ" : "updated" });
    } else {
      setMenuItems(prev => [...prev, { ...item, id: newId() }]);
      toast({ type: "success", lead: item.name, title: lang === "bn" ? "aka ho" : "added" });
    }
  };

  const deleteMenuItem = (id: number) => {
    const gone = menuItems.find(m => m.id === id);
    setMenuItems(prev => prev.filter(m => m.id !== id));
    if (gone) toastDeleted(gone.name);
  };

  const setTableCount = (count: number) => {
    setRestaurantTables(buildTables(count));
    const tables = Math.max(1, Math.min(40, count));
    toast({ type: "success", ...(lang === "bn" ? { lead: "Pon dodoɔ asesa", title: `· ${tables}` } : { title: `${tables} ${tables === 1 ? "table" : "tables"} saved` }) });
  };

  const openRestaurantOrder = (o: {
    orderType: RestaurantOrder["orderType"];
    tableId?: number;
    customer?: string;
    customerPhone?: string;
    guests?: number;
  }): RestaurantOrder => {
    if (o.orderType === "dine-in" && o.tableId !== undefined) {
      const existing = restaurantOrders.find(x => x.tableId === o.tableId);
      if (existing) return existing;
    }
    const table = restaurantTables.find(t => t.id === o.tableId);
    const ticketNo = nextTicketNo();
    const order: RestaurantOrder = {
      id: `ORD-${newId()}`,
      ticketNo,
      orderType: o.orderType,
      tableId: o.orderType === "dine-in" ? o.tableId : undefined,
      tableName: o.orderType === "dine-in" ? table?.name : undefined,
      customer: o.customer?.trim() || (o.orderType === "dine-in" ? table?.name || "Dine-in" : o.orderType === "takeaway" ? `Takeaway #${ticketNo}` : `Delivery #${ticketNo}`),
      customerPhone: o.customerPhone,
      guests: o.guests,
      lines: [],
      createdAt: new Date().toISOString(),
    };
    setRestaurantOrders(prev => [...prev, order]);
    return order;
  };

  const updateOrderLines = (orderId: string, lines: OrderLine[]) => {
    setRestaurantOrders(prev => prev.map(o => (o.id === orderId ? { ...o, lines } : o)));
  };

  const sendOrderToKitchen = (orderId: string) => {
    const order = restaurantOrders.find(o => o.id === orderId);
    if (!order) return;
    const unsent = order.lines.filter(l => !l.sent && l.qty > 0);
    if (unsent.length === 0) {
      toast({ type: "info", title: lang === "bn" ? "Biribiara nni hɔ sɛ wɔde bɛkɔ" : "Nothing new to send" });
      return;
    }
    const ticket: KitchenTicket = {
      id: `KOT-${newId()}`,
      orderId,
      ticketNo: order.ticketNo,
      label: orderLabel(order),
      items: unsent.map(l => ({ name: l.name, qty: l.qty, note: l.note })),
      status: "new",
      createdAt: new Date().toISOString(),
    };
    setKitchenTickets(prev => [...prev, ticket]);
    setRestaurantOrders(prev => prev.map(o => (o.id === orderId ? { ...o, lines: o.lines.map(l => ({ ...l, sent: true })) } : o)));
    toast({ type: "success", lead: ticket.label, title: lang === "bn" ? "akɔ gyaadeɛ" : "sent to kitchen" });
  };

  const setTicketStatus = (ticketId: string, status: KitchenStatus) => {
    setKitchenTickets(prev =>
      status === "served" ? prev.filter(t => t.id !== ticketId) : prev.map(t => (t.id === ticketId ? { ...t, status } : t))
    );
  };

  const cancelRestaurantOrder = (orderId: string) => {
    const gone = restaurantOrders.find(o => o.id === orderId);
    setRestaurantOrders(prev => prev.filter(o => o.id !== orderId));
    setKitchenTickets(prev => prev.filter(t => t.orderId !== orderId));
    if (gone)
      toast({
        type: "info",
        ...(lang === "bn" ? { title: "Wɔagyae order no" } : { lead: orderLabel(gone), title: "order cancelled" }),
        undo: undoThis(),
        undone: "Order restored",
      });
  };

  const settleRestaurantOrder = (
    orderId: string,
    payment: { paymentMethod: Sale["paymentMethod"]; discount: number; serviceChargePct: number; cashGiven?: number; customer?: string; customerPhone?: string }
  ): Sale | null => {
    const order = restaurantOrders.find(o => o.id === orderId);
    if (!order || order.lines.length === 0) return null;
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const items: SaleItem[] = order.lines
      .filter(l => l.qty > 0)
      .map(l => ({
        name: l.name,
        nameBn: l.name,
        qty: l.qty,
        price: l.price,
        originalPrice: l.price,
        buyPrice: recipeCost(l.menuItemId),
        discount: 0,
        menuItemId: l.menuItemId,
        note: l.note,
      }));
    const subtotal = r2(items.reduce((s, i) => s + i.price * i.qty, 0));
    const serviceCharge = r2((subtotal * Math.max(0, payment.serviceChargePct)) / 100);
    const discount = r2(Math.min(Math.max(0, payment.discount), subtotal + serviceCharge));
    const grandTotal = r2(subtotal + serviceCharge - discount);
    const isDue = payment.paymentMethod === "due";
    const sale = completeSale({
      customer: payment.customer || order.customer,
      customerPhone: payment.customer ? payment.customerPhone : order.customerPhone,
      items,
      subtotal,
      discount,
      cashDiscount: discount,
      nonCashDiscount: 0,
      vat: 0,
      serviceCharge,
      grandTotal,
      paid: isDue ? 0 : grandTotal,
      due: isDue ? grandTotal : 0,
      paymentMethod: payment.paymentMethod,
      cashGiven: payment.paymentMethod === "cash" ? payment.cashGiven ?? grandTotal : undefined,
      change: payment.paymentMethod === "cash" && payment.cashGiven ? Math.max(0, r2(payment.cashGiven - grandTotal)) : 0,
      orderType: order.orderType,
      tableName: order.tableName,
    });
    setRestaurantOrders(prev => prev.filter(o => o.id !== orderId));
    return sale;
  };

  // ---------- Artisan jobs ----------
  const r2m = (n: number) => Math.round(n * 100) / 100;
  const todayLabel = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  /** A sale on credit only lands in Customer Dues for a known customer — add them quietly if new. */
  const ensureCustomer = (name: string, phone?: string) => {
    const n = (name || "").trim();
    if (!n || n.toLowerCase().startsWith("walk-in")) return;
    const known = customers.some(c => c.name.toLowerCase() === n.toLowerCase() || (phone && c.phone === phone));
    if (known) return;
    setCustomers(prev => [
      { id: newId(), name: n, nameBn: n, phone: phone || "", totalPurchases: 0, due: 0, visits: 0, lastVisit: "Today", rating: 5, avatar: n.slice(0, 1).toUpperCase(), status: "new" },
      ...prev,
    ]);
  };

  const addJob: AppContextType["addJob"] = job => {
    const newJob: Job = {
      ...job,
      price: r2m(Math.max(0, job.price)),
      paid: r2m(Math.min(Math.max(0, job.paid), Math.max(0, job.price))),
      materialCost: r2m(Math.max(0, job.materialCost)),
      status: job.status || "waiting",
      id: `JOB-${newId()}`,
      createdAt: new Date().toISOString(),
    };
    setJobs(prev => [newJob, ...prev]);
    return newJob;
  };

  const updateJob = (id: string, patch: Partial<Job>) =>
    setJobs(prev => prev.map(j => (j.id === id ? { ...j, ...patch } : j)));

  const addJobPayment = (id: string, amount: number) =>
    setJobs(prev => prev.map(j => (j.id === id ? { ...j, paid: r2m(Math.min(j.price, j.paid + Math.max(0, amount))) } : j)));

  /** Hands the job over: records it as one sale (deposits included) so profit and dues stay right. */
  const collectJob: AppContextType["collectJob"] = (id, payNow, paymentMethod) => {
    const job = jobs.find(j => j.id === id);
    if (!job || job.status === "collected") return null;
    const paid = r2m(Math.min(job.price, job.paid + Math.max(0, payNow)));
    const due = r2m(job.price - paid);
    if (due > 0) ensureCustomer(job.customer, job.phone);
    const sale = completeSale({
      customer: job.customer || "Walk-in",
      customerPhone: job.phone,
      items: [
        {
          name: job.title,
          nameBn: job.title,
          qty: 1,
          price: job.price,
          originalPrice: job.price,
          buyPrice: job.materialCost,
          discount: 0,
          note: job.notes,
        },
      ],
      subtotal: job.price,
      discount: 0,
      cashDiscount: 0,
      nonCashDiscount: 0,
      vat: 0,
      grandTotal: job.price,
      paid,
      due,
      paymentMethod: paid === 0 ? "due" : paymentMethod,
    });
    setJobs(prev => prev.map(j => (j.id === id ? { ...j, paid, status: "collected", saleId: sale.id } : j)));
    return sale;
  };

  const deleteJob = (id: string) => {
    const gone = jobs.find(j => j.id === id);
    setJobs(prev => prev.filter(j => j.id !== id));
    if (gone) toastDeleted(gone.title);
  };

  // ---------- Farm ----------
  const addFarmCrop: AppContextType["addFarmCrop"] = c => {
    const crop: FarmCrop = { ...c, id: `CROP-${newId()}`, costs: [], harvests: [], sold: [], createdAt: new Date().toISOString() };
    setFarmCrops(prev => [crop, ...prev]);
    return crop;
  };

  const updateFarmCrop = (id: string, patch: Partial<FarmCrop>) =>
    setFarmCrops(prev => prev.map(c => (c.id === id ? { ...c, ...patch } : c)));

  /** Seed, fertiliser, labour… kept on the crop and booked as a business expense. */
  const addFarmCost: AppContextType["addFarmCost"] = (cropId, cost) => {
    const crop = farmCrops.find(c => c.id === cropId);
    if (!crop || cost.amount <= 0) return;
    const entry: FarmCost = { id: `FC-${newId()}`, label: cost.label, amount: r2m(cost.amount), date: todayLabel() };
    setFarmCrops(prev => prev.map(c => (c.id === cropId ? { ...c, costs: [entry, ...c.costs] } : c)));
    addExpense({
      category: "Farm inputs",
      categoryBn: "Afuo nneɛma",
      amount: entry.amount,
      date: entry.date,
      paidFrom: cost.paidFrom,
      note: `${crop.crop}: ${cost.label}`,
      type: "operational",
    });
  };

  const addFarmHarvest = (cropId: string, qty: number) => {
    if (qty <= 0) return;
    const entry: FarmHarvest = { id: `FH-${newId()}`, qty: r2m(qty), date: todayLabel() };
    setFarmCrops(prev => prev.map(c => (c.id === cropId ? { ...c, harvests: [entry, ...c.harvests] } : c)));
  };

  /** Selling harvest is a normal sale (costs were already booked as expenses). */
  const sellFarmHarvest: AppContextType["sellFarmHarvest"] = (cropId, s) => {
    const crop = farmCrops.find(c => c.id === cropId);
    if (!crop || s.qty <= 0 || s.amount <= 0) return null;
    const amount = r2m(s.amount);
    const isDue = s.paymentMethod === "due";
    if (isDue) ensureCustomer(s.buyer || "", s.buyerPhone);
    const sale = completeSale({
      customer: s.buyer || "Walk-in",
      customerPhone: s.buyerPhone,
      items: [
        {
          name: `${crop.crop} (${crop.unit})`,
          nameBn: `${crop.crop} (${crop.unit})`,
          qty: s.qty,
          price: r2m(amount / s.qty),
          originalPrice: r2m(amount / s.qty),
          buyPrice: 0,
          discount: 0,
        },
      ],
      subtotal: amount,
      discount: 0,
      cashDiscount: 0,
      nonCashDiscount: 0,
      vat: 0,
      grandTotal: amount,
      paid: isDue ? 0 : amount,
      due: isDue ? amount : 0,
      paymentMethod: s.paymentMethod,
    });
    const entry: FarmSale = { id: `FS-${newId()}`, qty: r2m(s.qty), amount, date: todayLabel(), buyer: s.buyer };
    setFarmCrops(prev => prev.map(c => (c.id === cropId ? { ...c, sold: [entry, ...c.sold] } : c)));
    return sale;
  };

  const deleteFarmCrop = (id: string) => {
    const gone = farmCrops.find(c => c.id === id);
    setFarmCrops(prev => prev.filter(c => c.id !== id));
    if (gone) toastDeleted(gone.crop);
  };

  // Settings Actions
  const updateSettings = (s: Partial<ShopSettings>) => {
    setSettings(prev => ({ ...prev, ...s }));
    toast({ type: "success", title: lang === "bn" ? "Nhyehyɛeɛ no akora so" : "Settings saved" });
  };

  /** From now on this shop is the owner's: the demo adds nothing to it any more. */
  const makeOwn = () => {
    setOwnShop(true);
    store.setItem("dukan_own", "1");
  };

  /** Puts one set of records in place of another, and returns the way back. `own`: the owner's, not the demo's. */
  const replaceAll = (next: Partial<Record<RecordName, unknown>>, own: boolean) => {
    const back = undoThis();
    dropCart();
    const was = { own: ownShop, until: demoUntil.current };
    if (own) makeOwn();
    else {
      setOwnShop(false);
      store.removeItem("dukan_own");
    }
    store.removeItem("dukan_demo_until");
    demoUntil.current = undefined;
    for (const name of RECORD_NAMES) if (next[name] !== undefined) change[name](next[name]);
    setCurrentInvoice((next.sales as Sale[] | undefined)?.[0] ?? null);
    setDemoEpoch(n => n + 1);
    return () => {
      back();
      setOwnShop(was.own);
      if (was.own) return;
      store.removeItem("dukan_own");
      if (was.until) store.setItem("dukan_demo_until", JSON.stringify(was.until));
      demoUntil.current = was.until;
    };
  };

  const resetToDefaultData = () => {
    // The books start again from the demo figures, and its own trading from the seed's last sale
    replaceAll(
      {
        ...emptyRecords({ shopName: "", ownerName: "", phone: "" }),
        products: initialProducts, sales: initialSales, customers: initialCustomers, suppliers: initialSuppliers, purchases: initialPurchases,
        expenses: initialExpenses, accounts: initialAccounts, transactions: initialTransactions, employees: initialEmployees,
        notifications: initialNotifications, settings: initialSettings, menuItems: initialMenuItems, smeLoanOffers: initialLoanOffers,
        ledger: initialLedger, books: initialBooks(), smsCampaigns: initialSmsCampaigns, smsBalance: 420, metaAdSync: initialMetaAdSync,
        courierParcels: initialCourierParcels, bankApplications: initialBankApplications, digitalPayments: initialDigitalPayments,
        paymentLinks: initialPaymentLinks, resellProducts: initialResellProducts, storefront: initialStorefrontConfig,
        monitoringRules: initialMonitoringRules, businessAlerts: initialBusinessAlerts, vgoContributions: initialVgoContributions,
        vgoWallets: initialVgoWallets, vgoPool: initialVgoPool,
      },
      false
    );
    toast({ type: "success", title: "Demo data reset" });
  };

  const startEmpty = (profile: ShopProfile) => replaceAll(emptyRecords(profile), true);
  const loadRecords: AppContextType["loadRecords"] = next =>
    replaceAll({ ...emptyRecords({ shopName: settings.shopName, ownerName: settings.ownerName, phone: settings.phone }), ...next }, true);

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        user,
        can,
        setUser,
        lock: () => setUser(null),
        products,
        batches,
        addProduct,
        addProducts,
        updateProduct,
        deleteProduct,
        adjustStock,
        sales,
        currentInvoice,
        setCurrentInvoice,
        completeSale,
        returnSale,
        lastSaleIncome,
        setLastSaleIncome,
        customers,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        recordCustomerPayment,
        addCustomerDue,
        suppliers,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        recordSupplierPayment,
        purchases,
        addPurchase,
        addPurchases,
        updatePurchase,
        deletePurchase,
        menuItems,
        saveMenuItem,
        deleteMenuItem,
        restaurantTables,
        setTableCount,
        restaurantOrders,
        kitchenTickets,
        openRestaurantOrder,
        updateOrderLines,
        sendOrderToKitchen,
        setTicketStatus,
        cancelRestaurantOrder,
        settleRestaurantOrder,
        limitAlert,
        dismissLimitAlert: () => setLimitAlert(null),
        askIfShort,
        shortPay,
        closeShortPay: () => setShortPay(null),
        checkPersonalLimit,
        jobs,
        addJob,
        updateJob,
        addJobPayment,
        collectJob,
        deleteJob,
        farmCrops,
        addFarmCrop,
        updateFarmCrop,
        addFarmCost,
        addFarmHarvest,
        sellFarmHarvest,
        deleteFarmCrop,
        expenses,
        addExpense,
        deleteExpense,
        payExpense,
        accounts,
        transactions,
        addCashDeposit,
        transferCash,
        drawerCounts,
        countDrawer,
        ledger,
        fixedAssets,
        books,
        addFixedAsset,
        sellFixedAsset,
        repayLoan,
        payVat,
        vatPayments,
        markVatPaid,
        employees,
        addEmployee,
        updateEmployee,
        deleteEmployee,
        paySalary,
        messagesRead,
        markMessagesRead: (id: string) => setMessagesRead(prev => (prev.includes(id) ? prev : [...prev, id])),
        notifications,
        markNotificationRead,
        markAllNotificationsRead,
        clearNotifications,
        addNotification,
        // VGO Value Economy actions
        vgoContributions,
        vgoWallets,
        vgoPool,
        recordVgoContribution: (c: Omit<VGOContribution, "id" | "proofHash" | "timestamp" | "status">) => {
          const id = `VGO-${Math.floor(1000 + Math.random() * 9000)}`;
          const proofHash = `0x${Math.random().toString(16).substring(2, 10)}...${Math.random().toString(16).substring(2, 6)}`;
          const newContribution: VGOContribution = {
            ...c,
            id,
            proofHash,
            timestamp: "Just now",
            status: "verified",
          };
          setVgoContributions(prev => [newContribution, ...prev]);
          setVgoWallets(prev => prev.map(w => {
            if (w.ownerName.toLowerCase() === c.contributor.toLowerCase()) {
              return {
                ...w,
                balanceVGO: w.balanceVGO + c.vgoRewarded,
                totalEarned: w.totalEarned + c.vgoRewarded,
                reputationScore: Math.min(1000, w.reputationScore + Math.round(c.impactUnits / 10)),
              };
            }
            return w;
          }));
          toast({ type: "success", title: lang === "bn" ? "Wɔakyerɛw wo mmoa" : "Contribution saved" });
        },
        transferVgoValue: (fromWalletId: string, toWalletId: string, amount: number, note?: string) => {
          const fromW = vgoWallets.find(w => w.id === fromWalletId);
          if (!fromW || fromW.balanceVGO < amount) {
            toast({ type: "error", title: lang === "bn" ? "Sika a aka nso" : "Not enough VGO" });
            return;
          }
          setVgoWallets(prev => prev.map(w => {
            if (w.id === fromWalletId) return { ...w, balanceVGO: w.balanceVGO - amount };
            if (w.id === toWalletId) return { ...w, balanceVGO: w.balanceVGO + amount };
            return w;
          }));
          toast({ type: "success", ...(lang === "bn" ? { lead: "Wɔatwe sika no", title: `· ${amount} VGO` } : { title: `${amount} VGO sent` }) });
        },
        stakeVgoTokens: (walletId: string, amount: number) => {
          const w = vgoWallets.find(w => w.id === walletId);
          if (!w || w.balanceVGO < amount) return;
          setVgoWallets(prev => prev.map(item => item.id === walletId ? {
            ...item,
            balanceVGO: item.balanceVGO - amount,
            stakedVGO: item.stakedVGO + amount,
          } : item));
          toast({ type: "success", ...(lang === "bn" ? { lead: "Network staking awie", title: `· ${amount} VGO` } : { title: `${amount} VGO staked` }) });
        },
        distributeVgoPool: (amount: number, poolType = "Community Dividends") => {
          setVgoPool(prev => ({
            ...prev,
            totalPoolVGO: Math.max(0, prev.totalPoolVGO - amount),
            distributedToday: prev.distributedToday + amount,
            lastDistributionTime: "Just now",
          }));
          // Add reward to all active node wallets proportionally
          setVgoWallets(prev => prev.map(w => ({
            ...w,
            balanceVGO: w.balanceVGO + Math.round((amount / prev.length)),
            totalEarned: w.totalEarned + Math.round((amount / prev.length)),
          })));
          toast({ type: "success", ...(lang === "bn" ? { lead: "Wɔakyɛ network mfasoɔ no", title: `· ${amount} VGO` } : { title: `${amount} VGO shared` }) });
        },
        // 1. Marketing actions
        smsCampaigns,
        smsBalance,
        metaAdSync,
        sendSMSCampaign: (c: Omit<SMSCampaign, "id" | "date" | "status">) => {
          const id = `SMS-${Math.floor(100 + Math.random() * 900)}`;
          const newCamp: SMSCampaign = {
            ...c,
            id,
            date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
            status: "sent",
          };
          setSmsCampaigns(prev => [newCamp, ...prev]);
          // A message longer than 160 characters goes out as several SMS
          const parts = Math.max(1, Math.ceil((c.message || "").length / 160));
          setSmsBalance(prev => Math.max(0, prev - c.recipientCount * parts));
          toast({
            type: "success",
            lead: DEMO,
            title: lang === "bn" ? `Wɔamane SMS · ${c.recipientCount}` : `SMS sent to ${c.recipientCount} ${c.recipientCount === 1 ? "customer" : "customers"}`,
          });
        },
        updateMetaSync: (sync: Partial<MetaAdSync>) => {
          setMetaAdSync(prev => ({ ...prev, ...sync }));
          toast({ type: "success", lead: DEMO, title: lang === "bn" ? "Facebook nkabom ayɛ foforɔ" : "Facebook synced" });
        },
        topupSMSBalance: (credits: number, price: number, accountId: string) => {
          setSmsBalance(prev => prev + credits);
          addExpense({
            category: "Marketing",
            categoryBn: "Dawubɔ",
            amount: price,
            date: todayLabel(),
            paidFrom: accountId,
            note: `${credits} SMS`,
            type: "operational",
          });
          toast({
            type: "success",
            lead: DEMO,
            title: lang === "bn" ? `SMS ${credits} aka ho` : `${credits} SMS added`,
            undo: undoThis(),
            undone: "Purchase undone",
          });
        },

        // 2. Delivery Aggregator actions
        courierParcels,
        bookCourierParcel: (parcel: Omit<CourierParcel, "id" | "trackingCode" | "date" | "status" | "codSettled">) => {
          const id = `PAR-${Math.floor(900 + Math.random() * 100)}`;
          const prefix: Record<string, string> = { steadfast: "YNG", pathao: "BLT", redx: "GLV", ecourier: "SWF" };
          const trackingCode = `${prefix[parcel.courier] || "PCL"}-GH-${Math.floor(10000 + Math.random() * 90000)}`;
          const newParcel: CourierParcel = {
            ...parcel,
            id,
            trackingCode,
            date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
            status: "booked",
            codSettled: false,
          };
          setCourierParcels(prev => [newParcel, ...prev]);
          toast({ type: "success", lead: DEMO, title: lang === "bn" ? "Delivery parcel no akora so" : "Parcel booked" });
        },
        updateParcelStatus: (id: string, status: CourierParcel["status"]) => {
          setCourierParcels(prev => prev.map(p => p.id === id ? {
            ...p,
            status,
            codSettled: status === "delivered" ? true : p.codSettled,
          } : p));
          toast({ type: "success", title: lang === "bn" ? "Parcel gyinabea ayɛ foforɔ" : `Parcel ${status.replace("_", " ")}` });
        },

        // 3. Fintech, Banking & Loans actions
        bankApplications,
        smeLoanOffers,
        digitalPayments,
        paymentLinks,
        applyBankKYC: (bankName: string, accountType: BankAccountApplication["accountType"], nid: string, tradeLicense: string) => {
          const id = `BNK-${Math.floor(10 + Math.random() * 90)}`;
          const newApp: BankAccountApplication = {
            id,
            bankName,
            bankLogo: "🏦",
            accountType,
            nidNumber: nid,
            tradeLicense,
            // Whether they open it, and under which number, is for the bank to say
            status: "pending_kyc",
            kycProgress: 100,
          };
          setBankApplications(prev => [newApp, ...prev]);
          toast({ type: "success", lead: DEMO, title: lang === "bn" ? "Wɔamane wo abisadeɛ no" : "Application sent" });
        },
        applySMELoan: (offerId: string, amount: number) => {
          const offer = smeLoanOffers.find(off => off.id === offerId);
          if (!offer || offer.status === "disbursed" || !(amount > 0)) return;
          setSmeLoanOffers(prev => prev.map(off => off.id === offerId ? {
            ...off,
            status: "disbursed",
            activeLoanAmount: amount,
            paidInstallments: 0,
            totalInstallments: off.tenureMonths,
          } : off));
          // The money lands in the bank account, and the same amount is owed to the lender
          const acc = accounts.find(a => a.id === "bank") || accounts[0];
          if (acc) {
            setAccounts(prev => prev.map(a => (a.id === acc.id ? { ...a, balance: a.balance + amount, in: a.in + amount } : a)));
            logCash("in", `Loan received: ${offer.bankPartner}`, acc.name, amount);
          }
          post({ kind: acc ? "loan_in" : "capital_kind", amount, accountId: acc?.id, ref: offerId, party: offer.bankPartner, note: offer.bankPartner });
          toast({
            type: "success",
            lead: DEMO,
            title: lang === "bn" ? `Bosea ${formatCedi(amount)} aba` : `${formatCedi(amount)} loan received`,
            undo: undoThis(),
            undone: "Loan undone",
          });
        },
        createPaymentLink: (customerName: string, amount: number, purpose: string) => {
          const id = `PLK-${Math.floor(8800 + Math.random() * 100)}`;
          const shop = settings.shopName.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "shop";
          const linkUrl = `https://pay.haid.app/l/${shop}-${id.toLowerCase()}`;
          const newLink: PaymentLinkItem = {
            id,
            customerName,
            amount,
            linkUrl,
            purpose,
            createdDate: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
            status: "pending",
          };
          setPaymentLinks(prev => [newLink, ...prev]);
          toast({ type: "success", lead: DEMO, title: lang === "bn" ? "Akatua link ayɛ krado" : "Payment link ready" });
        },
        updatePaymentConfig: (config: Partial<DigitalPaymentConfig>) => {
          setDigitalPayments(prev => ({ ...prev, ...config }));
          toast({ type: "success", title: lang === "bn" ? "Akatua nhyehyɛeɛ no akora so" : "Payment settings saved" });
        },

        // 4. Reselling actions
        resellProducts,
        toggleResellProduct: (id: string, mySellingPrice?: number) => {
          const wasAdded = resellProducts.find(x => x.id === id)?.isAddedToStore;
          setResellProducts(prev => prev.map(p => {
            if (p.id === id) {
              const added = !p.isAddedToStore;
              const sellPrice = mySellingPrice || p.suggestedRetailPrice;
              const profit = sellPrice - p.wholesalePrice;
              return {
                ...p,
                isAddedToStore: added,
                mySellingPrice: added ? sellPrice : undefined,
                myProfit: added ? profit : undefined,
              };
            }
            return p;
          }));
          toast({
            type: "success",
            title: wasAdded
              ? lang === "bn" ? "Woayi afi wo dukan mu" : "Removed from your store"
              : lang === "bn" ? "Wɔde agu wo dukan mu" : "Added to your store",
          });
        },

        // 5. Storefront actions
        storefront,
        updateStorefront: (s: Partial<StorefrontConfig>) => {
          setStorefront(prev => ({ ...prev, ...s }));
          toast({ type: "success", title: lang === "bn" ? "Intanɛte dukan no akora so" : "Online store saved" });
        },

        // 6. Monitoring & Alerts actions
        monitoringRules,
        businessAlerts,
        toggleMonitoringRule: (id: string) => {
          setMonitoringRules(prev => prev.map(r => r.id === id ? { ...r, enabled: !r.enabled } : r));
          const wasOn = monitoringRules.find(r => r.id === id)?.enabled;
          toast({ type: "success", title: lang === "bn" ? "Nhwɛsoɔ mmara no ayɛ foforɔ" : wasOn ? "Alert turned off" : "Alert turned on" });
        },
        resolveBusinessAlert: (id: string) => {
          setBusinessAlerts(prev => prev.map(a => a.id === id ? { ...a, resolved: true } : a));
          toast({ type: "success", title: lang === "bn" ? "Wɔasiesie kɔkɔbɔ no" : "Alert resolved" });
        },

        settings,
        updateSettings,
        undoThis,
        isSearchOpen,
        setIsSearchOpen,
        quickModal,
        setQuickModal,
        tNum: (val: number | string | undefined | null) => formatNum(val, lang),
        formatTaka: (val: number | string | undefined | null) => formatTaka(val, lang),
        resetToDefaultData,
        ownShop,
        makeOwn,
        startEmpty,
        loadRecords,
        allRecords: () => latest.current,
        sendStock,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};
