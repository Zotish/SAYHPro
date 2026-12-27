import { Fragment, type ReactNode } from "react";
import { Swatch } from "./PlainPage";
import Ring from "./Ring";

/**
 * Every place money can sit or a customer can pay from, in a fixed order, so
 * that each keeps one colour on every page. A card pays into the bank.
 */
export const MONEY_PLACES = ["bank", "due", "cash", "bkash", "rocket", "nagad"];

/** Validated categorical order (fixed, never cycled past "Other"). */
const SERIES_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#6250d6", "#e34948"]
  // The dark theme has its own step of each (index.css)
  .map((hex, i) => `var(--series-${i + 1}, ${hex})`);
const OTHER_COLOR = "#a3a9b3";

interface RingItem {
  name: string;
  value: number;
}

/**
 * Cuts a whole into its largest named parts; the rest fold into "Other". `order`
 * holds every name there can be, so a part keeps its colour when the data changes.
 */
function namedParts(items: RingItem[], order: string[] = [], max = 6, otherLabel = "Other"): Array<RingItem & { color: string }> {
  const positive = items.filter(i => i.value > 0).sort((a, b) => b.value - a.value);
  const stable = order.length ? order : positive.map(i => i.name);
  const colorOf = (name: string) => (name === otherLabel ? undefined : SERIES_COLORS[stable.indexOf(name)]) ?? OTHER_COLOR;

  // Names without a slot of their own fold into "Other" together with the tail
  const named = positive.filter(i => colorOf(i.name) !== OTHER_COLOR).slice(0, max);
  const rest = positive.filter(i => !named.includes(i));
  return [
    ...named.map(i => ({ ...i, color: colorOf(i.name) })),
    ...(rest.length ? [{ name: otherLabel, value: rest.reduce((s, i) => s + i.value, 0), color: OTHER_COLOR }] : []),
  ];
}

/** The whole, in the middle of its ring. A long amount is set smaller, so it never touches the ring. */
export const RingTotal = ({ label, children }: { label?: string; children: string }) => (
  <>
    {label ? <span className="text-xs leading-4 text-ink/55">{label}</span> : null}
    <span className={`num font-medium text-ink ${children.length > 12 ? "text-[11px] leading-4" : children.length > 8 ? "text-[13px] leading-5" : "text-[17px] leading-6"}`}>{children}</span>
  </>
);

interface RingListProps {
  items: RingItem[];
  /** Every name there can be, so each keeps its colour when the numbers change. */
  order: string[];
  /** Outer width of the ring, in px. */
  size: number;
  /** In the middle of the ring. */
  children: ReactNode;
  format: (value: number) => string;
  otherLabel?: string;
  /** Lists the names with nothing in them too. */
  showZero?: boolean;
  /** Makes every name tappable. */
  onSelect?: (name: string) => void;
}

/**
 * What a whole is made of: a ring in pieces and, beside it, every piece with its
 * name, amount and share. On a small phone the ring gives the names some of its
 * room; where long amounts leave them none, it stands above them.
 */
export default function RingList({ items, order, size, children, format, otherLabel, showZero, onSelect }: RingListProps) {
  const parts = namedParts(items, order, 6, otherLabel);
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const rows = [...parts, ...(showZero ? items.filter(i => i.value <= 0).map(i => ({ ...i, color: "" })) : [])];
  const shareOf = (value: number) => `${total > 0 ? Math.max(0, Math.round((value / total) * 100)) : 0}%`;
  // The room the list asks for beside the ring. A comma or a point takes half a digit
  const digits = Math.max(...rows.map(r => format(r.value)).map(text => text.length - (text.match(/[,.]/g)?.length ?? 0) / 2));
  const pad = onSelect ? "py-[5px]" : "";

  return (
    <div className="flex flex-wrap items-center justify-center gap-4 max-[380px]:gap-x-3 lg:gap-x-3">
      <div className="max-[380px]:[zoom:0.8]">
        <Ring size={size} stroke={13} gap={3} parts={parts.map(p => ({ share: p.value, color: p.color }))}>
          {children}
        </Ring>
      </div>
      <div
        className={`flex-1 min-w-0 grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-1.5 text-sm leading-5 ${onSelect ? "" : rows.length > 5 ? "gap-y-1" : "gap-y-[7px]"}`}
        style={{ flexBasis: `calc(${digits}ch + 104px)` }}
      >
        {rows.map((r, i) => {
          const line = i + 1;
          return (
            <Fragment key={r.name}>
              <span
                className={`min-w-0 flex items-baseline gap-1.5 text-[13px] max-[380px]:text-xs leading-[18px] text-ink/60 ${pad}`}
                style={{ gridArea: `${line} / 1` }}
              >
                <Swatch color={r.color} tone={r.color ? "" : "border border-nv-300"} />
                <span className="line-clamp-2 break-words">{r.name}</span>
              </span>
              <span className={`num font-medium text-ink ${pad}`} style={{ gridArea: `${line} / 2` }}>
                {format(r.value)}
              </span>
              <span className={`num text-right text-xs text-ink/55 ${pad}`} style={{ gridArea: `${line} / 3` }}>
                {shareOf(r.value)}
              </span>
              {/* The button lies over its whole line, so that all lines can share the columns of one grid */}
              {onSelect && r.name !== otherLabel ? (
                <button
                  type="button"
                  onClick={() => onSelect(r.name)}
                  aria-label={`${r.name} ${format(r.value)}`}
                  className="self-stretch cursor-pointer"
                  style={{ gridArea: `${line} / 1 / auto / -1` }}
                />
              ) : null}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
