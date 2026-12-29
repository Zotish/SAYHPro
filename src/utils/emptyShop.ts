/**
 * A shop with nothing in it yet, for an owner who starts with their own records
 * instead of the demo. Every list is there, so no demo record can stand in for
 * one that is missing.
 */

import type {
  BooksMeta, CashAccount, DigitalPaymentConfig, MetaAdSync, MonitoringRule, RestaurantTable, ShopSettings, StorefrontConfig, VGONetworkPool,
} from "../context/AppContext";
import type { RecordName } from "../sync/records.ts";

export interface ShopProfile {
  shopName: string;
  ownerName: string;
  phone: string;
  address?: string;
  businessType?: string;
}

const account = (id: string, name: string, nameBn: string, color: string, bg: string): CashAccount => ({ id, name, nameBn, balance: 0, color, bg, in: 0, out: 0 });

export const buildTables = (count: number): RestaurantTable[] =>
  Array.from({ length: Math.max(1, Math.min(40, count)) }, (_, i) => ({ id: i + 1, name: `Table ${i + 1}`, seats: i % 4 === 3 ? 6 : 4 }));

export const MONITORING_RULES: MonitoringRule[] = [
  { id: "RULE-01", name: "Low Stock Emergency Alert", nameBn: "Nneɛma a Aka Wɔ Fom Kɔkɔbɔ", type: "low_stock", enabled: true, thresholdValue: 5, channel: "sms" },
  { id: "RULE-02", name: "Customer Credit Aging (> 30 Days)", nameBn: "Aka a Akyɛ (> 30 Days)", type: "high_due", enabled: true, thresholdValue: 500, channel: "push" },
  { id: "RULE-03", name: "Cash Drawer Discrepancy Alert", nameBn: "Sika Fom Kɔkɔbɔ", type: "cash_discrepancy", enabled: true, thresholdValue: 50, channel: "whatsapp" },
  { id: "RULE-04", name: "Daily Automatic Closing Report", nameBn: "Da Koro Biara Amanneɛbɔ", type: "daily_profit_sms", enabled: true, thresholdValue: 0, channel: "sms" },
];

export function emptyRecords(profile: ShopProfile, now = new Date()): Record<RecordName, unknown> {
  const settings: ShopSettings = {
    shopName: profile.shopName,
    shopNameBn: profile.shopName,
    ownerName: profile.ownerName,
    businessType: profile.businessType || "Provisions & Grocery",
    phone: profile.phone,
    address: profile.address || "",
    currency: "₵",
    taxRate: 0,
    autoPrint: true,
    soundEnabled: true,
    smsReminderTemplate: `Dear [Name], friendly reminder that your outstanding balance at ${profile.shopName || "our shop"} is ₵[Amount]. Medaase (Thank you)!`,
    branch: "",
    cashDiscountMonthlyThreshold: 1000,
    nonCashDiscountMonthlyThreshold: 500,
    nonOpExpenseMonthlyThreshold: 2000,
  };
  const books: BooksMeta = { openingCapital: 0, openedAt: now.toISOString() };
  const metaAdSync: MetaAdSync = { catalogSynced: false, syncedProductsCount: 0, pixelId: "", pixelActive: false, adSpend: 0, conversions: 0 };
  const digitalPayments: DigitalPaymentConfig = {
    banglaQRActive: false, merchantQrString: "", bkashMerchantNumber: "", nagadMerchantNumber: "", paymentGatewayActive: false,
  };
  const storefront: StorefrontConfig = {
    subdomain: "", heroHeadline: profile.shopName, heroHeadlineBn: profile.shopName, heroSubheadline: "", heroSubheadlineBn: "",
    themeColor: "#16A34A", bannerImage: "🛒", logo: "", announcementText: "", announcementTextBn: "",
    showWhatsAppButton: false, whatsAppNumber: profile.phone, allowCOD: true, showReviews: false, featuredProductIds: [], published: false,
  };
  const vgoPool: VGONetworkPool = {
    totalPoolVGO: 0, distributedToday: 0, activeNetworkNodes: 0, communityDividendsRate: 0, networkVelocity: 0, lastDistributionTime: "",
  };
  return {
    products: [], batches: [], sales: [], customers: [], suppliers: [], purchases: [], expenses: [],
    accounts: [
      account("cash", "Cash Drawer", "Sika Pɔtee (Cash)", "#16A34A", "#F0FDF4"),
      account("bkash", "MTN MoMo", "MTN MoMo", "#EAB308", "#FEFCE8"),
      account("nagad", "Telecel Cash", "Telecel Cash", "#E11D48", "#FFF1F2"),
      account("rocket", "AT Money", "AT Money", "#0284C7", "#F0F9FF"),
      account("bank", "Bank", "Bank", "#1E3A8A", "#EFF6FF"),
    ],
    transactions: [], drawerCounts: [], employees: [], notifications: [], ledger: [], fixedAssets: [],
    menuItems: [], restaurantTables: buildTables(8), restaurantOrders: [], kitchenTickets: [], jobs: [], farmCrops: [],
    smsCampaigns: [], courierParcels: [], bankApplications: [], smeLoanOffers: [], paymentLinks: [], resellProducts: [],
    monitoringRules: MONITORING_RULES, businessAlerts: [], vgoContributions: [], vgoWallets: [],
    heldCarts: [], purchaseOrders: [], stockCounts: [], stockMoves: [], timeEntries: [], addOnSets: [], chatMessages: [],
    settings, books, vatPayments: {}, alertLog: {}, metaAdSync, digitalPayments, storefront, vgoPool, smsBalance: 0, messagesRead: [],
  };
}
