import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight } from "lucide-react";
import ProductThumb from "./ProductThumb";

/**
 * The quiet page style: a white page, plain rows on hairlines, one green
 * button. Screens built this way share these pieces so they look the same.
 */
export const plain = {
  label: "text-[13px] text-ink/55",
  /** The one large figure a page may have. Never bold. */
  big: "num text-[30px] leading-9 font-medium tracking-tight text-ink",
  mid: "num text-lg font-medium text-ink",
  section: "flex items-center justify-between gap-3 text-[13px] font-medium text-ink/55",
  list: "border-t border-nv-100",
  row: "w-full flex items-center justify-between gap-3 py-3 border-b border-nv-100 text-[15px] text-ink text-left",
  sub: "text-[13px] text-ink/55 mt-0.5",
  /** A green word on a line. It answers a finger well above and below itself. */
  link: "relative text-[13px] font-medium text-em-700 hover:text-em-800 cursor-pointer after:absolute after:-inset-x-2 after:-inset-y-3",
  btn: "w-full h-12 flex-shrink-0 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-[15px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
  /** Beside a main button. */
  side: "h-12 flex-shrink-0 px-4 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 active:bg-nv-100 text-ink text-sm flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
  /** The buttons beside the page's name on a computer: the main one, and the others. */
  headMain: "h-10 flex-shrink-0 px-4 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
  headSide: "h-10 flex-shrink-0 px-4 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 active:bg-nv-100 text-ink text-sm flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer",
  /** The green word at the end of a list line, as tall as the line so a finger finds it. */
  act: "self-stretch flex-shrink-0 flex items-center pl-3 text-sm font-medium text-em-700 hover:text-em-800 whitespace-nowrap cursor-pointer",
  avatar: "w-9 h-9 rounded-full border border-nv-200 flex items-center justify-center text-xs font-medium text-ink/70 flex-shrink-0",
  /** Takes a line past a phone's side padding, to both edges. */
  edge: "-mx-5 px-5 lg:mx-0 lg:px-0",
};

/** The name of the page being shown. Layout knows it. */
export const PageName = createContext("");

/** A computer's line with the page's name and, on the right, its buttons. A phone has its title bar for both. */
export function PageHead({ children }: { children?: ReactNode }) {
  return (
    <div className="hidden lg:flex print:hidden sticky top-0 z-20 -mx-8 px-8 h-[72px] flex-shrink-0 items-center gap-2.5 bg-white">
      <h1 className="mr-auto pr-3 flex-shrink-0 whitespace-nowrap font-display text-xl font-semibold text-ink">{useContext(PageName)}</h1>
      <div id="page-head-actions" className="contents" />
      {children}
    </div>
  );
}

/** Puts the buttons of one part of a page beside the page's name on a computer. */
export function HeadBar({ children }: { children: ReactNode }) {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setBar(document.getElementById("page-head-actions")), []);
  return bar && createPortal(children, bar);
}

interface PlainPageProps {
  children: ReactNode;
  /** Beside the page's name on a computer: its search and its buttons. */
  bar?: ReactNode;
  /** The page's main button. On a phone it is at the bottom of the screen on a short page, after the content on a long one; on a computer beside the name. */
  footer?: ReactNode;
  /** Keeps the main button in sight while a long page is scrolled. */
  pinned?: boolean;
}

/** White page, from edge to edge. */
export default function PlainPage({ children, bar, footer, pinned }: PlainPageProps) {
  return (
    <div className="relative bg-white min-h-full flex flex-col after:absolute after:inset-x-0 after:top-full after:h-20 after:bg-white lg:after:hidden">
      <div className="flex-1 w-full max-w-xl lg:max-w-[1400px] mx-auto flex flex-col gap-5 px-5 pt-[18px] pb-4 lg:px-8 lg:pt-0 lg:pb-10">
        {/* The page's first line stands close under its name */}
        <div className="hidden lg:contents">
          <PageHead>
            {bar}
            {footer ? <div className="flex gap-2.5 [&>button]:h-10 [&>button]:w-auto [&>button]:px-4 [&>button]:text-sm">{footer}</div> : null}
          </PageHead>
        </div>
        {children}
        {footer ? (
          <div
            className={`lg:hidden mt-auto ${
              pinned
                ? // The page ends 16px above the phone's bottom bar; the button's strip reaches down to it
                  "sticky bottom-[calc(env(safe-area-inset-bottom,0px)-1rem)] -mx-5 px-5 pt-3 pb-4 -mb-8 bg-white"
                : "pt-1"
            }`}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface SplitProps {
  /** What the page opens with: above the sum where they stand one above the other, above the list where they stand side by side. */
  top?: ReactNode;
  side: ReactNode;
  /** Where they stand one above the other, the sum comes last. */
  after?: boolean;
  /** Where they stand one above the other, the sum is left out: something is being looked for in the list. */
  folded?: boolean;
  children?: ReactNode;
}

/** A wide computer's two columns: the list, and beside it what sums it up. Elsewhere they stand one above the other. */
export function Split({ top, side, after, folded, children }: SplitProps) {
  const column = "flex-col gap-5 min-w-0 empty:hidden";
  return (
    <div className={`flex flex-col gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_382px] xl:gap-x-0 ${top ? "xl:grid-rows-[auto_1fr] xl:gap-y-7" : ""}`}>
      {top ? <div className={`flex ${column} xl:pr-8`}>{top}</div> : null}
      <div
        className={`${folded ? "hidden xl:flex" : "flex"} ${column} xl:col-start-2 xl:row-start-1 ${top ? "xl:row-span-2" : ""} xl:pl-8 xl:border-l xl:border-nv-100 ${after ? "order-1 xl:order-none" : ""}`}
      >
        {side}
      </div>
      <div className={`flex ${column} xl:col-start-1 ${top ? "xl:row-start-2" : ""} xl:pr-8`}>{children}</div>
    </div>
  );
}

interface UTabsProps<T extends string> {
  items: Array<{ id: T; label: ReactNode }>;
  value: T;
  onChange: (id: T) => void;
  /** Like the row on the home screen: the words spread evenly over a phone's whole width. */
  fit?: boolean;
  /** The room around the words, so that the line runs from edge to edge. */
  className?: string;
}

/** Underline tabs. */
export function UTabs<T extends string>({ items, value, onChange, fit, className = "" }: UTabsProps<T>) {
  return (
    <div
      className={`flex text-sm overflow-x-auto no-scrollbar ${fit ? "justify-between gap-4 max-[380px]:gap-3 lg:justify-start lg:gap-8 shadow-[inset_0_-1px_0_var(--color-nv-200)]" : "gap-[18px] border-b border-nv-200"} ${className}`}
      role="tablist"
    >
      {items.map(t => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`pb-[9px] ${fit ? "" : "-mb-px"} whitespace-nowrap cursor-pointer border-b-2 ${
            value === t.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Page tabs: the words only, with a mark under the one being shown. */
export function Seg<T extends string>({ items, value, onChange }: { items: Array<{ id: T; label: ReactNode }>; value: T; onChange: (id: T) => void }) {
  return (
    <div className={`flex justify-between gap-3 lg:justify-start lg:gap-8 border-b border-nv-200 lg:text-sm ${items.length > 3 ? "text-xs" : "text-[13px]"}`} role="tablist">
      {items.map(t => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`pb-2 -mb-px whitespace-nowrap cursor-pointer border-b-2 ${
            value === t.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** A thin bar: how much of the whole this line is. `share` is 0–100; `tone` is another colour, as a class. */
export function HBar({ share, light = false, tone }: { share: number; light?: boolean; tone?: string }) {
  return (
    <div className="h-1.5 rounded-full bg-nv-100 overflow-hidden" aria-hidden>
      <div className={`h-full rounded-full ${tone ?? (light ? "bg-em-300" : "bg-em-700")}`} style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
    </div>
  );
}

/** A name and an amount over a thin bar. Pass `onClick` to make the line open something. */
export function BarRow({
  label,
  value,
  share,
  light,
  sub,
  onClick,
}: {
  label: ReactNode;
  value: ReactNode;
  share: number;
  light?: boolean;
  sub?: ReactNode;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-3 text-[13px]">
        <span className="min-w-0 truncate text-ink">{label}</span>
        <span className="num font-medium text-ink flex-shrink-0">{value}</span>
      </span>
      <span className="block mt-[5px]">
        <HBar share={share} light={light} />
      </span>
      {sub ? <span className="block text-xs text-ink/55 mt-1">{sub}</span> : null}
    </>
  );
  return onClick ? (
    <button onClick={onClick} className="block w-full text-left cursor-pointer">
      {body}
    </button>
  ) : (
    <div>{body}</div>
  );
}

/** A tab's word with how many it holds. */
export const counted = (word: ReactNode, count: ReactNode) => (
  <>
    {word} <span className="num text-ink/55">{count}</span>
  </>
);

/** A name and its number on one line. `big` is for the one large figure of a page. */
export function Figure({ label, children, big }: { label: ReactNode; children: ReactNode; big?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className={plain.label}>{label}</span>
      <span className={`num font-medium text-ink ${big ? "text-xl leading-7" : "text-[15px] leading-5"}`}>{children}</span>
    </div>
  );
}

/** One thin bar cut into parts, each as long as its value. `tone` is its colour, as a class. */
export function CutBar({ parts }: { parts: Array<{ value: number; tone: string }> }) {
  const shown = parts.filter(p => p.value > 0);
  return (
    <div className="flex gap-0.5 h-1.5" aria-hidden>
      {shown.length ? (
        shown.map(p => <span key={p.tone} className={`min-w-1 rounded-full ${p.tone}`} style={{ flex: `${p.value} 1 0` }} />)
      ) : (
        <span className="flex-1 rounded-full bg-nv-100" />
      )}
    </div>
  );
}

/** The little square that ties a name to its colour. */
export const Swatch = ({ tone = "", color }: { tone?: string; color?: string }) => (
  <span className={`w-2 h-2 rounded-xs flex-shrink-0 ${tone}`} style={color ? { background: color } : undefined} aria-hidden />
);

export const legendLine = "flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-[18px] text-ink/55";

interface LegendProps<T extends string> {
  items: Array<{ id?: T; label: string; tone: string; value?: ReactNode }>;
  /** Makes the words tappable, to see only what has that colour. `picked` is the one that is on. */
  onPick?: (id: T) => void;
  picked?: T | null;
}

/** What the colours of a bar mean. */
export function Legend<T extends string>({ items, onPick, picked }: LegendProps<T>) {
  return (
    <div className={legendLine}>
      {items.map(i => {
        const inside = (
          <>
            <Swatch tone={i.tone} />
            {i.label}
            {i.value === undefined ? null : <span className="num">{i.value}</span>}
          </>
        );
        const { id } = i;
        return onPick && id ? (
          <button
            key={i.label}
            type="button"
            aria-pressed={picked === id}
            onClick={() => onPick(id)}
            className={`-my-2 py-2 inline-flex items-center gap-1.5 cursor-pointer transition-opacity ${picked === id ? "font-medium text-ink" : picked ? "opacity-60" : ""}`}
          >
            {inside}
          </button>
        ) : (
          <span key={i.label} className="inline-flex items-center gap-1.5">
            {inside}
          </span>
        );
      })}
    </div>
  );
}

/** An item's picture in front of its line. */
export const Thumb = ({ src, size = 40 }: { src?: string; size?: number }) => (
  <span className="block flex-shrink-0" style={{ width: size, height: size }}>
    <ProductThumb
      src={src}
      alt=""
      className="w-full h-full rounded-lg border border-nv-200 bg-white p-[3px] object-contain"
      sizeClass={size > 40 ? "text-[26px] leading-none" : "text-xl leading-none"}
    />
  </span>
);

interface ListRowProps {
  /** A picture, an icon or a tick box in front. */
  pic?: ReactNode;
  name: ReactNode;
  /** The small line under the name. */
  sub?: ReactNode;
  value?: ReactNode;
  /** The small line under the value. */
  valueSub?: ReactNode;
  /** Makes the line open something. */
  onClick?: () => void;
  /** An arrow at the end: the line leads to another page. */
  leads?: boolean;
  /** For a line that opens more lines under it. */
  expanded?: boolean;
  /** For a line that is ticked with a tap. */
  ticked?: boolean;
  /** A button of its own at the end of the line. */
  action?: ReactNode;
  tight?: boolean;
  className?: string;
}

/** One line of a list: what it is on the left, how much on the right. */
export function ListRow({ pic, name, sub, value, valueSub, onClick, leads, expanded, ticked, action, tight, className = "" }: ListRowProps) {
  const inside = (
    <>
      {pic}
      <span className="flex-1 min-w-0">
        <span className="block truncate leading-5">{name}</span>
        {sub ? <span className="num block truncate mt-0.5 text-[13px] leading-[18px] text-ink/55">{sub}</span> : null}
      </span>
      {value === undefined && !valueSub ? null : (
        <span className="text-right flex-shrink-0">
          <span className="num block font-medium leading-5">{value}</span>
          {valueSub ? <span className="num block mt-0.5 text-[13px] leading-[18px] text-ink/55">{valueSub}</span> : null}
        </span>
      )}
      {leads ? <ChevronRight size={16} className="text-ink/35 flex-shrink-0" aria-hidden /> : null}
    </>
  );
  const shape = `flex-1 min-w-0 flex items-center gap-3 text-left ${tight ? "py-2.5" : "py-3"}`;
  return (
    <div className={`flex items-center gap-3 border-b border-nv-100 text-[15px] text-ink ${className}`}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-expanded={expanded}
          role={ticked === undefined ? undefined : "checkbox"}
          aria-checked={ticked}
          className={`${shape} cursor-pointer`}
        >
          {inside}
        </button>
      ) : (
        <div className={shape}>{inside}</div>
      )}
      {action}
    </div>
  );
}
