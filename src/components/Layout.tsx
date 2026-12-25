import { useState, useRef, useEffect } from "react";
import {
  LayoutDashboard, ShoppingCart, Package, Boxes, Users, Truck,
  CreditCard, Receipt, Wallet, UserCheck, BarChart2, Bell, MapPin, Settings,
  Search, Globe, LogOut, Menu, X, Home, ArrowLeft,
  Plus, ChevronDown, Clock, Calculator, Sliders, Target,
  MessageSquare, Landmark, Store, ShieldAlert, MessageCircle, UtensilsCrossed, Scissors, Sprout, LockKeyhole
} from "lucide-react";
import { useApp, businessKindOf } from "../context/AppContext";
import GlobalSearchModal from "./GlobalSearchModal";
import MobileMoreSheet from "./MobileMoreSheet";
import { getSession } from "../utils/auth";
import { shopsFor } from "../utils/shops";
import { mayOpen } from "../utils/rights";

type Screen = string;

/** Short titles for the phone app bar (back arrow + title) that Layout
 *  shows above every screen below `lg`. */
const MOBILE_TITLES: Record<string, { en: string; bn: string }> = {
  pos: { en: "New Sale", bn: "Tɔn Foforɔ" },
  sales: { en: "New Sale", bn: "Tɔn Foforɔ" },
  restaurant: { en: "Restaurant", bn: "Adidibea" },
  jobs: { en: "Job Orders", bn: "Adwuma" },
  farm: { en: "Farm", bn: "Afuo" },
  messages: { en: "Messages", bn: "Nkrasɛm" },
  marketing: { en: "Marketing", bn: "Dawubɔ" },
  delivery: { en: "Delivery Hub", bn: "Kɔmafoɔ Hub" },
  fintech: { en: "Banking & Loans", bn: "Sikakorabea & Bosea" },
  reselling: { en: "Reselling", bn: "Tɔ Na Tɔn" },
  website: { en: "Online Store", bn: "Intanɛte Dukan" },
  alerts: { en: "Business Alerts", bn: "Kɔkɔbɔ" },
  inventory: { en: "Stock", bn: "Akorae" },
  products: { en: "Stock", bn: "Akorae" },
  addproduct: { en: "Stock", bn: "Akorae" },
  customers: { en: "Customers", bn: "Atɔfoɔ" },
  dues: { en: "Customer Dues", bn: "Aka" },
  customerdetail: { en: "Customer Dues", bn: "Aka" },
  expenses: { en: "Expenses", bn: "Ka a Wɔabɔ" },
  cash: { en: "Money", bn: "Sika" },
  purchases: { en: "Purchases", bn: "Nnoɔma a Wɔatɔ" },
  suppliers: { en: "Suppliers", bn: "Agorɔfoɔ" },
  employees: { en: "Employees", bn: "Adwumayɛfoɔ" },
  stockvelocity: { en: "Stock Movement Rates", bn: "Nnoɔma Kɔ Ntɛm" },
  advisory: { en: "Restock Advisory", bn: "Deɛ Ɛsɛ Sɛ Wotɔ" },
  priceshock: { en: "Price Advisory", bn: "Tɔn Boɔ Afotu" },
  volumesimulator: { en: "Volume Predictor", bn: "Dodow Nhwehwɛmu" },
  targetprofit: { en: "Performance Comparison", bn: "Dwumadie Ntoto" },
  analytics: { en: "Business Analytics", bn: "Nhwehwɛmu" },
  reports: { en: "Reports", bn: "Amanneɛbɔ" },
  tax: { en: "Tax & VAT", bn: "Towtua & VAT" },
  profitloss: { en: "Profit & Loss", bn: "Mfasoɔ & Nkogu" },
  notifications: { en: "Notifications", bn: "Nkaebɔ" },
  settings: { en: "Settings", bn: "Nhyehyɛeɛ" },
  shops: { en: "Shops", bn: "Dukan ahodoɔ" },
  invoice: { en: "Invoice & Receipt", bn: "Krataa & Rasiid" },
};

/** Full-height screens that draw their own top bar on a phone. */
const SCREENS_WITH_OWN_MOBILE_BAR = ["messages", "pos", "sales", "dashboard"];

interface LayoutProps {
  currentScreen: Screen;
  setScreen: (s: string) => void;
  children: React.ReactNode;
  onLogout?: () => void;
  onBack?: () => void;
  /** The More menu is open over this page. */
  moreOpen: boolean;
  setMoreOpen: (open: boolean) => void;
}

export default function Layout({ currentScreen, setScreen, children, onLogout, onBack, moreOpen: mobileMoreOpen, setMoreOpen: setMobileMoreOpen }: LayoutProps) {
  const {
    lang,
    setLang,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    settings,
    products,
    customers,
    tNum,
    ownShop,
    user,
    lock,
  } = useApp();
  const opens = (page: string) => mayOpen(page, user?.rights || []);
  // With staff sign-in this is whoever entered their PIN
  const userName = user?.name || settings.ownerName;
  const isOwner = !user || user.id === "owner";

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const isBn = lang === "bn";
  const unreadNotifs = notifications.filter(n => !n.read);
  const lowStockCount = products.filter(p => p.status === "low-stock" || p.status === "out-of-stock").length;
  const dueCustomersCount = customers.filter(c => c.due > 0).length;

  const today = new Date().toLocaleDateString(isBn ? "bn-BD" : "en-US", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Restaurant / Jobs / Farm: show the one that fits the business type
  const kind = businessKindOf(settings.businessType);
  const bizSlotHidden = kind === "artisan" ? ["restaurant", "farm"] : kind === "farm" ? ["restaurant", "jobs"] : ["jobs", "farm"];

  const navItems = [
    { id: "dashboard", icon: LayoutDashboard, label: "Dashboard", labelBn: "Dwumadibea" },
    { id: "restaurant", icon: UtensilsCrossed, label: "Restaurant", labelBn: "Adidibea" },
    { id: "jobs", icon: Scissors, label: "Job Orders", labelBn: "Adwuma" },
    { id: "farm", icon: Sprout, label: "Farm", labelBn: "Afuo" },
    { id: "messages", icon: MessageCircle, label: "Messages", labelBn: "Nkitahodie & Nkɔmbɔ", badge: ownShop ? undefined : 3, badgeColor: "bg-em-600" },
    { id: "marketing", icon: MessageSquare, label: "Marketing", labelBn: "Dawubɔ" },
    { id: "delivery", icon: Truck, label: "Delivery Hub", labelBn: "Kɔmafoɔ Hub" },
    { id: "fintech", icon: Landmark, label: "Banking & Loans", labelBn: "Sikakorabea & Bosea" },
    { id: "reselling", icon: Store, label: "Reselling", labelBn: "Tɔ Na Tɔn" },
    { id: "alerts", icon: ShieldAlert, label: "Business Alerts", labelBn: "Kɔkɔbɔ" },
    { id: "inventory", icon: Boxes, label: "Stock", labelBn: "Akorae (Stock)", badge: lowStockCount > 0 ? lowStockCount : undefined, badgeColor: "bg-em-600" },
    { id: "customers", icon: Users, label: "Customers", labelBn: "Atɔfoɔ (Customers)", badge: customers.length },
    { id: "dues", icon: CreditCard, label: "Customer Dues", labelBn: "Aka / Bosea (Dues)", badge: dueCustomersCount > 0 ? dueCustomersCount : undefined, badgeColor: "bg-em-600" },
    { id: "expenses", icon: Receipt, label: "Expenses", labelBn: "Ka a Wɔabɔ (Expenses)" },
    { id: "cash", icon: Wallet, label: "Money", labelBn: "Sika" },
    { id: "purchases", icon: Truck, label: "Purchases", labelBn: "Nnoɔma a Wɔatɔ" },
    { id: "suppliers", icon: Users, label: "Suppliers", labelBn: "Agorɔfoɔ (Suppliers)" },
    { id: "employees", icon: UserCheck, label: "Employees", labelBn: "Adwumayɛfoɔ (Staff)" },
    { id: "stockvelocity", icon: Clock, label: "Stock Movement Rates", labelBn: "Nnoɔma Kɔ Ntɛm" },
    { id: "advisory", icon: Package, label: "Restock Advisory", labelBn: "Deɛ Ɛsɛ Sɛ Wotɔ" },
    { id: "priceshock", icon: Calculator, label: "Price Advisory", labelBn: "Tɔn Boɔ Afotu" },
    { id: "volumesimulator", icon: Sliders, label: "Volume Predictor", labelBn: "Dodow Nhwehwɛmu" },
    { id: "targetprofit", icon: Target, label: "Performance Comparison", labelBn: "Dwumadie Ntoto" },
    { id: "analytics", icon: BarChart2, label: "Business Analytics", labelBn: "Nhwehwɛmu (Analytics)" },
    { id: "reports", icon: BarChart2, label: "Reports", labelBn: "Amanneɛbɔ" },
    { id: "tax", icon: Landmark, label: "Tax & VAT", labelBn: "GRA Tax & VAT" },
    { id: "notifications", icon: Bell, label: "Notifications", labelBn: "Nkaebɔ (Alerts)", badge: unreadNotifs.length > 0 ? unreadNotifs.length : undefined, badgeColor: "bg-em-600" },
    // Only for an owner with more than one
    ...(isOwner && shopsFor(getSession()).length > 1 ? [{ id: "shops", icon: MapPin, label: "Shops", labelBn: "Dukan ahodoɔ" }] : []),
    { id: "settings", icon: Settings, label: "Settings", labelBn: "Nhyehyɛeɛ (Settings)" },
  ];

  // Kept in step with the mobile home screen's own nav so the bar does not
  // change shape when you leave the home screen.
  const mobileNavItems = [
    { id: "dashboard", icon: Home, label: "Home", labelBn: "Home" },
    { id: "pos", icon: ShoppingCart, label: "Sell", labelBn: "Sell" },
    { id: "inventory", icon: Boxes, label: "Stock", labelBn: "Stock" },
    { id: "dues", icon: CreditCard, label: "Dues", labelBn: "Dues" },
  ];


  return (
    <div className="flex h-screen overflow-hidden bg-nv-50 select-none">
      {/* Global Search / Command Palette Modal */}
      <GlobalSearchModal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        setScreen={setScreen}
      />

      {/* Sidebar overlay for Mobile & Tablet */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 lg:hidden animate-in fade-in duration-200"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed lg:relative inset-y-0 left-0 z-50 w-64 sm:w-72 lg:w-64 flex flex-col bg-white border-r border-nv-200 overflow-hidden
          transition-all duration-300 ease-in-out shadow-2xl lg:shadow-none
          ${sidebarOpen ? "translate-x-0 opacity-100 visible" : "-translate-x-full opacity-0 lg:opacity-100 invisible lg:visible pointer-events-none lg:pointer-events-auto lg:translate-x-0"}
        `}
      >
        {/* Shop */}
        <div className="px-3 pt-3">
          <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-nv-50 border border-nv-200">
            <div className="w-8 h-8 rounded-lg bg-em-600 flex items-center justify-center flex-shrink-0 text-white text-xs font-bold shadow-xs">
              {settings.shopName.slice(0, 2).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-ink text-sm font-semibold truncate">{isBn ? settings.shopNameBn || settings.shopName : settings.shopName}</div>
              <div className="text-ink/55 text-[11px] truncate">{settings.branch}</div>
            </div>
          </div>
        </div>

        {/* New Sale Button */}
        {opens("pos") && <div className="px-3 mt-3">
          <button
            onClick={() => {
              setScreen("pos");
              setSidebarOpen(false);
            }}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-em-600 hover:bg-em-700 text-white font-semibold text-sm transition-colors shadow-xs cursor-pointer"
          >
            <Plus size={17} />
            <span>{isBn ? "Tɔn Foforɔ" : "New Sale"}</span>
          </button>
        </div>}

        {/* Nav Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5 mt-1 scrollbar-none">
          {navItems.filter(item => item.id !== bizSlotHidden[0] && item.id !== bizSlotHidden[1] && opens(item.id)).map(item => {
            const isActive =
              currentScreen === item.id ||
              (item.id === "inventory" && (currentScreen === "products" || currentScreen === "addproduct")) ||
              (item.id === "dues" && currentScreen === "customerdetail") ||
              (item.id === "reports" && currentScreen === "profitloss") ||
              (item.id === "pos" && currentScreen === "invoice");

            return (
              <button
                key={item.id}
                onClick={() => {
                  setScreen(item.id);
                  setSidebarOpen(false);
                }}
                className={`
                  w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-colors group text-left cursor-pointer
                  ${isActive
                    ? "bg-nv-100 text-ink font-semibold"
                    : "text-ink/65 hover:text-ink hover:bg-nv-50"
                  }
                `}
              >
                <item.icon size={17} className={`flex-shrink-0 group-hover:text-em-600 ${isActive ? "text-ink" : "text-ink/55"}`} />
                <span className="flex-1 truncate">{isBn ? item.labelBn : item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                      item.badgeColor
                        ? `${item.badgeColor} text-white`
                        : "bg-em-100 text-em-800"
                    }`}
                  >
                    {tNum(item.badge)}
                  </span>
                )}
              </button>
            );
          })}

        </nav>

        {/* Sidebar Footer User */}
        <div className="p-3 border-t border-nv-200 bg-nv-50/75">
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <div className="w-8 h-8 rounded-full bg-em-600 flex items-center justify-center flex-shrink-0 text-white font-bold text-xs shadow-xs">
              {userName.slice(0, 1)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-ink text-xs font-semibold truncate">{userName}</div>
              <div className="text-ink/55 text-[10px]">{isOwner ? "Owner / Admin" : isBn ? "Adwumayɛfoɔ" : "Staff"}</div>
            </div>
            <button
              onClick={() => (settings.staffLogin ? lock() : onLogout?.())}
              title={settings.staffLogin ? (isBn ? "Sesa onipa" : "Switch user") : isBn ? "Pue Wɔ Mu (Logout)" : "Logout"}
              className="text-ink/40 hover:text-ink p-1.5 rounded-lg hover:bg-nv-100 transition-fast cursor-pointer"
            >
              {settings.staffLogin ? <LockKeyhole size={14} /> : <LogOut size={14} />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Container */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Top Header
            Hidden below `lg`: on a phone, the only screen that renders inside
            Layout's own header is a non-Home screen (Home bypasses Layout
            entirely for its own header+nav), and navigation there runs through
            the bottom nav / More sheet, not this bar. */}
        <header className="hidden lg:flex h-16 bg-white border-b border-nv-200 items-center gap-4 px-6 flex-shrink-0 z-30 shadow-xs">
          {/* Global Search Bar (Trigger) */}
          <button
            onClick={() => setSearchModalOpen(true)}
            className="flex-1 max-w-sm flex items-center gap-2 px-3 py-2 bg-nv-50 hover:bg-nv-100 border border-nv-200 rounded-xl text-left text-sm text-ink transition-fast"
          >
            <Search size={15} className="text-ink flex-shrink-0" />
            <span className="flex-1 truncate">{isBn ? "Hwehwɛ nnoɔma anaa atɔfoɔ..." : "Search anything..."}</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-white border border-nv-200 text-ink rounded">
              ⌘K
            </kbd>
          </button>

          <div className="flex-1" />

          {/* Date Indicator (Tablet/Desktop) */}
          <span className="text-xs font-medium text-ink hidden md:block">{today}</span>

          {/* Language Switcher */}
          <button
            onClick={() => setLang(isBn ? "en" : "bn")}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-nv-200 text-xs font-medium text-ink hover:bg-nv-50 hover:text-ink bg-white transition-colors"
          >
            <Globe size={14} className="text-ink" />
            <span>{isBn ? "English" : "Twi (Akan)"}</span>
          </button>

          {/* Messaging Shortcut */}
          {opens("messages") && <button
            onClick={() => setScreen("messages")}
            className="relative w-9 h-9 flex items-center justify-center rounded-xl hover:bg-nv-100 text-ink transition-fast border border-nv-200"
            title={isBn ? "Nkitahodie & Nkɔmbɔ" : "Messaging & Chat"}
          >
            <MessageCircle size={18} />
            {!ownShop && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-em-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center shadow-sm">
                {tNum(3)}
              </span>
            )}
          </button>}

          {/* Notifications Dropdown */}
          {opens("notifications") && <div className="relative" ref={notifRef}>
            <button
              onClick={() => setNotifOpen(!notifOpen)}
              className="relative w-9 h-9 flex items-center justify-center rounded-xl hover:bg-nv-100 text-ink transition-fast border border-nv-200"
              aria-label="Notifications"
            >
              <Bell size={18} />
              {unreadNotifs.length > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-em-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center shadow-sm">
                  {tNum(unreadNotifs.length)}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-nv-200 rounded-2xl shadow-2xl p-3 z-50 animate-in fade-in zoom-in-95">
                <div className="flex items-center justify-between pb-2 border-b border-nv-100 px-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-display font-bold text-ink text-sm">{isBn ? "Nkaebɔ" : "Notifications"}</span>
                    {unreadNotifs.length > 0 && (
                      <span className="px-1.5 py-0.2 text-[10px] bg-em-100 text-ink rounded-full font-bold">
                        {tNum(unreadNotifs.length)}
                      </span>
                    )}
                  </div>
                  {unreadNotifs.length > 0 && (
                    <button
                      onClick={markAllNotificationsRead}
                      className="text-xs text-ink font-semibold hover:underline"
                    >
                      {isBn ? "Kenkan ne nyinaa" : "Mark all read"}
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-nv-100 my-1">
                  {notifications.slice(0, 5).map(n => (
                    <div
                      key={n.id}
                      onClick={() => markNotificationRead(n.id)}
                      className={`p-2.5 rounded-xl transition-fast cursor-pointer hover:bg-nv-50 ${!n.read ? "bg-em-50/40 font-medium" : ""}`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className={`text-xs font-semibold ${!n.read ? "text-ink" : "text-ink"}`}>
                          {isBn ? n.titleBn : n.title}
                        </span>
                        <span className="text-[10px] text-ink flex-shrink-0">{n.time}</span>
                      </div>
                      <p className="text-xs text-ink mt-0.5 line-clamp-2">{isBn ? n.bodyBn : n.body}</p>
                    </div>
                  ))}
                  {notifications.length === 0 && (
                    <div className="py-6 text-center text-ink text-xs">
                      {isBn ? "Nkaebɔ foforɔ biara nni hɔ" : "No notifications"}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    setScreen("notifications");
                    setNotifOpen(false);
                  }}
                  className="w-full mt-2 py-2 bg-nv-50 hover:bg-nv-100 text-ink text-xs font-semibold rounded-xl text-center transition-fast"
                >
                  {isBn ? "Hwɛ nkaebɔ nyinaa" : "View all notifications"} →
                </button>
              </div>
            )}
          </div>}

          {/* Profile Menu Dropdown */}
          <div className="relative" ref={profileRef}>
            <button
              onClick={() => setProfileOpen(!profileOpen)}
              className="flex items-center gap-2 p-1 rounded-xl hover:bg-nv-100 transition-fast"
            >
              <div className="w-8 h-8 rounded-full bg-em-600 flex items-center justify-center text-white text-xs font-bold shadow-xs">
                {userName.slice(0, 1)}
              </div>
              <span className="text-xs font-semibold text-ink hidden sm:inline">{userName}</span>
              <ChevronDown size={14} className="text-ink hidden sm:inline" />
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white border border-nv-200 rounded-2xl shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95">
                <div className="px-3 py-2 border-b border-nv-100">
                  <div className="font-semibold text-sm text-ink">{userName}</div>
                  <div className="text-xs text-ink">{isOwner ? settings.phone : settings.shopName}</div>
                </div>
                <div className="py-1">
                  {opens("settings") && (
                    <button
                      onClick={() => {
                        setScreen("settings");
                        setProfileOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-ink hover:bg-nv-50 transition-fast text-left"
                    >
                      <Settings size={14} />
                      <span>{isBn ? "Dukan Nhyehyɛeɛ" : "Shop Settings"}</span>
                    </button>
                  )}
                  {opens("reports") && (
                    <button
                      onClick={() => {
                        setScreen("reports");
                        setProfileOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-ink hover:bg-nv-50 transition-fast text-left"
                    >
                      <BarChart2 size={14} />
                      <span>{isBn ? "Amanneɛbɔ & Mfasoɔ" : "Financial Reports"}</span>
                    </button>
                  )}
                  {settings.staffLogin && (
                    <button onClick={lock} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-ink hover:bg-nv-50 transition-fast text-left">
                      <LockKeyhole size={14} />
                      <span>{isBn ? "Sesa onipa" : "Switch user"}</span>
                    </button>
                  )}
                  {isOwner && (
                    <button
                      onClick={() => {
                        onLogout?.();
                        setProfileOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-ink hover:bg-nv-100 transition-fast text-left mt-1 border-t border-nv-100 pt-2"
                    >
                      <LogOut size={14} />
                      <span>{isBn ? "Pue Wɔ Mu (Logout)" : "Logout"}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Phone app bar — one consistent back arrow + page title for every
            screen below `lg` (desktop navigates with the sidebar instead). */}
        {!SCREENS_WITH_OWN_MOBILE_BAR.includes(currentScreen) && (
          <div className="lg:hidden flex-shrink-0 h-14 bg-white border-b border-nv-200 px-2 flex items-center gap-1 z-30 pt-[env(safe-area-inset-top)] box-content">
            <button
              onClick={() => (onBack ? onBack() : setScreen("dashboard"))}
              aria-label={isBn ? "San Kɔ Akyi" : "Go back"}
              className="w-10 h-10 rounded-full flex items-center justify-center text-ink active:bg-nv-100 flex-shrink-0 cursor-pointer"
            >
              <ArrowLeft size={20} />
            </button>
            <h1 className="flex-1 min-w-0 truncate font-display font-bold text-[15px] text-ink">
              {MOBILE_TITLES[currentScreen] ? (isBn ? MOBILE_TITLES[currentScreen].bn : MOBILE_TITLES[currentScreen].en) : ""}
            </h1>
            {/* Screens can place their own icon buttons here (e.g. Reports: print, download) */}
            <div id="mobile-bar-actions" className="flex items-center flex-shrink-0" />
          </div>
        )}

        {/* Content Area */}
        <main
          className={`flex-1 ${
            currentScreen === "messages" || currentScreen === "pos" || currentScreen === "sales"
              ? "overflow-hidden flex flex-col h-full"
              : "overflow-y-auto"
          } bg-nv-50 ${
            currentScreen === "messages"
              ? "pb-0"
              : currentScreen === "pos" || currentScreen === "sales"
              ? "pb-[calc(4rem+env(safe-area-inset-bottom,0px))] lg:pb-0"
              : "pb-20 lg:pb-0"
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Screens < 1024px) */}
      {currentScreen !== "messages" && (
        <nav className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-nv-200 z-50 lg:hidden shadow-lg pb-[env(safe-area-inset-bottom)]">
          <div className="flex items-center justify-around h-16 px-1">
            {mobileNavItems.filter(item => opens(item.id)).map(item => {
              const isActive = !mobileMoreOpen && (
                item.id === "dashboard" ? currentScreen === "dashboard" :
                item.id === "pos" ? (currentScreen === "pos" || currentScreen === "sales") :
                item.id === "inventory" ? (currentScreen === "inventory" || currentScreen === "products" || currentScreen === "addproduct") :
                item.id === "dues" ? (currentScreen === "dues" || currentScreen === "customerdetail") :
                false
              );
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setMobileMoreOpen(false);
                    setScreen(item.id);
                  }}
                  className={`flex-1 flex flex-col items-center justify-center py-1 gap-0.5 touch-manipulation transition-colors ${
                    isActive ? "text-em-700" : "text-ink"
                  }`}
                >
                  <item.icon size={20} strokeWidth={isActive ? 2.5 : 1.75} />
                  <span className={`text-[10px] leading-tight text-center ${isActive ? "font-extrabold text-em-700" : "font-semibold"}`}>
                    {item.label}
                  </span>
                </button>
              );
            })}

            {/* More Menu Trigger */}
            <button
              onClick={() => setMobileMoreOpen(!mobileMoreOpen)}
              className={`flex-1 flex flex-col items-center justify-center py-1 gap-0.5 touch-manipulation transition-colors ${
                mobileMoreOpen ? "text-em-700" : "text-ink"
              }`}
            >
              <Menu size={20} strokeWidth={mobileMoreOpen ? 2.5 : 1.75} />
              <span className={`text-[10px] leading-tight text-center ${mobileMoreOpen ? "font-extrabold text-em-700" : "font-semibold"}`}>
                More
              </span>
            </button>
          </div>
        </nav>
      )}

      {/* Mobile More Sheet / Drawer matching user's exact 12-item screenshot */}
      <MobileMoreSheet
        isOpen={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        setScreen={setScreen}
        lang={lang}
      />
    </div>
  );
}
