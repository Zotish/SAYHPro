import { useState, useEffect, type ReactNode } from "react";
import { Search, X, Package, Users, Receipt, LayoutDashboard, Scan, Truck, CreditCard, Wallet, UserCheck, BarChart2, MapPin, Settings, MessageSquare, Landmark, Store, ShieldAlert, Target, UtensilsCrossed, Scissors, Sprout } from "lucide-react";
import { useApp } from "../context/AppContext";
import { useBack } from "../context/Trail";
import { mayOpen, receiptsFor } from "../utils/rights";
import { ListRow, Thumb, plain } from "./PlainPage";

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  setScreen: (s: string) => void;
}

export default function GlobalSearchModal({ isOpen, onClose, setScreen }: GlobalSearchModalProps) {
  const { lang, products, customers, sales, user, setCurrentInvoice, tNum, formatTaka } = useApp();
  const rights = user?.rights || [];
  const [query, setQuery] = useState("");
  const isBn = lang === "bn";

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        if (isOpen) onClose();
        else setQuery("");
      }
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useBack(isOpen ? 1 : 0, onClose);

  if (!isOpen) return null;

  const filteredProducts = query.trim() && mayOpen("inventory", rights)
    ? products.filter(
        p =>
          p.name.toLowerCase().includes(query.toLowerCase()) ||
          p.nameBn.includes(query) ||
          p.sku.toLowerCase().includes(query.toLowerCase())
      ).slice(0, 4)
    : [];

  const filteredCustomers = query.trim() && mayOpen("dues", rights)
    ? customers.filter(
        c =>
          c.name.toLowerCase().includes(query.toLowerCase()) ||
          c.nameBn.includes(query) ||
          c.phone.includes(query)
      ).slice(0, 3)
    : [];

  const filteredSales = query.trim() && mayOpen("invoice", rights)
    ? receiptsFor(user, sales).filter(
        s =>
          s.invoiceNo.toLowerCase().includes(query.toLowerCase()) ||
          s.customer.toLowerCase().includes(query.toLowerCase())
      ).slice(0, 3)
    : [];

  const navigationItems = [
    { id: "dashboard", label: "Dashboard", labelBn: "Dwumadie Bea", icon: LayoutDashboard },
    { id: "marketing", label: "Marketing - SMS & Facebook", labelBn: "Dawubɔ", icon: MessageSquare },
    { id: "delivery", label: "Delivery Hub - couriers & parcels", labelBn: "Kɔmafoɔ Hub", icon: Truck },
    { id: "fintech", label: "Banking & Loans - accounts, loans, payment links", labelBn: "Sikakorabea, Bosea & GhQR Tua Ka", icon: Landmark },
    { id: "reselling", label: "Reselling - wholesale catalog", labelBn: "Tɔ Na Tɔn", icon: Store },
    { id: "alerts", label: "Business Alerts - monitoring rules", labelBn: "Kɔkɔbɔ", icon: ShieldAlert },
    { id: "pos", label: "POS / New Sale", labelBn: "POS / Tɔn Nnoɔma", icon: Scan },
    { id: "inventory", label: "Stock / Inventory", labelBn: "Akorae (Stock)", icon: Package },
    { id: "dues", label: "Customer Dues", labelBn: "Atɔfoɔ Aka Nhoma", icon: CreditCard },
    { id: "expenses", label: "Expenses", labelBn: "Ka", icon: Receipt },
    { id: "purchases", label: "Purchases", labelBn: "Nnoɔma a Wɔatɔ", icon: Truck },
    { id: "customers", label: "Customers", labelBn: "Otɔfoɔ", icon: Users },
    { id: "cash", label: "Money", labelBn: "Sika", icon: Wallet },
    { id: "employees", label: "Employees", labelBn: "Adwumayɛfoɔ", icon: UserCheck },
    { id: "targetprofit", label: "Performance Comparison - compare periods, grow by %", labelBn: "Dwumadie Ntoto", icon: Target },
    { id: "advisory", label: "Restock Advisory - what to buy next", labelBn: "Deɛ Ɛsɛ Sɛ Wotɔ", icon: Package },
    { id: "restaurant", label: "Restaurant - tables, kitchen, menu", labelBn: "Adidibea", icon: UtensilsCrossed },
    { id: "jobs", label: "Job Orders - tailor, carpenter, mechanic", labelBn: "Adwuma", icon: Scissors },
    { id: "farm", label: "Farm - crops, harvest, costs", labelBn: "Afuo", icon: Sprout },
    { id: "analytics", label: "Business Analytics", labelBn: "Dukan Akontaabuo Ntianso", icon: BarChart2 },
    { id: "reports", label: "Reports - profit & loss", labelBn: "Amanneɛbɔ", icon: BarChart2 },
    ...(user?.id === "owner" ? [{ id: "shops", label: "Shops - sales of each, stock from one to another", labelBn: "Dukan ahodoɔ", icon: MapPin }] : []),
    { id: "settings", label: "Settings", labelBn: "Nhyehyɛeɛ", icon: Settings },
  ].filter(item => mayOpen(item.id, rights)).filter(item =>
    query.trim()
      ? item.label.toLowerCase().includes(query.toLowerCase()) || item.labelBn.includes(query)
      : true
  ).slice(0, query.trim() ? 5 : 8);

  const navigateTo = (screen: string) => {
    setScreen(screen);
    onClose();
  };

  const group = (title: string, rows: ReactNode[]) =>
    rows.length ? (
      <section>
        <h3 className={`${plain.section} pb-1.5`}>{title}</h3>
        <div className={plain.list}>{rows}</div>
      </section>
    ) : null;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center pt-10 sm:pt-20 p-4 bg-black/50 backdrop-blur-xs" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={e => e.stopPropagation()}
        className="bg-white w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        <div className="h-14 px-5 border-b border-nv-200 flex items-center gap-3 flex-shrink-0">
          <Search size={18} className="text-ink/45 flex-shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={isBn ? "Hwehwɛ" : "Search"}
            className="flex-1 min-w-0 self-stretch bg-transparent text-ink placeholder:text-ink/40 text-[15px] focus:outline-hidden focus:shadow-none!"
          />
          <button onClick={() => (query ? setQuery("") : onClose())} aria-label={query ? "Clear" : "Close"} className="w-9 h-9 -mr-2 rounded-full hover:bg-nv-100 flex items-center justify-center text-ink cursor-pointer">
            <X size={20} strokeWidth={1.6} />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-5 flex-1">
          {group(
            isBn ? "Nnoɔma" : "Products",
            filteredProducts.map(p => (
              <ListRow
                key={p.id}
                tight
                pic={<Thumb src={p.image} />}
                name={isBn ? p.nameBn : p.name}
                sub={`${p.sku} · ${p.category}`}
                value={formatTaka(p.sellPrice)}
                valueSub={`${isBn ? "Wɔ akorae" : "In stock"} ${tNum(p.stock)}`}
                onClick={() => navigateTo("inventory")}
              />
            ))
          )}
          {group(
            isBn ? "Otɔfoɔ" : "Customers",
            filteredCustomers.map(c => (
              <ListRow
                key={c.id}
                tight
                pic={<span className={plain.avatar}>{c.avatar}</span>}
                name={isBn ? c.nameBn : c.name}
                sub={c.phone}
                value={c.due > 0 ? formatTaka(c.due) : undefined}
                onClick={() => navigateTo("dues")}
              />
            ))
          )}
          {group(
            isBn ? "Invois" : "Invoices",
            filteredSales.map(s => (
              <ListRow
                key={s.id}
                tight
                name={s.customer}
                sub={`${s.invoiceNo} · ${s.date}`}
                value={formatTaka(s.grandTotal)}
                onClick={() => {
                  setCurrentInvoice(s);
                  navigateTo("invoice");
                }}
              />
            ))
          )}
          {group(
            isBn ? "Nkratafa" : "Pages",
            navigationItems.map(item => (
              <ListRow
                key={item.id}
                tight
                leads
                pic={<item.icon size={18} strokeWidth={1.8} className="text-em-700 flex-shrink-0" />}
                name={isBn ? item.labelBn : item.label.split(" - ")[0]}
                onClick={() => navigateTo(item.id)}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
