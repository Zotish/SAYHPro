import { useState, type ReactNode } from "react";
import { useApp, cleanProductName } from "../context/AppContext";
import { useKept } from "../context/Trail";
import { costOfAdvice as costOf, useBuyAdvice } from "../context/useBuyAdvice";
import BuyStockSheet from "../components/BuyStockSheet";
import { daysInRange } from "../components/DateRangeCalendar";
import PeriodSheet, { lastDays, periodLabel, periodRange, type Period } from "../components/PeriodSheet";
import PlainPage, { Figure, ListRow, Thumb, UTabs, counted, plain } from "../components/PlainPage";
import { MainButton, TickBox } from "../components/SheetKit";
import TitleBar, { BarPeriod } from "../components/TitleBar";
import { inRange, recordTime, type RestockAdvice } from "../utils/erpCalculations";

interface BuyAdvisoryProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const pesewas = (n: number) => Math.round(n * 100) / 100;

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

  const { all: advice, toBuy, urgent } = useBuyAdvice(daysInRange(period.from, period.to), period.to);
  const shown = filter === "buy" ? toBuy : advice.filter(a => a.tier === filter);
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
        sub={a.stock <= 0 ? (isBn ? "Asa" : "Out") : left}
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
      bar={
        <button onClick={() => setShowPeriod(true)} className={plain.headSide}>
          <span className="num">{periodLabel(period, isBn, true)}</span>
        </button>
      }
      footer={
        filter === "buy" && toBuy.length > 0 ? (
          <MainButton isBn={isBn} onClick={() => setBuying(true)} need={ticked.length === 0 && { say: isBn ? "Paw adeɛ" : "Choose an item" }}>
            {isBn ? "Tɔ" : "Buy"}
            {ticked.length > 0 ? <span className="num -ml-1">{`${tNum(ticked.length)} · ${formatTaka(costOf(ticked))}`}</span> : null}
          </MainButton>
        ) : null
      }
    >
      <TitleBar>
        <BarPeriod period={period} isBn={isBn} onClick={() => setShowPeriod(true)} />
      </TitleBar>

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
          <div className={`flex flex-col gap-5 ${urgent.length && soon.length ? "lg:grid lg:grid-cols-2 lg:gap-x-10 lg:items-start" : ""}`}>
            {group(isBn ? "Tɔ seesei" : "Buy now", urgent)}
            {group(isBn ? "Dapɛn yi" : "This week", soon)}
          </div>
        </>
      ) : (
        <div className="-mt-5 lg:grid lg:grid-cols-2 lg:gap-x-10">{shown.map(row)}</div>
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
