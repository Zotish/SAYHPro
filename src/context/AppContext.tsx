import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import {
  monthKey,
  monthRange,
  recordTime,
  inRange,
  evaluateThreshold,
  isNonOperationalExpense,
  saleHaggleReduction,
} from "../utils/erpCalculations";
import { toast } from "../components/Toast";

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
  // Products
  products: Product[];
  addProduct: (product: Omit<Product, "id" | "status">) => void;
  updateProduct: (id: number, product: Partial<Product>) => void;
  deleteProduct: (id: number) => void;
  adjustStock: (id: number, qtyDelta: number, reason: string) => void;

  // Sales
  sales: Sale[];
  currentInvoice: Sale | null;
  setCurrentInvoice: (sale: Sale | null) => void;
  completeSale: (saleData: Omit<Sale, "id" | "invoiceNo" | "date" | "time" | "status">) => Sale;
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
  /** Pay a supplier. Settles `purchaseId` if given, otherwise the supplier's unpaid orders oldest-first. */
  recordSupplierPayment: (supplierId: number, amount: number, accountId: string, purchaseId?: string) => void;

  // Purchases
  purchases: Purchase[];
  /** Records the purchase and returns the products whose cost changed (for price advice). */
  addPurchase: (purchase: { supplier: string; invoiceNo?: string; date: string; items: PurchaseItem[]; paid: number; paymentMethod: string }) => PriceChange[];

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
  settleRestaurantOrder: (orderId: string, payment: { paymentMethod: Sale["paymentMethod"]; discount: number; serviceChargePct: number; cashGiven?: number }) => Sale | null;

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
  addExpense: (expense: Omit<Expense, "id">) => void;
  deleteExpense: (id: string) => void;

  // Cash & Accounts
  accounts: CashAccount[];
  transactions: CashTransaction[];
  addCashDeposit: (accountId: string, amount: number, note: string) => void;
  transferCash: (fromId: string, toId: string, amount: number, note?: string) => void;

  // Employees
  employees: Employee[];
  addEmployee: (emp: Omit<Employee, "id" | "salesThisMonth" | "avatar" | "status">) => void;
  updateEmployee: (id: number, emp: Partial<Employee>) => void;
  deleteEmployee: (id: number) => void;
  paySalary: (empId: number, accountId: string) => void;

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
  topupSMSBalance: (amountCredits: number) => void;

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
}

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

const initialExpenses: Expense[] = [
  // This month
  seedExpense("EXP-1", "Salary", "Akatua / Salary", 4800, dayOfMonth(0, 1), "Cash Drawer", "Staff salary", "operational"),
  seedExpense("EXP-2", "Shop Rent", "Ofie Ka / Rent", 2500, dayOfMonth(0, 1, 11), "MTN MoMo", "Monthly shop rent - Osu Oxford St", "operational"),
  seedExpense("EXP-3", "Electricity", "Anyinam Ahooden / ECG", 550, dayOfMonth(0, 3), "MTN MoMo", "ECG prepaid meter recharge", "operational"),
  seedExpense("EXP-4", "Transport", "Akwantuo / Transport", 220, dayOfMonth(0, 4), "Cash Drawer", "Dispatch rider fuel & logistics", "operational"),
  seedExpense("EXP-5", "Marketing", "Dawubɔ / Marketing", 350, dayOfMonth(0, 5), "MTN MoMo", "Instagram & WhatsApp local promo", "operational"),
  seedExpense("EXP-6", "School Fees", "Sukuu Ka / School Fees", 1200, dayOfMonth(0, 3, 15), "MTN MoMo", "Children school fees", "non-operational"),
  seedExpense("EXP-7", "Family Support", "Abusua Mmoa / Family Support", 400, dayOfMonth(0, 6, 17), "Cash Drawer", "Family medical & home support", "non-operational"),
  // Last month
  seedExpense("EXP-8", "Salary", "Akatua / Salary", 4800, dayOfMonth(1, 1), "Cash Drawer", "Staff salary", "operational"),
  seedExpense("EXP-9", "Shop Rent", "Ofie Ka / Rent", 2500, dayOfMonth(1, 1, 11), "MTN MoMo", "Monthly shop rent - Osu Oxford St", "operational"),
  seedExpense("EXP-10", "Electricity", "Anyinam Ahooden / ECG", 520, dayOfMonth(1, 4), "MTN MoMo", "ECG prepaid meter recharge", "operational"),
  seedExpense("EXP-11", "Transport", "Akwantuo / Transport", 260, dayOfMonth(1, 9), "Cash Drawer", "Dispatch rider fuel", "operational"),
  seedExpense("EXP-12", "Maintenance", "Nsiesie / Maintenance", 120, dayOfMonth(1, 14), "Cash Drawer", "Store lighting & shelf fixing", "operational"),
  seedExpense("EXP-13", "Personal Withdrawal", "Sika a Woyii", 900, dayOfMonth(1, 12, 18), "Cash Drawer", "Owner took cash from the till", "non-operational"),
  seedExpense("EXP-14", "Donations & Gifts", "Akyɛdeɛ & Mmoa", 250, dayOfMonth(1, 20, 16), "Cash Drawer", "Funeral donation", "non-operational"),
];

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
      });
      invoice++;
    }
  }
  return list.reverse(); // newest first, like completeSale prepends
}

const initialSales: Sale[] = buildSeedSales();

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

const buildTables = (count: number): RestaurantTable[] =>
  Array.from({ length: Math.max(1, Math.min(40, count)) }, (_, i) => ({ id: i + 1, name: `Table ${i + 1}`, seats: i % 4 === 3 ? 6 : 4 }));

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
const initialMonitoringRules: MonitoringRule[] = [
  { id: "RULE-01", name: "Low Stock Emergency Alert", nameBn: "Nneɛma a Aka Wɔ Fom Kɔkɔbɔ", type: "low_stock", enabled: true, thresholdValue: 5, channel: "sms", lastTriggered: "Today, 09:15 AM" },
  { id: "RULE-02", name: "Customer Credit Aging (> 30 Days)", nameBn: "Aka a Akyɛ (> 30 Days)", type: "high_due", enabled: true, thresholdValue: 500, channel: "push", lastTriggered: "Yesterday" },
  { id: "RULE-03", name: "Cash Drawer Discrepancy Alert", nameBn: "Sika Fom Kɔkɔbɔ", type: "cash_discrepancy", enabled: true, thresholdValue: 50, channel: "whatsapp", lastTriggered: "3 days ago" },
  { id: "RULE-04", name: "Daily Automatic Closing Report", nameBn: "Da Koro Biara Amanneɛbɔ", type: "daily_profit_sms", enabled: true, thresholdValue: 0, channel: "sms", lastTriggered: "Yesterday, 10:00 PM" },
];

const initialBusinessAlerts: BusinessAlert[] = [
  { id: "ALT-01", ruleType: "low_stock", title: "Low Stock Alert: Ideal Milk 160g", titleBn: "Akorae Fom: Ideal Nufusuo", message: "Only 8 tins remaining in inventory. Please restock immediately.", messageBn: "Ideal Nufusuo aka 8 pɛ wɔ akorae. Tɔ bi bio ntɛm.", severity: "warning", time: "2 hours ago", resolved: false },
  { id: "ALT-02", ruleType: "high_due", title: "High Due Warning: Abena Osei (₵ 1,200)", titleBn: "Aka Kɛseɛ: Abena Osei (₵ 1,200)", message: "Credit overdue for more than 35 days. Send automated MoMo reminder.", messageBn: "Bosea a akyɛ boro nna 35. Mane MoMo nkaebɔ.", severity: "critical", time: "5 hours ago", resolved: false },
  { id: "ALT-03", ruleType: "daily_profit_sms", title: "Daily Sales Summary Dispatched", titleBn: "Da Biara Tɔn Nnoɔma Amanneɛbɔ", message: "Today's Net Profit summary SMS successfully delivered to Owner phone.", messageBn: "Ɛnnɛ mfasoɔ ho amanneɛbɔ akɔ wura no fon so.", severity: "info", time: "Yesterday", resolved: true },
];

function loadStored<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch {
    return fallback;
  }
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLang] = useState<"en" | "bn">("en");

  // Migration for Ghana localization
  if (typeof window !== "undefined") {
    try {
      const LOC_VERSION = "ghana_v6"; // v6: demo data dated relative to today + restaurant
      if (localStorage.getItem("dukan_loc_version") !== LOC_VERSION) {
        localStorage.setItem("dukan_loc_version", LOC_VERSION);
        localStorage.removeItem("dukan_products");
        localStorage.removeItem("dukan_sales");
        localStorage.removeItem("dukan_customers");
        localStorage.removeItem("dukan_suppliers");
        localStorage.removeItem("dukan_purchases");
        localStorage.removeItem("dukan_expenses");
        localStorage.removeItem("dukan_accounts");
        localStorage.removeItem("dukan_transactions");
        localStorage.removeItem("dukan_employees");
        localStorage.removeItem("dukan_notifications");
        localStorage.removeItem("dukan_settings");
        localStorage.removeItem("dukan_courier_parcels");
        localStorage.removeItem("dukan_bank_apps");
        localStorage.removeItem("dukan_loan_offers");
        localStorage.removeItem("dukan_digital_payments");
        localStorage.removeItem("dukan_payment_links");
        localStorage.removeItem("dukan_storefront");
        localStorage.removeItem("dukan_resell_products");
        localStorage.removeItem("dukan_monitoring_rules");
        localStorage.removeItem("dukan_business_alerts");
        localStorage.removeItem("dukan_menu_items");
        localStorage.removeItem("dukan_tables");
        localStorage.removeItem("dukan_restaurant_orders");
        localStorage.removeItem("dukan_kitchen_tickets");
        localStorage.removeItem("dukan_alert_log");
      }
    } catch {}
  }

  // Load from localStorage or defaults with auto-cleaning for short, understandable names
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_products");
      if (saved) {
        let parsed: Product[] = JSON.parse(saved);
        parsed = parsed.map(p => ({
          ...p,
          name: cleanProductName(p.name),
          nameBn: cleanProductNameBn(p.nameBn),
        }));
        if (!parsed.some(p => p.sku === "VEG-013" || p.name.toLowerCase().includes("potato"))) {
          parsed.unshift(initialProducts[0]);
        }
        try {
          localStorage.setItem("dukan_products", JSON.stringify(parsed));
        } catch {}
        return parsed;
      }
      return initialProducts;
    } catch {
      return initialProducts;
    }
  });

  const [sales, setSales] = useState<Sale[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_sales");
      return saved ? JSON.parse(saved) : initialSales;
    } catch {
      return initialSales;
    }
  });

  const [lastSaleIncome, setLastSaleIncome] = useState<number | null>(null);

  const [customers, setCustomers] = useState<Customer[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_customers");
      return saved ? JSON.parse(saved) : initialCustomers;
    } catch {
      return initialCustomers;
    }
  });

  const [suppliers, setSuppliers] = useState<Supplier[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_suppliers");
      return saved ? JSON.parse(saved) : initialSuppliers;
    } catch {
      return initialSuppliers;
    }
  });

  const [purchases, setPurchases] = useState<Purchase[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_purchases");
      return saved ? JSON.parse(saved) : initialPurchases;
    } catch {
      return initialPurchases;
    }
  });

  const [expenses, setExpenses] = useState<Expense[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_expenses");
      return saved ? JSON.parse(saved) : initialExpenses;
    } catch {
      return initialExpenses;
    }
  });

  const [accounts, setAccounts] = useState<CashAccount[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_accounts");
      return saved ? JSON.parse(saved) : initialAccounts;
    } catch {
      return initialAccounts;
    }
  });

  const [transactions, setTransactions] = useState<CashTransaction[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_transactions");
      return saved ? JSON.parse(saved) : initialTransactions;
    } catch {
      return initialTransactions;
    }
  });

  const [employees, setEmployees] = useState<Employee[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_employees");
      return saved ? JSON.parse(saved) : initialEmployees;
    } catch {
      return initialEmployees;
    }
  });

  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_notifications");
      return saved ? JSON.parse(saved) : initialNotifications;
    } catch {
      return initialNotifications;
    }
  });

  const [settings, setSettings] = useState<ShopSettings>(() => {
    try {
      const saved = localStorage.getItem("dukan_settings");
      return saved ? JSON.parse(saved) : initialSettings;
    } catch {
      return initialSettings;
    }
  });

  const [currentInvoice, setCurrentInvoice] = useState<Sale | null>(() => sales[0] || initialSales[0] || null);

  // Restaurant
  const [menuItems, setMenuItems] = useState<MenuItem[]>(() => loadStored("dukan_menu_items", initialMenuItems));
  const [restaurantTables, setRestaurantTables] = useState<RestaurantTable[]>(() => loadStored("dukan_tables", buildTables(8)));
  const [restaurantOrders, setRestaurantOrders] = useState<RestaurantOrder[]>(() => loadStored("dukan_restaurant_orders", []));
  const [kitchenTickets, setKitchenTickets] = useState<KitchenTicket[]>(() => loadStored("dukan_kitchen_tickets", []));

  // Which month each threshold alert already fired in ({ "cashDiscount:reached": "2026-11" }),
  // so an alert is raised once per month instead of on every sale.
  const [alertLog, setAlertLog] = useState<Record<string, string>>(() => loadStored("dukan_alert_log", {}));
  const [limitAlert, setLimitAlert] = useState<LimitAlert | null>(null);
  const [jobs, setJobs] = useState<Job[]>(() => loadStored("dukan_jobs", []));
  const [farmCrops, setFarmCrops] = useState<FarmCrop[]>(() => loadStored("dukan_farm_crops", []));
  const alertLogRef = useRef(alertLog);
  alertLogRef.current = alertLog;

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [quickModal, setQuickModal] = useState<string | null>(null);

  const [vgoContributions, setVgoContributions] = useState<VGOContribution[]>(() => {
    try {
      const saved = localStorage.getItem("vgo_contributions");
      return saved ? JSON.parse(saved) : initialVgoContributions;
    } catch {
      return initialVgoContributions;
    }
  });

  const [vgoWallets, setVgoWallets] = useState<VGOWallet[]>(() => {
    try {
      const saved = localStorage.getItem("vgo_wallets");
      return saved ? JSON.parse(saved) : initialVgoWallets;
    } catch {
      return initialVgoWallets;
    }
  });

  const [vgoPool, setVgoPool] = useState<VGONetworkPool>(() => {
    try {
      const saved = localStorage.getItem("vgo_pool");
      return saved ? JSON.parse(saved) : initialVgoPool;
    } catch {
      return initialVgoPool;
    }
  });

  // 1. Marketing State
  const [smsCampaigns, setSmsCampaigns] = useState<SMSCampaign[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_sms_campaigns");
      return saved ? JSON.parse(saved) : initialSmsCampaigns;
    } catch {
      return initialSmsCampaigns;
    }
  });
  const [smsBalance, setSmsBalance] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("dukan_sms_balance");
      return saved ? JSON.parse(saved) : 420;
    } catch {
      return 420;
    }
  });
  const [metaAdSync, setMetaAdSync] = useState<MetaAdSync>(() => {
    try {
      const saved = localStorage.getItem("dukan_meta_sync");
      return saved ? JSON.parse(saved) : initialMetaAdSync;
    } catch {
      return initialMetaAdSync;
    }
  });

  // 2. Delivery Aggregator State
  const [courierParcels, setCourierParcels] = useState<CourierParcel[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_courier_parcels");
      return saved ? JSON.parse(saved) : initialCourierParcels;
    } catch {
      return initialCourierParcels;
    }
  });

  // 3. Fintech, Banking & Loans State
  const [bankApplications, setBankApplications] = useState<BankAccountApplication[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_bank_apps");
      return saved ? JSON.parse(saved) : initialBankApplications;
    } catch {
      return initialBankApplications;
    }
  });
  const [smeLoanOffers, setSmeLoanOffers] = useState<SMELoanOffer[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_loan_offers");
      return saved ? JSON.parse(saved) : initialLoanOffers;
    } catch {
      return initialLoanOffers;
    }
  });
  const [digitalPayments, setDigitalPayments] = useState<DigitalPaymentConfig>(() => {
    try {
      const saved = localStorage.getItem("dukan_digital_payments");
      return saved ? JSON.parse(saved) : initialDigitalPayments;
    } catch {
      return initialDigitalPayments;
    }
  });
  const [paymentLinks, setPaymentLinks] = useState<PaymentLinkItem[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_payment_links");
      return saved ? JSON.parse(saved) : initialPaymentLinks;
    } catch {
      return initialPaymentLinks;
    }
  });

  // 4. Reselling State
  const [resellProducts, setResellProducts] = useState<ResellProduct[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_resell_products");
      return saved ? JSON.parse(saved) : initialResellProducts;
    } catch {
      return initialResellProducts;
    }
  });

  // 5. Storefront State
  const [storefront, setStorefront] = useState<StorefrontConfig>(() => {
    try {
      const saved = localStorage.getItem("dukan_storefront");
      return saved ? JSON.parse(saved) : initialStorefrontConfig;
    } catch {
      return initialStorefrontConfig;
    }
  });

  // 6. Monitoring & Alerts State
  const [monitoringRules, setMonitoringRules] = useState<MonitoringRule[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_monitoring_rules");
      return saved ? JSON.parse(saved) : initialMonitoringRules;
    } catch {
      return initialMonitoringRules;
    }
  });
  const [businessAlerts, setBusinessAlerts] = useState<BusinessAlert[]>(() => {
    try {
      const saved = localStorage.getItem("dukan_business_alerts");
      return saved ? JSON.parse(saved) : initialBusinessAlerts;
    } catch {
      return initialBusinessAlerts;
    }
  });

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("dukan_products", JSON.stringify(products));
      localStorage.setItem("dukan_sales", JSON.stringify(sales));
      localStorage.setItem("dukan_customers", JSON.stringify(customers));
      localStorage.setItem("dukan_suppliers", JSON.stringify(suppliers));
      localStorage.setItem("dukan_purchases", JSON.stringify(purchases));
      localStorage.setItem("dukan_expenses", JSON.stringify(expenses));
      localStorage.setItem("dukan_accounts", JSON.stringify(accounts));
      localStorage.setItem("dukan_transactions", JSON.stringify(transactions));
      localStorage.setItem("dukan_employees", JSON.stringify(employees));
      localStorage.setItem("dukan_notifications", JSON.stringify(notifications));
      localStorage.setItem("dukan_settings", JSON.stringify(settings));
      localStorage.setItem("vgo_contributions", JSON.stringify(vgoContributions));
      localStorage.setItem("vgo_wallets", JSON.stringify(vgoWallets));
      localStorage.setItem("vgo_pool", JSON.stringify(vgoPool));
      localStorage.setItem("dukan_sms_campaigns", JSON.stringify(smsCampaigns));
      localStorage.setItem("dukan_sms_balance", JSON.stringify(smsBalance));
      localStorage.setItem("dukan_meta_sync", JSON.stringify(metaAdSync));
      localStorage.setItem("dukan_courier_parcels", JSON.stringify(courierParcels));
      localStorage.setItem("dukan_bank_apps", JSON.stringify(bankApplications));
      localStorage.setItem("dukan_loan_offers", JSON.stringify(smeLoanOffers));
      localStorage.setItem("dukan_digital_payments", JSON.stringify(digitalPayments));
      localStorage.setItem("dukan_payment_links", JSON.stringify(paymentLinks));
      localStorage.setItem("dukan_resell_products", JSON.stringify(resellProducts));
      localStorage.setItem("dukan_storefront", JSON.stringify(storefront));
      localStorage.setItem("dukan_monitoring_rules", JSON.stringify(monitoringRules));
      localStorage.setItem("dukan_business_alerts", JSON.stringify(businessAlerts));
      localStorage.setItem("dukan_menu_items", JSON.stringify(menuItems));
      localStorage.setItem("dukan_tables", JSON.stringify(restaurantTables));
      localStorage.setItem("dukan_restaurant_orders", JSON.stringify(restaurantOrders));
      localStorage.setItem("dukan_kitchen_tickets", JSON.stringify(kitchenTickets));
      localStorage.setItem("dukan_alert_log", JSON.stringify(alertLog));
      localStorage.setItem("dukan_jobs", JSON.stringify(jobs));
      localStorage.setItem("dukan_farm_crops", JSON.stringify(farmCrops));
    } catch (e) {
      console.error("Storage error:", e);
    }
  }, [
    products, sales, customers, suppliers, purchases, expenses, accounts, transactions, employees,
    notifications, settings, vgoContributions, vgoWallets, vgoPool, smsCampaigns, smsBalance, metaAdSync,
    courierParcels, bankApplications, smeLoanOffers, digitalPayments, paymentLinks, resellProducts,
    storefront, monitoringRules, businessAlerts,
    menuItems, restaurantTables, restaurantOrders, kitchenTickets, alertLog, jobs, farmCrops
  ]);

  const updateProductStatus = (stock: number, min: number, type?: Product["type"]): Product["status"] => {
    if (type === "service") return "in-stock";
    if (stock <= 0) return "out-of-stock";
    if (stock <= min) return "low-stock";
    return "in-stock";
  };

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

  // Products Actions
  const addProduct = (p: Omit<Product, "id" | "status">) => {
    const id = Date.now();
    const status = updateProductStatus(p.stock, p.min, p.type);
    const newProduct: Product = { ...p, id, status };
    setProducts(prev => [newProduct, ...prev]);
    toast({
      type: "success",
      title: lang === "bn" ? "Wɔde Nnoɔma Foforɔ Aka Ho!" : "Product Added!",
      message: p.type === "service" ? p.name : `${p.name} (Stock: ${p.stock})`,
    });
  };

  const updateProduct = (id: number, p: Partial<Product>) => {
    setProducts(prev =>
      prev.map(item => {
        if (item.id === id) {
          const updated = { ...item, ...p };
          updated.status = updateProductStatus(updated.stock, updated.min, updated.type);
          return updated;
        }
        return item;
      })
    );
    toast({
      type: "info",
      title: lang === "bn" ? "Nnoɔma No Ayɛ Foforɔ!" : "Product Updated!",
    });
  };

  const deleteProduct = (id: number) => {
    const p = products.find(x => x.id === id);
    setProducts(prev => prev.filter(item => item.id !== id));
    toast({
      type: "error",
      title: lang === "bn" ? "Wɔapepa Nnoɔma No" : "Product Deleted",
      message: p?.name,
    });
  };

  const adjustStock = (id: number, qtyDelta: number, reason: string) => {
    setProducts(prev =>
      prev.map(item => {
        if (item.id === id) {
          const newStock = Math.max(0, item.stock + qtyDelta);
          return {
            ...item,
            stock: newStock,
            status: updateProductStatus(newStock, item.min, item.type),
          };
        }
        return item;
      })
    );
    toast({
      type: "success",
      title: lang === "bn" ? "Akorae Nnoɔma Asiesie Pɛpɛɛpɛ" : "Stock Adjusted",
      message: `${reason}: ${qtyDelta > 0 ? "+" : ""}${qtyDelta}`,
    });
  };

  /** Next invoice number after the highest one ever issued (deletes never reuse a number). */
  const nextInvoiceNumber = () => {
    const max = sales.reduce((m, s) => {
      const n = parseInt(s.invoiceNo.replace(/\D/g, ""), 10);
      return isNaN(n) ? m : Math.max(m, n);
    }, 1000);
    return `INV-${max + 1}`;
  };

  /**
   * Stock that leaves the shelf for a sale: paid + free units of goods, and the
   * recipe ingredients of restaurant dishes. Services take nothing.
   */
  const stockDeductionsFor = (items: SaleItem[]): Map<number, number> => {
    const out = new Map<number, number>();
    const add = (id: number, qty: number) => out.set(id, (out.get(id) || 0) + qty);
    items.forEach(i => {
      if (i.menuItemId !== undefined) {
        const dish = menuItems.find(m => m.id === i.menuItemId);
        dish?.recipe.forEach(r => add(r.productId, r.qty * i.qty));
        return;
      }
      const product =
        (i.productId !== undefined && products.find(p => p.id === i.productId)) ||
        products.find(p => p.name === i.name || (!!i.nameBn && p.nameBn === i.nameBn));
      if (!product || product.type === "service") return;
      add(product.id, (i.qty || 0) + (i.freeQty || 0));
    });
    return out;
  };

  // POS & Sale Action
  const completeSale = (saleData: Omit<Sale, "id" | "invoiceNo" | "date" | "time" | "status">): Sale => {
    const invoiceNumber = nextInvoiceNumber();
    const now = new Date();
    const dateStr = now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const timeStr = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

    const tax = settings.vatRegistered ? taxFromInclusiveTotal(saleData.grandTotal) : undefined;
    const newSale: Sale = {
      ...saleData,
      priceReduction: saleData.priceReduction ?? saleHaggleReduction(saleData),
      vat: tax ? tax.total : saleData.vat || 0,
      tax,
      orderType: saleData.orderType || "retail",
      id: `sale-${Date.now()}`,
      invoiceNo: invoiceNumber,
      date: dateStr,
      time: timeStr,
      createdAt: now.toISOString(),
      status: saleData.due > 0 ? (saleData.paid > 0 ? "partial" : "due") : "completed",
    };

    // 1. Deduct stock (paid + free units, recipe ingredients)
    const deductions = stockDeductionsFor(saleData.items);
    if (deductions.size > 0) {
      setProducts(prev =>
        prev.map(p => {
          const qty = deductions.get(p.id);
          if (!qty) return p;
          const newStock = Math.max(0, Math.round((p.stock - qty) * 1000) / 1000);
          return { ...p, stock: newStock, status: updateProductStatus(newStock, p.min, p.type) };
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

      const newTx: CashTransaction = {
        id: `TX-${Date.now()}`,
        type: "in",
        desc: `Sale ${invoiceNumber} — ${saleData.customer}`,
        descBn: `Tɔn Sika ${invoiceNumber}`,
        account: acc?.name || "Cash Drawer",
        amount: saleData.paid,
        time: `${timeStr} Today`,
        date: dateStr,
      };
      setTransactions(prev => [newTx, ...prev]);
    }

    // 3. Update Customer records if due or existing customer
    if (saleData.customer && saleData.customer !== "Walk-in" && saleData.customer !== "Walk-in Customer") {
      setCustomers(prev =>
        prev.map(c => {
          if (c.name.toLowerCase() === saleData.customer.toLowerCase() || (saleData.customerPhone && c.phone === saleData.customerPhone)) {
            return {
              ...c,
              totalPurchases: c.totalPurchases + saleData.grandTotal,
              due: c.due + saleData.due,
              visits: c.visits + 1,
              lastVisit: "Today",
              status: c.due + saleData.due > 0 ? "due" : c.status,
            };
          }
          return c;
        })
      );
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

    toast({
      type: "success",
      title: lang === "bn" ? "Wɔatɔ Nnoɔma Awie Pɛpɛɛpɛ!" : "Sale Completed Successfully!",
      message: `${invoiceNumber} · ₵${saleData.grandTotal.toLocaleString()}`,
    });

    return newSale;
  };

  // Customers Actions
  const addCustomer = (c: Omit<Customer, "id" | "totalPurchases" | "visits" | "lastVisit" | "rating" | "avatar"> & { totalPurchases?: number }) => {
    const id = Date.now();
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
    toast({
      type: "success",
      title: lang === "bn" ? "Wɔde Otɔfoɔ Foforɔ Aka Ho!" : "Customer Added!",
      message: c.name,
    });
  };

  const updateCustomer = (id: number, c: Partial<Customer>) => {
    setCustomers(prev => prev.map(item => (item.id === id ? { ...item, ...c } : item)));
    toast({ type: "info", title: lang === "bn" ? "Otɔfoɔ Nsɛm Ayɛ Foforɔ" : "Customer Updated" });
  };

  const deleteCustomer = (id: number) => {
    setCustomers(prev => prev.filter(item => item.id !== id));
    toast({ type: "error", title: lang === "bn" ? "Wɔapepa Otɔfoɔ No" : "Customer Deleted" });
  };

  const recordCustomerPayment = (customerId: number, amount: number, accountId: string, note?: string) => {
    const cust = customers.find(c => c.id === customerId);
    if (!cust) return;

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
    setTransactions(prev => [
      {
        id: `TX-${Date.now()}`,
        type: "in",
        desc: `Due Collected — ${cust.name}`,
        descBn: `Aka a Wɔagye — ${cust.nameBn || cust.name}`,
        account: accountId.toUpperCase(),
        amount: amount,
        time: "Today",
      },
      ...prev,
    ]);

    toast({
      type: "success",
      title: lang === "bn" ? "Sika a Wɔatua Agye!" : "Payment Collected!",
      message: `${cust.name}: ₵${amount.toLocaleString()} (Remaining Due: ₵${newDue.toLocaleString()})`,
    });
  };

  const addCustomerDue = (customerId: number, amount: number, note?: string) => {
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
    toast({
      type: "warning",
      title: lang === "bn" ? "Aka / Bosea Ahyɛ Mu" : "Due Recorded",
      message: `₵${amount.toLocaleString()}`,
    });
  };

  // Suppliers Actions
  const addSupplier = (sup: Omit<Supplier, "id" | "totalPurchases" | "paid" | "avatar">) => {
    const id = Date.now();
    const avatar = sup.name.slice(0, 1).toUpperCase();
    const newSup: Supplier = {
      ...sup,
      id,
      totalPurchases: sup.due,
      paid: 0,
      avatar,
    };
    setSuppliers(prev => [newSup, ...prev]);
    toast({
      type: "success",
      title: lang === "bn" ? "Wɔde Adwumawura Aka Ho!" : "Supplier Added!",
      message: sup.name,
    });
  };

  const recordSupplierPayment = (supplierId: number, amount: number, accountId: string, purchaseId?: string) => {
    const sup = suppliers.find(s => s.id === supplierId);
    if (!sup) return;

    // Settle orders too: the chosen one, or this supplier's unpaid orders oldest-first
    setPurchases(prev => {
      const settle = (p: Purchase, pay: number): Purchase => {
        const paid = Math.min(p.total, p.paid + pay);
        const due = Math.max(0, p.total - paid);
        return { ...p, paid, due, status: due <= 0 ? "paid" : paid > 0 ? "partial" : "credit" };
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

    // Deduct cash from account
    setAccounts(prev =>
      prev.map(a =>
        a.id === accountId
          ? { ...a, balance: Math.max(0, a.balance - amount), out: a.out + amount }
          : a
      )
    );

    setTransactions(prev => [
      {
        id: `TX-${Date.now()}`,
        type: "out",
        desc: `Supplier Payment — ${sup.name}`,
        descBn: `Adwumawura Akatua — ${sup.nameBn || sup.name}`,
        account: accountId.toUpperCase(),
        amount: amount,
        time: "Today",
      },
      ...prev,
    ]);

    toast({
      type: "success",
      title: lang === "bn" ? "Wɔatua Agorɔfoɔ No Ka!" : "Supplier Paid!",
      message: `${sup.name}: ₵${amount.toLocaleString()}`,
    });
  };

  // Purchases Actions
  const addPurchase = (purchase: {
    supplier: string;
    invoiceNo?: string;
    date: string;
    items: PurchaseItem[];
    paid: number;
    paymentMethod: string;
  }): PriceChange[] => {
    const totalCost = purchase.items.reduce((sum, item) => sum + item.qty * item.cost, 0);
    const dueAmount = Math.max(0, totalCost - purchase.paid);
    const nextId = purchases.reduce((m, x) => {
      const n = parseInt(x.id.replace(/\D/g, ""), 10);
      return isNaN(n) ? m : Math.max(m, n);
    }, 1000) + 1;
    const purchaseId = `PUR-${nextId}`;

    const newPurchase: Purchase = {
      id: purchaseId,
      supplier: purchase.supplier,
      date: purchase.date || new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      items: purchase.items,
      itemCount: purchase.items.length,
      total: totalCost,
      paid: purchase.paid,
      due: dueAmount,
      status: dueAmount === 0 ? "paid" : purchase.paid > 0 ? "partial" : "credit",
      invoiceNo: purchase.invoiceNo,
    };

    // 1. Add stock and take the new cost as the product's buying price.
    //    Cost changes are returned so the screen can offer a new selling price.
    const changes: PriceChange[] = [];
    const byId = new Map<number, { qty: number; cost: number }>();
    purchase.items.forEach(pItem => {
      const match = products.find(p => p.name.toLowerCase() === pItem.product.toLowerCase());
      if (!match) return;
      const prev = byId.get(match.id);
      byId.set(match.id, { qty: (prev?.qty || 0) + pItem.qty, cost: pItem.cost });
    });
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
          status: updateProductStatus(newStock, p.min, p.type),
        };
      })
    );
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
      const acc = accounts.find(a => a.id === purchase.paymentMethod || a.name === purchase.paymentMethod);
      setAccounts(prev =>
        prev.map(a =>
          a.id === acc?.id
            ? { ...a, balance: Math.max(0, a.balance - purchase.paid), out: a.out + purchase.paid }
            : a
        )
      );

      setTransactions(prev => [
        {
          id: `TX-${Date.now()}`,
          type: "out",
          desc: `Stock Purchase — ${purchase.supplier}`,
          descBn: `Akorae Nnoɔma a Wɔatɔ — ${purchase.supplier}`,
          account: acc?.name || purchase.paymentMethod,
          amount: purchase.paid,
          time: "Today",
        },
        ...prev,
      ]);
    }

    // 3. Update supplier totals (the full purchase, not only the unpaid part)
    setSuppliers(prev =>
      prev.map(s =>
        s.name.toLowerCase() === purchase.supplier.toLowerCase()
          ? {
              ...s,
              totalPurchases: s.totalPurchases + totalCost,
              due: s.due + dueAmount,
              paid: s.paid + purchase.paid,
            }
          : s
      )
    );

    setPurchases(prev => [newPurchase, ...prev]);

    toast({
      type: "success",
      title: lang === "bn" ? "Nnoɔma a Wɔatɔ Awie!" : "Purchase Recorded!",
      message: `${purchaseId} · ₵${totalCost.toLocaleString()}`,
    });
    return changes;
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
    const id = `EXP-${Date.now()}`;
    const parsed = new Date(expense.date);
    const createdAt = expense.createdAt || (isNaN(parsed.getTime()) ? new Date() : parsed).toISOString();
    const newExp: Expense = { ...expense, id, createdAt };
    const acc = accountFor(expense.paidFrom);

    setAccounts(prev =>
      prev.map(a =>
        a.id === acc?.id
          ? { ...a, balance: Math.max(0, a.balance - expense.amount), out: a.out + expense.amount }
          : a
      )
    );

    setTransactions(prev => [
      {
        id: `TX-${Date.now()}`,
        type: "out",
        desc: `Expense: ${expense.category} — ${expense.note || ""}`,
        descBn: `Ka: ${expense.categoryBn || expense.category}`,
        account: acc?.name || expense.paidFrom,
        amount: expense.amount,
        time: "Today",
        date: expense.date,
      },
      ...prev,
    ]);

    setExpenses(prev => [newExp, ...prev]);

    // Personal / family spending limit — this calendar month only.
    // The popup shows every time spending is at 80%+; the notification goes out once a month.
    if (isNonOperationalExpense(newExp) && inRange(new Date(createdAt).getTime(), monthRange())) {
      checkPersonalLimit(undefined, [...expenses, newExp]);
    }

    toast({
      type: "success",
      title: lang === "bn" ? "Ka a Wɔabɔ Ahyɛ Mu!" : "Expense Added!",
      message: `${expense.category}: ₵${expense.amount.toLocaleString()}`,
    });
  };

  const deleteExpense = (id: string) => {
    const exp = expenses.find(e => e.id === id);
    setExpenses(prev => prev.filter(e => e.id !== id));
    // Put the money back into the account it was paid from
    if (exp) {
      const acc = accountFor(exp.paidFrom);
      if (acc) {
        setAccounts(prev =>
          prev.map(a => (a.id === acc.id ? { ...a, balance: a.balance + exp.amount, out: Math.max(0, a.out - exp.amount) } : a))
        );
      }
    }
    toast({ type: "info", title: lang === "bn" ? "Wɔapepa Ka No" : "Expense Deleted" });
  };

  // Cash & Accounts Actions
  const addCashDeposit = (accountId: string, amount: number, note: string) => {
    setAccounts(prev =>
      prev.map(a =>
        a.id === accountId
          ? { ...a, balance: a.balance + amount, in: a.in + amount }
          : a
      )
    );

    setTransactions(prev => [
      {
        id: `TX-${Date.now()}`,
        type: "in",
        desc: `Deposit: ${note || "Cash Added"}`,
        descBn: `Hyɛ Sika Mu: ${note || "Sika (Cash) Ka ho"}`,
        account: accountId.toUpperCase(),
        amount: amount,
        time: "Today",
      },
      ...prev,
    ]);

    toast({
      type: "success",
      title: lang === "bn" ? "Sika a Wɔde Ahyɛ Mu Awie!" : "Cash Deposit Successful!",
      message: `₵${amount.toLocaleString()}`,
    });
  };

  const transferCash = (fromId: string, toId: string, amount: number, note?: string) => {
    const fromAcc = accounts.find(a => a.id === fromId);
    if (!fromAcc || fromAcc.balance < amount) {
      toast({
        type: "error",
        title: lang === "bn" ? "Sika Nso!" : "Insufficient Balance!",
        message: `${fromAcc?.name} balance is ₵${fromAcc?.balance.toLocaleString()}`,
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

    setTransactions(prev => [
      {
        id: `TX-${Date.now()}`,
        type: "transfer",
        desc: `${fromAcc.name} → ${toAcc?.name} Transfer`,
        descBn: `${fromAcc.nameBn} kɔ ${toAcc?.nameBn}`,
        account: `${fromId.toUpperCase()} → ${toId.toUpperCase()}`,
        amount: amount,
        time: "Today",
      },
      ...prev,
    ]);

    toast({
      type: "success",
      title: lang === "bn" ? "Wɔatwe Sika No Awie!" : "Transfer Completed!",
      message: `₵${amount.toLocaleString()} from ${fromAcc.name} to ${toAcc?.name}`,
    });
  };

  // Employees Actions
  const addEmployee = (emp: Omit<Employee, "id" | "salesThisMonth" | "avatar" | "status">) => {
    const id = Date.now();
    const avatar = emp.nameBn ? emp.nameBn.slice(0, 1) : emp.name.slice(0, 1);
    const newEmp: Employee = {
      ...emp,
      id,
      salesThisMonth: 0,
      avatar,
      status: "active",
    };
    setEmployees(prev => [...prev, newEmp]);
    toast({
      type: "success",
      title: lang === "bn" ? "Wɔde Adwumayɛfoɔ Aka Ho!" : "Employee Added!",
      message: emp.name,
    });
  };

  const updateEmployee = (id: number, emp: Partial<Employee>) => {
    setEmployees(prev => prev.map(item => (item.id === id ? { ...item, ...emp } : item)));
    toast({ type: "info", title: lang === "bn" ? "Adwumayɛfoɔ Nsɛm Ayɛ Foforɔ" : "Employee Updated" });
  };

  const deleteEmployee = (id: number) => {
    setEmployees(prev => prev.filter(item => item.id !== id));
    toast({ type: "error", title: lang === "bn" ? "Wɔapepa Adwumayɛfoɔ No" : "Employee Deleted" });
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
      title: lang === "bn" ? "Wɔatua Akatua Awie!" : "Salary Paid Successfully!",
      message: `${emp.name}: ₵${emp.salary.toLocaleString()}`,
    });
  };

  // Notifications Actions
  const markNotificationRead = (id: number) => {
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    toast({ type: "info", title: lang === "bn" ? "Wɔakenkan Nkaebɔ Nyinaa" : "All notifications marked as read" });
  };

  const clearNotifications = () => {
    setNotifications([]);
    toast({ type: "info", title: lang === "bn" ? "Wɔapepa Nkaebɔ Nyinaa" : "All notifications cleared" });
  };

  const addNotification = (item: Omit<NotificationItem, "id" | "time" | "read">) => {
    const id = Date.now();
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
      toast({ type: "info", title: lang === "bn" ? "Aduane No Ayɛ Foforɔ" : "Menu item updated", message: item.name });
    } else {
      setMenuItems(prev => [...prev, { ...item, id: Date.now() }]);
      toast({ type: "success", title: lang === "bn" ? "Aduane Foforɔ Aka Ho" : "Menu item added", message: item.name });
    }
  };

  const deleteMenuItem = (id: number) => {
    setMenuItems(prev => prev.filter(m => m.id !== id));
    toast({ type: "info", title: lang === "bn" ? "Wɔapepa Aduane No" : "Menu item removed" });
  };

  const setTableCount = (count: number) => {
    setRestaurantTables(buildTables(count));
    toast({ type: "success", title: lang === "bn" ? "Pon Dodoɔ Asesa" : "Tables updated", message: `${Math.max(1, Math.min(40, count))} tables` });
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
      id: `ORD-${Date.now()}`,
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
      toast({ type: "info", title: lang === "bn" ? "Biribiara Nni Hɔ Sɛ Wɔde Bɛkɔ" : "Nothing new to send" });
      return;
    }
    const ticket: KitchenTicket = {
      id: `KOT-${Date.now()}`,
      orderId,
      ticketNo: order.ticketNo,
      label: orderLabel(order),
      items: unsent.map(l => ({ name: l.name, qty: l.qty, note: l.note })),
      status: "new",
      createdAt: new Date().toISOString(),
    };
    setKitchenTickets(prev => [...prev, ticket]);
    setRestaurantOrders(prev => prev.map(o => (o.id === orderId ? { ...o, lines: o.lines.map(l => ({ ...l, sent: true })) } : o)));
    toast({ type: "success", title: lang === "bn" ? "Akɔ Gyaadeɛ" : "Sent to kitchen", message: `${ticket.label} · ${unsent.reduce((s, l) => s + l.qty, 0)} items` });
  };

  const setTicketStatus = (ticketId: string, status: KitchenStatus) => {
    setKitchenTickets(prev =>
      status === "served" ? prev.filter(t => t.id !== ticketId) : prev.map(t => (t.id === ticketId ? { ...t, status } : t))
    );
  };

  const cancelRestaurantOrder = (orderId: string) => {
    setRestaurantOrders(prev => prev.filter(o => o.id !== orderId));
    setKitchenTickets(prev => prev.filter(t => t.orderId !== orderId));
    toast({ type: "info", title: lang === "bn" ? "Wɔagyae Order No" : "Order cancelled" });
  };

  const settleRestaurantOrder = (
    orderId: string,
    payment: { paymentMethod: Sale["paymentMethod"]; discount: number; serviceChargePct: number; cashGiven?: number }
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
      customer: order.customer,
      customerPhone: order.customerPhone,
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
      { id: Date.now(), name: n, nameBn: n, phone: phone || "", totalPurchases: 0, due: 0, visits: 0, lastVisit: "Today", rating: 5, avatar: n.slice(0, 1).toUpperCase(), status: "new" },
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
      id: `JOB-${Date.now()}`,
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

  const deleteJob = (id: string) => setJobs(prev => prev.filter(j => j.id !== id));

  // ---------- Farm ----------
  const addFarmCrop: AppContextType["addFarmCrop"] = c => {
    const crop: FarmCrop = { ...c, id: `CROP-${Date.now()}`, costs: [], harvests: [], sold: [], createdAt: new Date().toISOString() };
    setFarmCrops(prev => [crop, ...prev]);
    return crop;
  };

  const updateFarmCrop = (id: string, patch: Partial<FarmCrop>) =>
    setFarmCrops(prev => prev.map(c => (c.id === id ? { ...c, ...patch } : c)));

  /** Seed, fertiliser, labour… kept on the crop and booked as a business expense. */
  const addFarmCost: AppContextType["addFarmCost"] = (cropId, cost) => {
    const crop = farmCrops.find(c => c.id === cropId);
    if (!crop || cost.amount <= 0) return;
    const entry: FarmCost = { id: `FC-${Date.now()}`, label: cost.label, amount: r2m(cost.amount), date: todayLabel() };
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
    const entry: FarmHarvest = { id: `FH-${Date.now()}`, qty: r2m(qty), date: todayLabel() };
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
    const entry: FarmSale = { id: `FS-${Date.now()}`, qty: r2m(s.qty), amount, date: todayLabel(), buyer: s.buyer };
    setFarmCrops(prev => prev.map(c => (c.id === cropId ? { ...c, sold: [entry, ...c.sold] } : c)));
    return sale;
  };

  const deleteFarmCrop = (id: string) => setFarmCrops(prev => prev.filter(c => c.id !== id));

  // Settings Actions
  const updateSettings = (s: Partial<ShopSettings>) => {
    setSettings(prev => ({ ...prev, ...s }));
    toast({
      type: "success",
      title: lang === "bn" ? "Nhyehyɛeɛ No Akora So!" : "Settings Saved!",
    });
  };

  const resetToDefaultData = () => {
    setProducts(initialProducts);
    setSales(initialSales);
    setCustomers(initialCustomers);
    setSuppliers(initialSuppliers);
    setPurchases(initialPurchases);
    setExpenses(initialExpenses);
    setAccounts(initialAccounts);
    setTransactions(initialTransactions);
    setEmployees(initialEmployees);
    setNotifications(initialNotifications);
    setSettings(initialSettings);
    setCurrentInvoice(initialSales[0]);
    setMenuItems(initialMenuItems);
    setRestaurantTables(buildTables(8));
    setRestaurantOrders([]);
    setKitchenTickets([]);
    setAlertLog({});
    toast({ type: "info", title: "Demo Data Reset to Defaults" });
  };

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        products,
        addProduct,
        updateProduct,
        deleteProduct,
        adjustStock,
        sales,
        currentInvoice,
        setCurrentInvoice,
        completeSale,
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
        recordSupplierPayment,
        purchases,
        addPurchase,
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
        accounts,
        transactions,
        addCashDeposit,
        transferCash,
        employees,
        addEmployee,
        updateEmployee,
        deleteEmployee,
        paySalary,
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
          toast({
            type: "success",
            title: lang === "bn" ? "Wɔakyerɛw Wo Mmoa Pɛpɛɛpɛ!" : "Contribution Recorded & Impact Recognized!",
            message: `${c.action} (+${c.vgoRewarded} VGO Value Units)`,
          });
        },
        transferVgoValue: (fromWalletId: string, toWalletId: string, amount: number, note?: string) => {
          const fromW = vgoWallets.find(w => w.id === fromWalletId);
          if (!fromW || fromW.balanceVGO < amount) {
            toast({
              type: "error",
              title: lang === "bn" ? "Sika a Aka Nso!" : "Insufficient VGO Balance",
              message: "Cannot transfer more than available wallet balance.",
            });
            return;
          }
          setVgoWallets(prev => prev.map(w => {
            if (w.id === fromWalletId) return { ...w, balanceVGO: w.balanceVGO - amount };
            if (w.id === toWalletId) return { ...w, balanceVGO: w.balanceVGO + amount };
            return w;
          }));
          toast({
            type: "success",
            title: lang === "bn" ? "Wɔatwe Sika No Awie Pɛpɛɛpɛ!" : "Value Transferred Successfully!",
            message: `${amount} VGO moved across network (${note || "Direct Settlement"}).`,
          });
        },
        stakeVgoTokens: (walletId: string, amount: number) => {
          const w = vgoWallets.find(w => w.id === walletId);
          if (!w || w.balanceVGO < amount) return;
          setVgoWallets(prev => prev.map(item => item.id === walletId ? {
            ...item,
            balanceVGO: item.balanceVGO - amount,
            stakedVGO: item.stakedVGO + amount,
          } : item));
          toast({
            type: "success",
            title: lang === "bn" ? "Network Staking Awie Pɛpɛɛpɛ!" : "Network Staking Completed!",
            message: `${amount} VGO staked for collective yield sharing.`,
          });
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
          toast({
            type: "success",
            title: lang === "bn" ? "Wɔakyɛ Network Mfasoɔ No Awie!" : "Network Value Shared!",
            message: `${amount} VGO distributed across connected nodes (${poolType}).`,
          });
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
            title: lang === "bn" ? "Wɔamane SMS Kampaen No!" : "SMS Campaign Sent!",
            message: `Sent to ${c.recipientCount} customers.`,
          });
        },
        updateMetaSync: (sync: Partial<MetaAdSync>) => {
          setMetaAdSync(prev => ({ ...prev, ...sync }));
          toast({
            type: "success",
            title: lang === "bn" ? "Meta / Facebook Nkabom Ayɛ Foforɔ!" : "Meta / Facebook Sync Updated!",
            message: "Catalog & Pixel settings synchronized.",
          });
        },
        topupSMSBalance: (credits: number) => {
          setSmsBalance(prev => prev + credits);
          toast({
            type: "success",
            title: lang === "bn" ? "SMS Sika No Akɔ Mu Pɛpɛɛpɛ!" : "SMS Balance Recharged!",
            message: `+${credits} SMS added to account.`,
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
          toast({
            type: "success",
            title: lang === "bn" ? "Delivery Parcel No Akora So!" : "Courier Parcel Booked!",
            message: `Tracking: ${trackingCode} (${parcel.courier.toUpperCase()})`,
          });
        },
        updateParcelStatus: (id: string, status: CourierParcel["status"]) => {
          setCourierParcels(prev => prev.map(p => p.id === id ? {
            ...p,
            status,
            codSettled: status === "delivered" ? true : p.codSettled,
          } : p));
          toast({
            type: "success",
            title: lang === "bn" ? "Parcel Gyinabea Ayɛ Foforɔ!" : "Parcel Status Updated!",
            message: `Status updated to ${status}.`,
          });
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
            status: "approved",
            accountNumber: `209489${Math.floor(100000 + Math.random() * 900000)}`,
            kycProgress: 100,
          };
          setBankApplications(prev => [newApp, ...prev]);
          toast({
            type: "success",
            title: lang === "bn" ? "Digital Sikakorabea Akawnt No Reyɛ Adwuma!" : "Digital Bank Account Activated!",
            message: `${bankName} A/C: ${newApp.accountNumber}`,
          });
        },
        applySMELoan: (offerId: string, amount: number) => {
          setSmeLoanOffers(prev => prev.map(off => off.id === offerId ? {
            ...off,
            status: "disbursed",
            activeLoanAmount: amount,
            paidInstallments: 0,
          } : off));
          toast({
            type: "success",
            title: lang === "bn" ? "SME Bosea Akɔ Sikakorabea!" : "SME Loan Disbursed!",
            message: `₵${amount.toLocaleString()} credited to your Business Bank Account.`,
          });
        },
        createPaymentLink: (customerName: string, amount: number, purpose: string) => {
          const id = `PLK-${Math.floor(8800 + Math.random() * 100)}`;
          const linkUrl = `https://pay.haid.app/l/kofi-${id.toLowerCase()}`;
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
          toast({
            type: "success",
            title: lang === "bn" ? "Akatua Link Ayɛ Krado!" : "Payment Link Created!",
            message: `Link ready for ${customerName} (₵${amount.toLocaleString()}).`,
          });
        },
        updatePaymentConfig: (config: Partial<DigitalPaymentConfig>) => {
          setDigitalPayments(prev => ({ ...prev, ...config }));
          toast({
            type: "success",
            title: lang === "bn" ? "Akatua Nhyehyɛeɛ No Akora So!" : "Digital Payment Settings Saved!",
            message: "GhQR & MoMo merchant gateway updated.",
          });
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
          toast({
            type: "success",
            title: lang === "bn" ? "Intanɛte Dukan No Akora So!" : "Online Storefront Updated!",
            message: "Live website preview updated.",
          });
        },

        // 6. Monitoring & Alerts actions
        monitoringRules,
        businessAlerts,
        toggleMonitoringRule: (id: string) => {
          setMonitoringRules(prev => prev.map(r => r.id === id ? { ...r, enabled: !r.enabled } : r));
          toast({
            type: "success",
            title: lang === "bn" ? "Nhwɛsoɔ Mmara No Ayɛ Foforɔ!" : "Monitoring Rule Toggled!",
            message: "Alert trigger rule updated.",
          });
        },
        resolveBusinessAlert: (id: string) => {
          setBusinessAlerts(prev => prev.map(a => a.id === id ? { ...a, resolved: true } : a));
          toast({
            type: "success",
            title: lang === "bn" ? "Wɔasiesie Kɔkɔbɔ No!" : "Alert Resolved!",
            message: "Marked as resolved.",
          });
        },

        settings,
        updateSettings,
        isSearchOpen,
        setIsSearchOpen,
        quickModal,
        setQuickModal,
        tNum: (val: number | string | undefined | null) => formatNum(val, lang),
        formatTaka: (val: number | string | undefined | null) => formatTaka(val, lang),
        resetToDefaultData,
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
