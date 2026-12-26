import { useMemo, useState, type ReactNode } from "react";
import { useApp, cleanProductName, type NewPurchase } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { daysInRange } from "../components/DateRangeCalendar";
import PeriodSheet, { lastDays, periodLabel, periodRange, type Period } from "../components/PeriodSheet";
import PlainPage, { Figure, ListRow, Thumb, UTabs, counted, plain } from "../components/PlainPage";
import PlainSheet, { AmountInput, Row, TickBox, mainButton } from "../components/SheetKit";
import TitleBar, { BarPeriod } from "../components/TitleBar";
import { calculateRestockAdvisory, inRange, recordTime, type RestockAdvice, type RestockTier } from "../utils/erpCalculations";
import { itemKey, usualSuppliers } from "../utils/purchaseHistory";

interface BuyAdvisoryProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const pesewas = (n: number) => Math.round(n * 100) / 100;
const costOf = (list: RestockAdvice[]) => pesewas(list.reduce((sum, a) => sum + a.budget, 0));

/**
 * "What to buy next" — every stocked item ranked by how soon it runs out at its
 * real selling rate, with a suggested quantity and cost. What can not wait is
 * ticked already; the button buys all that is ticked.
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
  const urgent = toBuy.filter(a => a.tier === "urgent");
  const soon = toBuy.filter(a => a.tier === "soon");

  // Only what the owner ticked or unticked is kept: the rest follows the advice
  const [ticks, setTicks] = useKept<Record<number, boolean>>("advisory.ticks", {});
  const isTicked = (a: RestockAdvice) => ticks[a.productId] ?? (urgent.length === 0 || a.tier === "urgent");
  const ticked = toBuy.filter(isTicked);

  const row = (a: RestockAdvice) => {
    const p = products.find(x => x.id === a.productId);
    const lasts = a.daysLeft === null ? (isBn ? "ɛntɔn" : "no recent sales") : isBn ? `nna ${tNum(a.daysLeft)}` : `${tNum(a.daysLeft)} ${a.daysLeft === 1 ? "day" : "days"}`;
    const left = `${isBn ? `Aka ${tNum(pesewas(a.stock))}` : `${tNum(pesewas(a.stock))} left`} · ${lasts}`;
    if (filter !== "buy") {
      return (
        <ListRow key={a.productId} pic={<Thumb src={p?.image} />} name={cleanProductName(a.productName)} sub={left} value={`${tNum(a.perWeek)}/${isBn ? "dapɛn" : "wk"}`} />
      );
    }
    const packs = p?.packSize && p.packSize > 1 ? Math.ceil(a.suggestedQty / p.packSize) : 0;
    const on = isTicked(a);
    return (
      <ListRow
        key={a.productId}
        ticked={on}
        onClick={() => setTicks(prev => ({ ...prev, [a.productId]: !on }))}
        pic={
          <>
            <TickBox on={on} />
            <Thumb src={p?.image} size={34} />
          </>
        }
        // On a narrow phone a long name takes two lines
        name={<span className="text-sm leading-[18px] whitespace-normal line-clamp-2">{cleanProductName(a.productName)}</span>}
        sub={a.stock <= 0 ? (isBn ? "Asa" : "Out of stock") : left}
        value={`${isBn ? "Tɔ" : "Buy"} ${tNum(a.suggestedQty)}`}
        valueSub={[packs ? `${tNum(packs)} ${p?.packLabel || "packs"}` : "", formatTaka(a.budget)].filter(Boolean).join(" · ")}
      />
    );
  };
  const group = (title: ReactNode, list: RestockAdvice[]) =>
    list.length > 0 && (
      <section>
        <div className={plain.section}>
          <h2>{title}</h2>
          <span className="num text-ink">{formatTaka(costOf(list))}</span>
        </div>
        <div className={`${plain.list} mt-2.5`}>{list.map(row)}</div>
      </section>
    );

  return (
    <PlainPage
      pinned
      footer={
        filter === "buy" && toBuy.length > 0 ? (
          <button onClick={() => setBuying(true)} disabled={ticked.length === 0} className={plain.btn}>
            {isBn ? "Tɔ" : "Buy"}
            {ticked.length > 0 ? <span className="num -ml-1">{`${tNum(ticked.length)} · ${formatTaka(costOf(ticked))}`}</span> : null}
          </button>
        ) : null
      }
    >
      <TitleBar>
        <BarPeriod period={period} isBn={isBn} onClick={() => setShowPeriod(true)} />
      </TitleBar>
      <div className="hidden lg:flex justify-end">
        <button onClick={() => setShowPeriod(true)} className={plain.side}>
          <span className="num">{periodLabel(period, isBn, true)}</span>
        </button>
      </div>

      <UTabs
        fit
        items={[
          { id: "buy", label: counted(isBn ? "Tɔ" : "To buy", tNum(toBuy.length)) },
          { id: "safe", label: counted(isBn ? "Ɛdɔɔso" : "Enough", tNum(advice.filter(a => a.tier === "safe").length)) },
          { id: "slow", label: counted(isBn ? "Brɛoo" : "Slow", tNum(advice.filter(a => a.tier === "slow").length)) },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink/55">
          {filter === "buy" ? (isBn ? "Biribiara nhia seesei" : "Nothing needs buying right now") : isBn ? "Biribiara nni ha" : "No items here"}
        </p>
      ) : filter === "buy" ? (
        <>
          <Figure big label={isBn ? "Sika a ɛhia" : "Restock cost"}>
            {formatTaka(costOf(toBuy))}
          </Figure>
          {group(isBn ? "Tɔ seesei" : "Buy now", urgent)}
          {group(isBn ? "Dapɛn yi" : "This week", soon)}
        </>
      ) : (
        <div className="-mt-5">{shown.map(row)}</div>
      )}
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
      {buying && <BuyStockSheet advice={ticked} isBn={isBn} onClose={() => setBuying(false)} />}
    </PlainPage>
  );
}

/** What was ticked on the page, to set how many and pay. Paid from one account, booked per supplier. */
function BuyStockSheet({ advice, isBn, onClose }: { advice: RestockAdvice[]; isBn: boolean; onClose: () => void }) {
  const { products, purchases, accounts, addPurchases, askIfShort, formatTaka, tNum } = useApp();
  const [lines, setLines] = useState(() =>
    advice.map(a => ({
      id: a.productId,
      name: a.productName,
      qty: String(a.suggestedQty),
      cost: products.find(p => p.id === a.productId)?.buyPrice || 0,
      daysLeft: a.stock > 0 ? a.daysLeft : 0,
      out: a.stock <= 0,
      on: true,
    }))
  );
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
    askIfShort(accountId, total, () => {
      addPurchases([...orders.values()]);
      onClose();
    });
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
