import { Fragment, useState, type CSSProperties } from "react";
import { useApp } from "../context/AppContext";
import { PERIODS, figureSize, ringPieces, type Home } from "../context/useHome";
import CustomPeriodSheet from "./CustomPeriodSheet";
import { UTabs } from "./PlainPage";
import Ring, { type RingPart } from "./Ring";

interface PartProps {
  home: Home;
  isBn: boolean;
  setScreen: (s: string, focusId?: number) => void;
}

// The chart is laid out for a 760px-tall phone. On a taller one it takes the
// extra height, so the room is used, not left as gaps. On a computer it has a height of its own.
const CHART_MIN = 36;
const CHART_MAX = 190;

const label = "text-[13px] leading-4 text-ink/55 truncate";

/** Today, Week, Month, Custom: the days the figures and the chart cover. */
export function HomePeriods({ home, isBn, className }: Pick<PartProps, "home" | "isBn"> & { className?: string }) {
  const { tNum } = useApp();
  const { period, customDays } = home;
  return (
    <>
      <UTabs
        fit
        className={className}
        items={PERIODS.map(p => ({
          id: p.id,
          label:
            p.id === "custom" && period === "custom"
              ? isBn
                ? `Nna ${tNum(customDays)}`
                : `${tNum(customDays)} ${customDays === 1 ? "day" : "days"}`
              : isBn
                ? p.labelBn
                : p.label,
        }))}
        value={period}
        onChange={home.choosePeriod}
      />
      {home.customOpen && <CustomPeriodSheet isBn={isBn} value={home.custom} onShow={home.showRange} onClose={() => home.setCustomOpen(false)} />}
    </>
  );
}

/** Sales, expense and profit of those days. */
export function HomeFigures({ home, isBn, setScreen }: PartProps) {
  const { incomeText, expenseText, profitText, profit } = home;
  const figure = `num font-medium leading-5 mt-[3px] lg:text-2xl lg:leading-8 truncate ${figureSize(incomeText, expenseText, profitText)}`;
  const cell = "min-w-0 text-left";
  const cellNext = `${cell} border-l border-nv-100 pl-3.5 lg:pl-6`;
  return (
    <div className="grid grid-cols-3">
      <button onClick={() => setScreen("cash")} className={`${cell} cursor-pointer`}>
        <div className={`${label} flex items-center`}>
          <span className="w-2 h-2 rounded-[2px] bg-em-700 mr-1.5 flex-shrink-0" aria-hidden />
          <span className="truncate">{isBn ? "Tɔn sika" : "Sales"}</span>
        </div>
        <div className={`${figure} text-ink`}>{incomeText}</div>
      </button>
      <button onClick={() => setScreen("expenses")} className={`${cellNext} cursor-pointer`}>
        <div className={label}>{isBn ? "Dukan Ka" : "Expense"}</div>
        <div className={`${figure} text-ink`}>{expenseText}</div>
      </button>
      <button onClick={() => setScreen("reports")} className={`${cellNext} cursor-pointer`}>
        <div className={label}>{profit < 0 ? (isBn ? "Nkogu" : "Loss") : isBn ? "Mfasoɔ" : "Profit"}</div>
        <div className={`${figure} ${profit > 0 ? "text-em-700" : "text-ink"}`}>{profitText}</div>
      </button>
    </div>
  );
}

/** Sales as bars, with the period before standing light behind them, and how the counter has gone today. */
export function HomeChart({ home, isBn, setScreen }: PartProps) {
  const { sales, products, tNum, formatTaka } = useApp();
  const { bars, tallest, dense, hourly, hasBefore, beforeWord, todayWord, picked, setPicked, pickedBar, shop, openSales } = home;
  // A finger taps a bar to read it; a mouse only passes over it
  const [byMouse] = useState(() => window.matchMedia("(min-width: 1024px) and (hover: hover)").matches);

  // Where the tapped bar's amount sits under the chart: under the bar, kept inside the chart
  const readoutAt = (i: number): CSSProperties => {
    const centre = ((i + 0.5) / bars.length) * 100;
    if (centre < 22) return { left: 0 };
    if (centre > 78) return { right: 0 };
    return { left: `${centre}%`, transform: "translateX(-50%)" };
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div
        className="relative grid border-b border-nv-200 flex-1 min-h-0 lg:flex-none lg:h-[260px] lg:max-h-none!"
        onMouseLeave={byMouse ? () => setPicked(null) : undefined}
        style={{
          minHeight: CHART_MIN,
          maxHeight: CHART_MAX,
          gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`,
          columnGap: hourly ? 1 : dense ? 2 : 0,
        }}
      >
        {bars.map((b, i) => {
          const dark = picked !== null ? picked === i : b.inPeriod;
          const shape = hourly ? "inset-x-0 rounded-t-[2px]" : "inset-x-0 mx-auto max-w-4 lg:max-w-9 rounded-t-[4px]";
          const height = (v: number) => `${Math.max(6, (v / tallest) * 100)}%`;
          return (
            <button
              key={b.key}
              type="button"
              onClick={byMouse ? undefined : () => setPicked(p => (p === i ? null : i))}
              onMouseEnter={byMouse ? () => setPicked(i) : undefined}
              aria-label={`${b.full}: ${formatTaka(b.value)}${b.before > 0 ? `, ${beforeWord} ${formatTaka(b.before)}` : ""}`}
              aria-pressed={picked === i}
              className="relative h-full cursor-pointer"
            >
              {/* The period before stands behind, in the lightest green */}
              {b.before > 0 && (
                <span className={`absolute bottom-0 bg-em-200 ${shape}`} style={{ height: height(b.before) }} />
              )}
              {b.value > 0 && (
                <span
                  className={`absolute bottom-0 transition-colors ${shape} ${dark ? "bg-em-700" : "bg-em-300"}`}
                  style={{ height: height(b.value) }}
                />
              )}
            </button>
          );
        })}
        {/* A new shop: what to do first, where its sales will stand */}
        {sales.length === 0 && (
          <button
            type="button"
            onClick={() => setScreen(products.length ? "pos" : "addproduct")}
            className="absolute inset-0 m-auto h-11 w-fit px-4 text-sm font-medium text-em-700 cursor-pointer"
          >
            {products.length ? (isBn ? "Yɛ wo tɔn a ɛdi kan" : "Make your first sale") : isBn ? "Fa wo adeɛ a ɛdi kan ka ho" : "Add your first product"}
          </button>
        )}
      </div>
      <div className="flex-shrink-0 relative h-[13px] mt-[5px] text-[11px] leading-[13px] lg:h-4 lg:text-xs lg:leading-4 text-ink/55">
        {pickedBar ? (
          <span className="absolute top-0 whitespace-nowrap text-ink font-medium" style={readoutAt(picked as number)}>
            {pickedBar.full} · <span className="num">{formatTaka(pickedBar.value)}</span>
          </span>
        ) : dense ? (
          bars.map((b, i) =>
            b.tick ? (
              <span
                key={b.key}
                className={`absolute top-0 whitespace-nowrap ${i === bars.length - 1 && b.tick === todayWord ? "text-ink font-medium" : ""}`}
                style={i === 0 ? { left: 0 } : i === bars.length - 1 ? { right: 0 } : { left: `${((i + 0.5) / bars.length) * 100}%`, transform: "translateX(-50%)" }}
              >
                {b.tick}
              </span>
            ) : null
          )
        ) : (
          <div className="grid text-center" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
            {bars.map(b => (
              <span key={b.key} className={b.tick === todayWord ? "text-ink font-medium" : ""}>
                {b.tick}
              </span>
            ))}
          </div>
        )}
      </div>
      {/* Under the chart: what the light bars are, and how the counter has gone today */}
      <div className="flex-shrink-0 h-[14px] mt-1.5 flex justify-between gap-3 text-xs leading-[14px] text-ink/55 whitespace-nowrap">
        <span className="min-w-0 truncate">
          {hasBefore && (
            <>
              <span className="inline-block w-[7px] h-[7px] rounded-[2px] bg-em-200 mr-[5px]" aria-hidden />
              {beforeWord}
              {pickedBar && pickedBar.before > 0 && (
                <>
                  {" · "}
                  <span className="num">{formatTaka(pickedBar.before)}</span>
                </>
              )}
            </>
          )}
        </span>
        {shop && (
          <button type="button" onClick={openSales} className="relative flex-shrink-0 cursor-pointer after:absolute after:-inset-x-2 after:-inset-y-3">
            {isBn
              ? `Tɔn ${tNum(shop.count)}${shop.last ? ` · ${shop.last}` : ""}`
              : `${tNum(shop.count)} ${shop.count === 1 ? "sale" : "sales"}${shop.last ? ` · last ${shop.last}` : ""}`}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * One job to do today, as a ring: a piece per customer, item or bill, the ones
 * that come first drawn dark, and how many there are in the middle. Under it:
 * what to do, what the whole lot comes to, and how many come first.
 */
function JobRing({
  verb,
  count,
  pieces,
  amount,
  note,
  marked,
  size,
  onClick,
}: {
  verb: string;
  /** How many customers, items or bills there are, as written in the middle. */
  count: string;
  pieces: RingPart[];
  amount: string;
  note: string;
  /** The note counts the dark pieces, so it carries their colour. */
  marked: boolean;
  /** Text size of the amount, the same for the three rings. */
  size: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="min-w-0 flex flex-col items-center text-center rounded-xl cursor-pointer active:bg-nv-50 transition-colors"
    >
      <Ring size={64} stroke={6} gap={5} parts={pieces}>
        <span className="num text-lg font-medium text-ink">{count}</span>
      </Ring>
      <span className="mt-2 max-w-full truncate text-[13px] leading-4 font-semibold text-em-700">{verb}</span>
      <span className={`mt-px max-w-full truncate num font-medium leading-5 text-ink ${size}`}>{amount || "\u00A0"}</span>
      <span className="mt-[3px] max-w-full truncate text-xs leading-[14px] text-ink/55">
        {marked && <span className="inline-block w-[7px] h-[7px] rounded-[2px] bg-em-700 mr-[5px]" aria-hidden />}
        {note || "\u00A0"}
      </span>
    </button>
  );
}

/** What to do today: whom to collect from, what to buy, whom to pay. */
export function HomeJobs({ home }: Pick<PartProps, "home">) {
  const { tNum } = useApp();
  const { jobs, jobFigure } = home;
  return (
    <div className="grid grid-cols-3">
      {jobs.map(j => (
        <JobRing
          key={j.id}
          verb={j.verb}
          count={tNum(j.count)}
          pieces={ringPieces(j.count, j.first)}
          amount={j.amount}
          note={j.note}
          marked={j.first > 0}
          size={jobFigure}
          onClick={j.open}
        />
      ))}
    </div>
  );
}

/** The money on hand, and where it sits. */
export function HomeMoney({ home, isBn, setScreen, className = "" }: PartProps & { className?: string }) {
  const { formatTaka } = useApp();
  const { moneyRows, moneyTotalText, moneyTotalSize } = home;
  return (
    <button
      onClick={() => setScreen("cash")}
      aria-label={isBn ? "Sika" : "Money"}
      className={`w-full flex items-center gap-5 max-[350px]:gap-3 text-left cursor-pointer ${className}`}
    >
      <Ring size={84} stroke={8} gap={2} parts={moneyRows.map(m => ({ share: m.amount, tone: m.tone }))}>
        {moneyTotalSize && <span className={`num font-medium text-ink ${moneyTotalSize}`}>{moneyTotalText}</span>}
      </Ring>
      {/* Every amount opens at the same place, so a longer one grows to the right */}
      <span className="flex-1 min-w-0 grid grid-cols-[minmax(0,1fr)_minmax(108px,auto)] max-[350px]:grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-2">
        {moneyRows.map(m => (
          <Fragment key={m.id}>
            <span className={`${label} flex min-w-0 items-center`}>
              <span className={`w-2 h-2 rounded-[2px] mr-1.5 flex-shrink-0 ${m.key}`} aria-hidden />
              <span className="truncate">{m.name}</span>
            </span>
            <span className="num text-left font-medium text-[15px] leading-5 text-ink whitespace-nowrap">{formatTaka(m.amount)}</span>
          </Fragment>
        ))}
      </span>
    </button>
  );
}
