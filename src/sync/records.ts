/**
 * Everything one shop is made of: each list and each setting, the name it is
 * saved under, and how two phones that changed it at the same time are brought
 * together. The app, the backup file and the server all read this one table.
 */

export interface ListRule {
  /** The name it is saved under on the phone. */
  key: string;
  /** New records go on top of the list. */
  newestFirst?: true;
  /**
   * Amounts that move up and down. When two phones both sell from an item, each
   * sends how much it took, and both count. Any other field takes the last value.
   */
  adds?: readonly string[];
}

export const LISTS = {
  products: { key: "dukan_products", newestFirst: true, adds: ["stock"] },
  batches: { key: "dukan_batches", newestFirst: true, adds: ["qty"] },
  sales: { key: "dukan_sales", newestFirst: true },
  customers: { key: "dukan_customers", newestFirst: true, adds: ["due", "totalPurchases", "visits", "points"] },
  suppliers: { key: "dukan_suppliers", newestFirst: true, adds: ["due", "paid", "totalPurchases"] },
  purchases: { key: "dukan_purchases", newestFirst: true, adds: ["paid", "due"] },
  expenses: { key: "dukan_expenses", newestFirst: true },
  accounts: { key: "dukan_accounts", adds: ["balance", "in", "out"] },
  transactions: { key: "dukan_transactions", newestFirst: true },
  drawerCounts: { key: "dukan_drawer_counts", newestFirst: true },
  employees: { key: "dukan_employees", adds: ["salesThisMonth"] },
  notifications: { key: "dukan_notifications", newestFirst: true },
  ledger: { key: "dukan_ledger", newestFirst: true },
  fixedAssets: { key: "dukan_fixed_assets", newestFirst: true },
  menuItems: { key: "dukan_menu_items" },
  restaurantTables: { key: "dukan_tables" },
  restaurantOrders: { key: "dukan_restaurant_orders" },
  kitchenTickets: { key: "dukan_kitchen_tickets" },
  jobs: { key: "dukan_jobs", newestFirst: true, adds: ["paid"] },
  farmCrops: { key: "dukan_farm_crops", newestFirst: true },
  smsCampaigns: { key: "dukan_sms_campaigns", newestFirst: true },
  courierParcels: { key: "dukan_courier_parcels", newestFirst: true },
  bankApplications: { key: "dukan_bank_apps", newestFirst: true },
  smeLoanOffers: { key: "dukan_loan_offers" },
  paymentLinks: { key: "dukan_payment_links", newestFirst: true },
  resellProducts: { key: "dukan_resell_products" },
  monitoringRules: { key: "dukan_monitoring_rules" },
  businessAlerts: { key: "dukan_business_alerts", newestFirst: true },
  vgoContributions: { key: "vgo_contributions", newestFirst: true },
  vgoWallets: { key: "vgo_wallets", adds: ["balanceVGO", "stakedVGO", "totalEarned"] },
  heldCarts: { key: "dukan_held_carts", newestFirst: true },
  purchaseOrders: { key: "dukan_purchase_orders", newestFirst: true },
  stockCounts: { key: "dukan_stock_counts", newestFirst: true },
  stockMoves: { key: "dukan_stock_moves", newestFirst: true },
  timeEntries: { key: "dukan_time_entries", newestFirst: true },
  addOnSets: { key: "dukan_add_ons" },
  chatMessages: { key: "dukan_chat_messages", newestFirst: true },
} as const satisfies Record<string, ListRule>;

/** What there is one of, a set of fields rather than a list. */
export const SINGLES = {
  settings: { key: "dukan_settings" },
  books: { key: "dukan_books" },
  vatPayments: { key: "dukan_vat_payments" },
  alertLog: { key: "dukan_alert_log" },
  metaAdSync: { key: "dukan_meta_sync" },
  digitalPayments: { key: "dukan_digital_payments" },
  storefront: { key: "dukan_storefront" },
  vgoPool: { key: "vgo_pool", adds: ["totalPoolVGO", "distributedToday"] },
  smsBalance: { key: "dukan_sms_balance", adds: ["value"] },
  messagesRead: { key: "dukan_messages_read" },
} as const satisfies Record<string, Omit<ListRule, "newestFirst">>;

export type ListName = keyof typeof LISTS;
export type SingleName = keyof typeof SINGLES;
export type RecordName = ListName | SingleName;

export const LIST_NAMES = Object.keys(LISTS) as ListName[];
export const SINGLE_NAMES = Object.keys(SINGLES) as SingleName[];
export const RECORD_NAMES: RecordName[] = [...LIST_NAMES, ...SINGLE_NAMES];

export const isList = (name: string): name is ListName => (LIST_NAMES as string[]).includes(name);
export const isSingle = (name: string): name is SingleName => (SINGLE_NAMES as string[]).includes(name);
export const ruleOf = (name: RecordName): ListRule => (isList(name) ? LISTS[name] : SINGLES[name]);
export const keyOf = (name: RecordName): string => ruleOf(name).key;

const BY_KEY = new Map(RECORD_NAMES.map(name => [keyOf(name), name]));
/** Which record is saved under this name on the phone, if any. */
export const nameOfKey = (key: string): RecordName | undefined => BY_KEY.get(key);

export type Row = { id: string | number } & Record<string, unknown>;
export type Fields = Record<string, unknown>;

/** A single as a set of fields. Two of them are kept simpler on the phone: a number, and a list of names. */
export function asFields(name: SingleName, value: unknown): Fields {
  if (name === "smsBalance") return { value };
  if (name === "messagesRead") return Object.fromEntries((value as string[]).map(id => [id, true]));
  return value as Fields;
}
export function fromFields(name: SingleName, fields: Fields): unknown {
  if (name === "smsBalance") return Number(fields.value) || 0;
  if (name === "messagesRead") return Object.keys(fields);
  return fields;
}
