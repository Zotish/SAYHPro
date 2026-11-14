import { useState, useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bell, Headphones, User, ArrowRight, ArrowLeft, X,
  ShoppingCart, ShoppingBag, CreditCard, Boxes, Wallet, Receipt, Package, Users,
  Home, QrCode, Menu,
  MessageCircle, AlertTriangle, Sparkles, ChevronRight,
  Building2, Box, Calculator, Clock, FileText, Calendar
} from "lucide-react";
import { calculateRestockAdvisory, isNonOperationalExpense } from "../utils/erpCalculations";
import { useApp, toBnDigits } from "../context/AppContext";
import MobileMoreSheet from "../components/MobileMoreSheet";

interface MobileProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
}

interface ServiceItem {
  id: string;
  icon: LucideIcon;
  label: string;
  labelBn: string;
  badge?: number;
}

/** Most recent calendar date present in a list, so "day" means the latest
 *  business day on record rather than a wall-clock date the seed data
 *  never matches. */
const DAY_MS = 24 * 60 * 60 * 1000;

const sameDay = (date: string, stamp: number) => {
  const d1 = new Date(date);
  const d2 = new Date(stamp);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return false;
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
};

const isWithinLastDays = (date: string, stamp: number, days: number) => {
  const t = new Date(date).getTime();
  if (isNaN(t)) return true;
  const target = new Date(stamp);
  const endOfDay = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate(),
    23,
    59,
    59,
    999
  ).getTime();
  const startOfDay = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate() - (days - 1),
    0,
    0,
    0,
    0
  ).getTime();
  return t >= startOfDay && t <= endOfDay;
};

const withinWeek = (date: string, stamp: number) => isWithinLastDays(date, stamp, 7);

export default function MobileDashboard({ lang, setScreen }: MobileProps) {
  const { sales, customers, expenses, products, settings, notifications, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [period, setPeriod] = useState<"day" | "week" | "month" | "custom">("day");
  const [customDays, setCustomDays] = useState<number>(15);
  const [inputDays, setInputDays] = useState<string>("15");
  const [showCustomDropdown, setShowCustomDropdown] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  // Promo carousel
  const [promoIndex, setPromoIndex] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  const unreadNotifs = notifications.filter(n => !n.read).length;

  // Every period is anchored on today (not on the last recorded entry), so
  // "Day" really means today and "Month" means this calendar month.
  const now = Date.now();
  const inPeriod = (date: string) => {
    if (period === "day") return sameDay(date, now);
    if (period === "week") return withinWeek(date, now);
    if (period === "custom") return isWithinLastDays(date, now, customDays);
    const d = new Date(date);
    const t = new Date(now);
    return d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth();
  };

  const periodSales = sales.filter(s => inPeriod(s.date));
  // Family / personal spending is the owner's drawing, not a shop cost.
  const periodExpenses = expenses.filter(e => inPeriod(e.date) && !isNonOperationalExpense(e));

  const income = periodSales.reduce((sum, s) => sum + s.grandTotal, 0);
  const expense = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
  // Profit = sales − what the goods cost (free extras included) − shop expenses.
  const stockCost = periodSales.reduce(
    (sum, s) => sum + s.items.reduce((c, i) => c + (i.buyPrice ?? i.price * 0.75) * (i.qty + (i.freeQty || 0)), 0),
    0
  );
  const profit = income - stockCost - expense;

  const handleApplyInput = () => {
    const val = parseInt(inputDays, 10);
    if (!isNaN(val) && val > 0) {
      const clamped = Math.min(365, val);
      setCustomDays(clamped);
      setInputDays(String(clamped));
      setPeriod("custom");
      setShowCustomDropdown(false);
    }
  };

  const handleSelectPreset = (days: number) => {
    setCustomDays(days);
    setInputDays(String(days));
    setPeriod("custom");
    setShowCustomDropdown(false);
  };

  const totalDues = customers.reduce((sum, c) => sum + c.due, 0);
  const dueCount = customers.filter(c => c.due > 0).length;

  // Smart Stock Buy Advisory (Color Coded: Deɛ Ɛsɛ Sɛ Wotɔ (Advisory))
  // Restock advisory from real selling rates (shared with the Buy Advisory screen)
  const buyAdvisoryItems = calculateRestockAdvisory({ products, sales }).flatMap(a => {
    const product = products.find(p => p.id === a.productId);
    if (!product) return [];
    return [{
      product,
      tier: a.tier,
      weeklyRate: a.perWeek,
      daysOfStockLeft: a.daysLeft ?? 999,
      suggestedBuyQty: a.suggestedQty
    }];
  });

  const urgentAdvisory = buyAdvisoryItems.filter(i => i.tier === "urgent");
  const soonAdvisory = buyAdvisoryItems.filter(i => i.tier === "soon");

  // Core priority services for homepage
  const services: ServiceItem[] = [
    { id: "purchases", icon: ShoppingBag, label: "Purchases", labelBn: "Nnoɔma a Wɔatɔ" },
    {
      id: "advisory",
      icon: Box,
      label: "Restock Advisory",
      labelBn: "Afotu / Advisory",
      badge: urgentAdvisory.length > 0 ? urgentAdvisory.length : undefined,
    },
    { id: "cash", icon: Wallet, label: "Cash & Accounts", labelBn: "Sika & Akawnt" },
    { id: "expenses", icon: Receipt, label: "Expenses", labelBn: "Ka Kyerɛwtohɔ" },
    { id: "customers", icon: Users, label: "Customers", labelBn: "Atɔfoɔ Din" },
    { id: "suppliers", icon: Building2, label: "Suppliers", labelBn: "Agorɔfoɔ" },
    { id: "priceshock", icon: Calculator, label: "Price Advisory", labelBn: "Tɔn Boɔ Afotu" },
    { id: "stockvelocity", icon: Clock, label: "Stock Movement Rates", labelBn: "Nnoɔma Kɔ Ntɛm" },
    { id: "reports", icon: FileText, label: "Reports", labelBn: "Amanneɛbɔ" },
  ];

  const bottomNav: ServiceItem[] = [
    { id: "home", icon: Home, label: "Home", labelBn: "Fie (Home)" },
    { id: "pos", icon: ShoppingCart, label: "Sell", labelBn: "Tɔn Nnoɔma" },
    { id: "inventory", icon: Boxes, label: "Stock", labelBn: "Akorae" },
    { id: "dues", icon: CreditCard, label: "Dues", labelBn: "Aka / Bosea" },
    { id: "more", icon: Menu, label: "More", labelBn: "Pii (More)" },
  ];

  const promoSlides = [
    <button
      key="due-reminder"
      onClick={() => setScreen("dues")}
      className="w-full text-left bg-em-900 rounded-xl px-4 py-4 relative overflow-hidden active:bg-em-950 transition-colors"
    >
      <span
        aria-hidden
        className="absolute right-3 top-1/2 -translate-y-1/2 text-[92px] leading-none font-extrabold text-em-700 select-none"
      >
        ?
      </span>
      <div className="relative max-w-[66%]">
        <div className="font-display text-[17px] font-semibold text-white leading-snug">
          {isBn ? (
            <>Hwan na ɔde wo <span className="text-em-300">Aka</span>,<br />Wokae anaa?</>
          ) : (
            <>Can't recall who <span className="text-em-300">owes</span> what?</>
          )}
        </div>
        <p className="text-[11px] text-em-200 mt-1.5 leading-snug">
          {isBn
            ? `Atɔfoɔ ${tNum(dueCount)} na ɛde ${formatTaka(totalDues)} aka a ɛda hɔ.`
            : `${tNum(dueCount)} customers owe you ${formatTaka(totalDues)} in total.`}
        </p>
        <span className="inline-flex items-center gap-1 mt-3 px-3 py-1.5 rounded-lg bg-em-300 text-ink text-xs font-semibold">
          {isBn ? "Hwɛ Aka Kyerɛwtohɔ" : "Open due ledger"}
          <ArrowRight size={13} />
        </span>
      </div>
    </button>,

    <div
      key="ad-slot"
      className="w-full bg-nv-50 border-2 border-dashed border-nv-300 rounded-xl px-4 py-4 flex flex-col items-center justify-center gap-1 text-center min-h-[132px]"
    >
      <span className="text-xs font-semibold text-ink">
        {isBn ? "Dawubɔ anaa kampaen beaeɛ" : "Ad, banner, or campaign slot"}
      </span>
      <span className="text-[11px] text-ink/70">
        {isBn ? "Mane nnoɔma foforɔ anaa boɔ so teɛ wɔ ha" : "Promote new arrivals or seasonal discounts here"}
      </span>
    </div>,
  ];

  useEffect(() => {
    if (promoSlides.length <= 1) return;
    const id = setInterval(() => {
      setPromoIndex(i => (i + 1) % promoSlides.length);
    }, 5000);
    return () => clearInterval(id);
  }, [promoSlides.length]);

  return (
    <div className="h-screen overflow-hidden bg-white flex flex-col relative select-none">
      {/* ---------- Header ---------- */}
      <header className="flex-shrink-0 bg-white border-b border-nv-200 px-4 py-3">
        <div className="flex items-center gap-3">
          {/* User/Profile Avatar on the Left (Replaced RA square) */}
          <button
            onClick={() => setScreen("settings")}
            aria-label={isBn ? "Wo Ho Nsɛm Nhyehyɛeɛ" : "Profile Settings"}
            className="w-10 h-10 rounded-full bg-nv-100 flex items-center justify-center text-ink active:scale-95 hover:bg-nv-150 transition-all flex-shrink-0 border border-nv-200 shadow-2xs"
          >
            <User size={20} className="text-ink" />
          </button>

          {/* User Name with Twitter-style Gold Verified Tick */}
          <div className="min-w-0 flex-1 flex items-center gap-1.5">
            <span className="font-display text-[16px] font-bold text-ink truncate leading-tight">
              {settings.ownerName}
            </span>
            {/* Verified badge */}
            <span
              className="inline-flex items-center justify-center flex-shrink-0"
              title={isBn ? "Akawnt a Wɔahwɛ Mu Paara" : "Verified Account"}
            >
              <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] drop-shadow-2xs">
                <circle cx="12" cy="12" r="11" fill="#16A34A" />
                <path
                  d="M7.5 12l3.2 3.5 6-6.5"
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </svg>
            </span>
          </div>

          {/* 3 Action Icons on the Right */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Messaging Quick Button */}
            <button
              onClick={() => setScreen("messages")}
              aria-label={isBn ? "Nkrasɛm Nyinaa" : "Messages"}
              className="relative w-9 h-9 rounded-full flex items-center justify-center text-ink active:bg-nv-100 transition-colors"
            >
              <MessageCircle size={18} />
              <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-em-600 text-white text-[10px] font-semibold rounded-full flex items-center justify-center shadow-xs">
                {tNum(3)}
              </span>
            </button>

            {/* Support */}
            <button
              onClick={() => setScreen("alerts")}
              aria-label={isBn ? "Mmoa" : "Support"}
              className="w-9 h-9 rounded-full flex items-center justify-center text-ink active:bg-nv-100 transition-colors"
            >
              <Headphones size={18} />
            </button>

            {/* Notification */}
            <button
              onClick={() => setScreen("notifications")}
              aria-label={isBn ? "Nkaebɔ" : "Notifications"}
              className="relative w-9 h-9 rounded-full flex items-center justify-center text-ink active:bg-nv-100 transition-colors"
            >
              <Bell size={18} />
              {unreadNotifs > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-em-600 text-white text-[10px] font-semibold rounded-full flex items-center justify-center shadow-xs">
                  {tNum(unreadNotifs)}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-hidden px-4 pt-3 pb-2 space-y-3 sm:space-y-3.5 bg-white flex flex-col justify-between">
        {/* ---------- Today's update ---------- */}
        <section className="bg-white rounded-xl border border-nv-200">
          <div className="flex items-center justify-end px-3.5 py-2 relative">
            <div className="inline-flex items-center p-0.5 bg-nv-100 border border-nv-200 rounded-lg">
              {[
                { id: "day" as const, label: "Day", labelBn: "Nna" },
                { id: "week" as const, label: "Week", labelBn: "Dapɛn" },
                { id: "month" as const, label: "Month", labelBn: "Bosome" },
                { id: "custom" as const, label: "Custom", labelBn: "Custom" },
              ].map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    if (p.id === "custom") {
                      setShowCustomDropdown(prev => !prev);
                      setPeriod("custom");
                    } else {
                      setShowCustomDropdown(false);
                      setPeriod(p.id);
                    }
                  }}
                  className={`px-2.5 sm:px-3 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                    period === p.id
                      ? "bg-white text-ink font-semibold shadow-xs"
                      : "text-ink font-medium"
                  }`}
                >
                  {p.id === "custom" && period === "custom"
                    ? `${customDays}d`
                    : isBn
                    ? p.labelBn
                    : p.label}
                </button>
              ))}
            </div>

            {/* Custom Dropdown Menu */}
            {showCustomDropdown && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowCustomDropdown(false)}
                />
                <div className="absolute right-3.5 top-full mt-1.5 z-50 w-56 bg-white rounded-xl shadow-xl border border-nv-200 p-3 animate-in fade-in zoom-in-95 duration-150">
                  {/* Top: Input Box */}
                  <div className="mb-2.5">
                    <label className="block text-[11px] font-semibold text-ink/70 mb-1">
                      {isBn ? "Nirdishto Din (Days)" : "Custom Days"}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <input
                          type="number"
                          min="1"
                          max="365"
                          value={inputDays}
                          onChange={e => setInputDays(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === "Enter") handleApplyInput();
                          }}
                          placeholder="e.g. 10"
                          className="w-full h-8 px-2.5 pr-9 text-xs font-medium text-ink bg-nv-50 border border-nv-200 rounded-lg focus:outline-none focus:border-em-600 focus:bg-white focus:ring-1 focus:ring-em-600 transition-all"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-ink/40 pointer-events-none">
                          days
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyInput}
                        className="h-8 px-2.5 bg-em-600 hover:bg-em-700 active:bg-em-800 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer"
                      >
                        {isBn ? "Apply" : "Apply"}
                      </button>
                    </div>
                  </div>

                  <div className="h-px bg-nv-100 my-2" />

                  {/* Bottom: Default Presets */}
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-ink/50 px-1 mb-1">
                      {isBn ? "Default Din" : "Presets"}
                    </div>
                    <div className="space-y-0.5">
                      {[7, 15, 30, 60, 90].map(d => {
                        const isSelected = period === "custom" && customDays === d;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => handleSelectPreset(d)}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-em-50 text-em-700 font-semibold"
                                : "text-ink hover:bg-nv-50"
                            }`}
                          >
                            <span>Last {d} Days</span>
                            {isSelected && (
                              <span className="w-1.5 h-1.5 rounded-full bg-em-600" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-3 border-t border-nv-100 divide-x divide-nv-100">
            <button
              onClick={() => setScreen("cash")}
              className="px-3 py-3 text-left hover:bg-nv-50 active:bg-nv-100 transition-colors group cursor-pointer"
            >
              <div className="text-[11px] text-ink mb-1 leading-tight">
                {isBn ? "Sika a Ɛba Mu" : "Income"}
              </div>
              <div className="num text-base font-semibold text-ink">{formatTaka(income)}</div>
            </button>
            <button
              onClick={() => setScreen("expenses")}
              className="px-3 py-3 text-left hover:bg-nv-50 active:bg-nv-100 transition-colors group cursor-pointer"
            >
              <div className="text-[11px] text-ink mb-1 leading-tight">
                {isBn ? "Dukan Ka" : "Expense"}
              </div>
              <div className="num text-base font-semibold text-ink">{formatTaka(expense)}</div>
            </button>
            <button
              onClick={() => setScreen("reports")}
              className="px-3 py-3 text-left hover:bg-nv-50 active:bg-nv-100 transition-colors group cursor-pointer"
            >
              <div className="text-[11px] text-ink mb-1 leading-tight">
                {isBn ? "Mfasoɔ / Nkogu" : "Profit / Loss"}
              </div>
              <div className={`num text-base font-semibold ${profit < 0 ? "text-ink" : "text-ink"}`}>
                {profit < 0 ? "−" : ""}{formatTaka(Math.abs(profit))}
              </div>
            </button>
          </div>
        </section>

        {/* ---------- Promo carousel ---------- */}
        <div className="relative">
          <div
            className="overflow-hidden rounded-xl"
            onTouchStart={e => { touchStartXRef.current = e.touches[0].clientX; }}
            onTouchEnd={e => {
              if (touchStartXRef.current === null) return;
              const delta = e.changedTouches[0].clientX - touchStartXRef.current;
              const SWIPE_PX = 40;
              if (delta > SWIPE_PX) {
                setPromoIndex(i => (i - 1 + promoSlides.length) % promoSlides.length);
              } else if (delta < -SWIPE_PX) {
                setPromoIndex(i => (i + 1) % promoSlides.length);
              }
              touchStartXRef.current = null;
            }}
          >
            <div
              className="flex transition-transform duration-300 ease-out"
              style={{ transform: `translateX(-${promoIndex * 100}%)` }}
            >
              {promoSlides.map((slide, i) => (
                <div key={i} className="w-full flex-shrink-0">
                  {slide}
                </div>
              ))}
            </div>
          </div>

          {promoSlides.length > 1 && (
            <div className="flex items-center justify-center gap-1.5 mt-2.5">
              {promoSlides.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setPromoIndex(i)}
                  aria-label={`${isBn ? "Slide" : "Slide"} ${i + 1}`}
                  className={`h-1.5 rounded-full transition-all ${
                    i === promoIndex ? "w-4 bg-em-700" : "w-1.5 bg-nv-300"
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* ---------- Services ---------- */}
        <section className="grid grid-cols-3 gap-2 py-0.5">
          {services.map(s => (
            <button
              key={s.id}
              onClick={() => setScreen(s.id)}
              className="flex flex-col items-center justify-center gap-1 py-2 sm:py-2.5 px-1 rounded-2xl active:bg-nv-100/60 active:scale-95 transition-all relative group cursor-pointer"
            >
              {s.badge && (
                <span className="absolute top-1 right-3 w-4 h-4 rounded-full bg-em-600 text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
                  {tNum(s.badge)}
                </span>
              )}
              <div className="w-10 h-10 flex items-center justify-center text-ink group-hover:text-em-700 transition-colors">
                <s.icon size={26} strokeWidth={1.6} />
              </div>
              <span className="text-[12px] font-medium text-ink text-center leading-tight">
                {isBn ? s.labelBn : s.label}
              </span>
            </button>
          ))}
        </section>
      </main>

      {/* ---------- Bottom navigation ---------- */}
      <nav className="flex-shrink-0 bg-white border-t border-nv-200 pb-[env(safe-area-inset-bottom)] relative z-50">
        <div className="flex items-stretch h-16">
          {bottomNav.map(item => {
            const isActive = moreOpen ? item.id === "more" : item.id === "home";
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.id === "more") {
                    setMoreOpen(!moreOpen);
                  } else if (item.id === "home") {
                    setMoreOpen(false);
                  } else {
                    setMoreOpen(false);
                    setScreen(item.id);
                  }
                }}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 px-1 relative transition-colors ${
                  isActive ? "text-em-700" : "text-ink"
                }`}
              >
                {item.badge && (
                  <span className="absolute top-1.5 right-4 w-3.5 h-3.5 rounded-full bg-em-600 text-white text-[8px] font-bold flex items-center justify-center">
                    {tNum(item.badge)}
                  </span>
                )}
                <item.icon size={20} strokeWidth={isActive ? 2.5 : 1.75} />
                <span
                  className={`text-[10px] leading-tight text-center ${
                    isActive ? "font-extrabold" : "font-semibold"
                  }`}
                >
                  {isBn ? item.labelBn : item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ---------- More sheet ---------- */}
      <MobileMoreSheet
        isOpen={moreOpen}
        onClose={() => setMoreOpen(false)}
        setScreen={setScreen}
        lang={lang}
      />
    </div>
  );
}
