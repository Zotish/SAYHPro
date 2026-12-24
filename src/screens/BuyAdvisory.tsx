import { useMemo, useState } from "react";
import { ShoppingBag } from "lucide-react";
import { useApp, cleanProductName, type NewPurchase } from "../context/AppContext";
import { useKept } from "../context/Trail";
import ProductThumb from "../components/ProductThumb";
import { daysInRange } from "../components/DateRangeCalendar";
import PeriodSheet, { lastDays, periodLabel, periodRange, type Period } from "../components/PeriodSheet";
import PlainSheet, { AmountInput, Row, TickBox, mainButton } from "../components/SheetKit";
import { calculateRestockAdvisory, inRange, recordTime, type RestockAdvice, type RestockTier } from "../utils/erpCalculations";
import { itemKey, usualSuppliers } from "../utils/purchaseHistory";

interface BuyAdvisoryProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const TIER_TEXT: Record<RestockTier, { en: string; bn: string; tone: string }> = {
  urgent: { en: "Buy now", bn: "Tɔ seesei", tone: "text-ink" },
  soon: { en: "This week", bn: "Dapɛn yi", tone: "text-ink" },
  safe: { en: "Enough", bn: "Ɛdɔɔso", tone: "text-ink/45" },
  slow: { en: "Selling slowly", bn: "Ɛkɔ brɛoo", tone: "text-ink/45" },
};

/**
 * "What to buy next" — every stocked item ranked by how soon it runs out at its
 * real selling rate, with a suggested quantity and budget.
 */
export default function BuyAdvisory({ lang }: BuyAdvisoryProps) {
  const { products, sales, formatTaka, tNum } = useApp();
  const isBn = lang === "bn";
  const [filter, setFilter] = useKept<"buy" | "safe" | "slow">("advisory.filter", "buy");

  // Selling rate is measured over these days
  const [period, setPeriod] = useKept<Period>("advisory.period", () => lastDays(30));
  const [showPeriod, setShowPeriod] = useState(false);
  const [buying, setBuying] = useState(false);

  const advice = useMemo(
    () => calculateRestockAdvisory({ products, sales, windowDays: daysInRange(period.from, period.to), referenceDate: new Date(period.to) }),
    [products, sales, period]
  );
  const rank: Record<RestockTier, number> = { urgent: 0, soon: 1, safe: 2, slow: 3 };
  const soonest = (a: RestockAdvice, b: RestockAdvice) => rank[a.tier] - rank[b.tier] || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999);
  const toBuy = advice.filter(a => a.tier === "urgent" || a.tier === "soon").sort(soonest);
  const shown = filter === "buy" ? toBuy : advice.filter(a => a.tier === filter).sort(soonest);
  const budget = toBuy.reduce((s, a) => s + a.budget, 0);
  const urgentCount = toBuy.filter(a => a.tier === "urgent").length;

  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => setBuying(true)}
          disabled={toBuy.length === 0}
          className="h-11 px-3 flex items-center justify-center gap-2 bg-em-50 hover:bg-em-100 active:bg-em-200 border border-em-200 text-em-800 rounded-xl text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ShoppingBag size={16} /> {isBn ? "Hyɛ ase tɔ" : "Start purchase"}
        </button>
        <button
          onClick={() => setShowPeriod(true)}
          className="h-11 px-3 flex items-center justify-center bg-em-50 hover:bg-em-100 active:bg-em-200 border border-em-200 text-em-800 rounded-xl text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap"
        >
          <span className="truncate num">{periodLabel(period, isBn, true)}</span>
        </button>
      </div>

      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Sika a ɛhia" : "Restock cost"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(Math.round(budget))}</div>
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Wobɛtɔ" : "To buy"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1">{tNum(toBuy.length)}</div>
          </div>
        </div>
        {urgentCount > 0 && (
          <div className="flex items-center gap-3 px-4 sm:px-5 py-3 border-t border-nv-100 text-xs text-ink/55">
            <span>
              {isBn ? "Tɔ seesei" : "Buy now"} <span className="num font-bold text-ink">{tNum(urgentCount)}</span>
            </span>
          </div>
        )}
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-nv-100">
          <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Nneɛma" : "Items"}</h3>
          <div className="inline-flex items-center gap-4 border-b border-nv-200">
            {([
              { id: "buy", label: isBn ? "Tɔ" : "To buy" },
              { id: "safe", label: isBn ? "Ɛdɔɔso" : "Enough" },
              { id: "slow", label: isBn ? "Brɛoo" : "Slow" },
            ] as const).map(f => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`pb-2 -mb-px text-xs whitespace-nowrap border-b-2 cursor-pointer ${
                  filter === f.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink/55">
            {filter === "buy" ? (isBn ? "Biribiara nhia seesei." : "Nothing needs buying right now.") : isBn ? "Biribiara nni ha." : "No items here."}
          </div>
        ) : (
          <div className="divide-y divide-nv-100">
            {shown.map(a => {
              const p = products.find(x => x.id === a.productId);
              const t = TIER_TEXT[a.tier];
              const packs = p?.packSize && p.packSize > 1 && a.suggestedQty > 0 ? Math.ceil(a.suggestedQty / p.packSize) : 0;
              return (
                <div key={a.productId} className="px-4 py-3 flex items-center gap-3">
                  <ProductThumb
                    src={p?.image}
                    alt={a.productName}
                    className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                    sizeClass="text-xl"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">{cleanProductName(a.productName)}</div>
                    <div className="text-xs text-ink/50 truncate mt-0.5">
                      <span className={`font-semibold ${t.tone}`}>{isBn ? t.bn : t.en}</span> · {isBn ? "Aka" : "Left"} {tNum(Math.round(a.stock * 10) / 10)} ·{" "}
                      {a.daysLeft === null ? (isBn ? "ɛntɔn" : "no recent sales") : `~${tNum(a.daysLeft)} ${isBn ? "nna" : a.daysLeft === 1 ? "day" : "days"}`}
                    </div>
                  </div>
                  {a.suggestedQty > 0 && (filter === "buy" || a.tier === "urgent" || a.tier === "soon") ? (
                    <div className="text-right flex-shrink-0">
                      <div className="num text-sm font-bold text-ink">
                        {isBn ? "Tɔ" : "Buy"} {tNum(a.suggestedQty)}
                      </div>
                      <div className="num text-xs text-ink/50">
                        {packs ? `${tNum(packs)} ${p?.packLabel || "packs"} · ` : ""}
                        {formatTaka(Math.round(a.budget))}
                      </div>
                    </div>
                  ) : (
                    <div className="num text-xs text-ink/45 text-right flex-shrink-0">
                      {tNum(a.perWeek)}/{isBn ? "dapɛn" : "wk"}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {showPeriod && (
        <PeriodSheet
          isBn={isBn}
          value={period}
          amountName={isBn ? "Tɔn" : "Sales"}
          amountOf={p => sales.filter(s => inRange(recordTime(s), periodRange(p))).reduce((sum, s) => sum + s.grandTotal, 0)}
          onShow={p => {
            setPeriod(p);
            setShowPeriod(false);
          }}
          onClose={() => setShowPeriod(false)}
        />
      )}
      {buying && <BuyStockSheet advice={toBuy} isBn={isBn} onClose={() => setBuying(false)} />}
    </div>
  );
}

/** What to buy, the soonest to run out first and already ticked. Paid from one account, booked per supplier. */
function BuyStockSheet({ advice, isBn, onClose }: { advice: RestockAdvice[]; isBn: boolean; onClose: () => void }) {
  const { products, purchases, accounts, addPurchases, formatTaka, tNum } = useApp();
  const [lines, setLines] = useState(() => {
    const urgent = advice.some(a => a.tier === "urgent");
    return advice.map(a => ({
      id: a.productId,
      name: a.productName,
      qty: String(a.suggestedQty),
      cost: products.find(p => p.id === a.productId)?.buyPrice || 0,
      daysLeft: a.stock > 0 ? a.daysLeft : 0,
      out: a.stock <= 0,
      on: !urgent || a.tier === "urgent",
    }));
  });
  const [accountId, setAccountId] = useState(accounts[0]?.id || "cash");
  const [picking, setPicking] = useState(false);

  const account = accounts.find(a => a.id === accountId);
  const change = (id: number, patch: { qty?: string; on?: boolean }) => setLines(prev => prev.map(l => (l.id === id ? { ...l, ...patch } : l)));
  const buying = lines.filter(l => l.on && Number(l.qty) > 0);
  const total = Math.round(buying.reduce((sum, l) => sum + Number(l.qty) * l.cost, 0) * 100) / 100;

  const save = () => {
    if (buying.length === 0) return;
    const usual = usualSuppliers(purchases);
    const orders = new Map<string, NewPurchase>();
    for (const l of buying) {
      // Never bought before: better no name at all than the wrong supplier's
      const supplier = usual.get(itemKey(l.name)) || "Market";
      const order = orders.get(supplier) || {
        supplier,
        date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        items: [],
        paid: 0,
        paymentMethod: accountId,
      };
      order.items.push({ product: l.name, qty: Number(l.qty), cost: l.cost });
      order.paid = Math.round((order.paid + Number(l.qty) * l.cost) * 100) / 100;
      orders.set(supplier, order);
    }
    addPurchases([...orders.values()]);
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Tɔ nneɛma" : "Buy stock"}
      footer={
        <button onClick={save} disabled={buying.length === 0} className={mainButton}>
          {isBn ? `Tɔ nneɛma ${tNum(buying.length)}` : `Buy ${tNum(buying.length)} ${buying.length === 1 ? "item" : "items"}`} · {formatTaka(total)}
        </button>
      }
      list={
        picking
          ? {
              title: isBn ? "Tua fi" : "From",
              value: accountId,
              items: accounts.map(a => ({ id: a.id, label: a.name, value: formatTaka(a.balance) })),
              onPick: id => {
                setAccountId(id);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      {lines.map(l => (
        <div key={l.id} className="flex items-center gap-3.5 min-h-[60px] border-b border-nv-100 text-base sm:text-[15px] text-ink">
          <button type="button" aria-pressed={l.on} aria-label={cleanProductName(l.name)} onClick={() => change(l.id, { on: !l.on })} className="self-stretch flex items-center cursor-pointer">
            <TickBox on={l.on} />
          </button>
          <span className="flex-1 min-w-0">
            <span onClick={() => change(l.id, { on: !l.on })} className="block truncate leading-5 cursor-pointer">
              {cleanProductName(l.name)}
            </span>
            <span className="num mt-0.5 flex items-baseline gap-1 text-[13px] leading-5 text-ink/55 whitespace-nowrap">
              <label className="border-b border-nv-300 focus-within:border-em-700 cursor-text">
                <AmountInput value={l.qty} onChange={qty => change(l.id, { qty, on: true })} unit="" decimals={3} name={`${cleanProductName(l.name)}: ${isBn ? "dodoɔ" : "how many"}`} />
              </label>
              × {formatTaka(l.cost)}
              {l.out ? ` · ${isBn ? "asa" : "out"}` : l.daysLeft === null ? "" : ` · ${isBn ? `nna ${tNum(l.daysLeft)}` : `${tNum(l.daysLeft)} ${l.daysLeft === 1 ? "day" : "days"} left`}`}
            </span>
          </span>
          <span className={`num flex-shrink-0 ${l.on ? "" : "text-ink/55"}`}>{formatTaka(Math.round((Number(l.qty) || 0) * l.cost * 100) / 100)}</span>
        </div>
      ))}
      <Row label={isBn ? "Ne nyinaa" : "Total"} sum>
        {formatTaka(total)}
      </Row>
      <Row label={isBn ? "Tua fi" : "From"} onClick={() => setPicking(true)} end>
        {account ? `${account.name} · ${formatTaka(account.balance)}` : ""}
      </Row>
    </PlainSheet>
  );
}
