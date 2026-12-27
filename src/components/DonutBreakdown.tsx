import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

/** Validated categorical order (fixed, never cycled past "Other"). */
export const SERIES_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#6250d6", "#e34948"]
  // The dark theme has its own step of each (index.css)
  .map((hex, i) => `var(--series-${i + 1}, ${hex})`);
const OTHER_COLOR = "#a3a9b3";

export interface DonutItem {
  name: string;
  value: number;
}

/**
 * Cuts a whole into its largest named parts; the rest fold into "Other". `order`
 * holds every name there can be, so a part keeps its colour when the data changes.
 */
export function namedParts(items: DonutItem[], order: string[] = [], max = 6, otherLabel = "Other"): Array<DonutItem & { color: string }> {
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

interface DonutBreakdownProps {
  items: DonutItem[];
  /** Stable list of every possible name, so a slice keeps its colour when the data changes. */
  order?: string[];
  /** Named slices before the rest fold into "Other". */
  max?: number;
  centerLabel: string;
  centerValue: string;
  format: (v: number) => string;
  otherLabel?: string;
  emptyText?: string;
  /** Also list names whose value is zero or below (they get no slice). */
  showZero?: boolean;
  /** Makes each legend row tappable. */
  onSelect?: (name: string) => void;
}

/**
 * Part-to-whole donut with a centre total and a legend that carries every
 * name, value and share, so colour is never the only way to read it.
 */
export default function DonutBreakdown({
  items,
  order,
  max = 6,
  centerLabel,
  centerValue,
  format,
  otherLabel = "Other",
  emptyText = "Nothing to show yet",
  showZero = false,
  onSelect,
}: DonutBreakdownProps) {
  const slices = namedParts(items, order, max, otherLabel);
  const total = slices.reduce((s, i) => s + i.value, 0);

  if (total <= 0) {
    return <div className="py-10 text-center text-sm text-ink/55">{emptyText}</div>;
  }

  return (
    <div className="@container">
    <div className="flex flex-col @md:flex-row @md:items-center gap-4 @md:gap-6">
      <div className="relative w-44 h-44 mx-auto @md:mx-0 flex-shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius="64%"
              outerRadius="100%"
              paddingAngle={slices.length > 1 ? 2 : 0}
              stroke="var(--color-white)"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {slices.map(s => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(v: any, n: any) => [`${format(Number(v))} · ${Math.round((Number(v) / total) * 100)}%`, n]}
              contentStyle={{ background: "var(--color-white)", borderRadius: 10, border: "1px solid var(--color-nv-200)", fontSize: 12, padding: "6px 10px" }}
              itemStyle={{ color: "var(--color-ink)" }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-6 text-center">
          <span className="text-[11px] text-ink/55 leading-tight">{centerLabel}</span>
          <span className="num text-base font-bold text-ink leading-tight mt-0.5 truncate max-w-full">{centerValue}</span>
        </div>
      </div>

      <div className="flex-1 min-w-0 divide-y divide-nv-100">
        {[...slices, ...(showZero ? items.filter(i => i.value <= 0).map(i => ({ ...i, color: "" })) : [])].map(s => {
          const row = (
            <>
              <span
                className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${s.color ? "" : "border border-nv-300"}`}
                style={s.color ? { background: s.color } : undefined}
              />
              <span className="flex-1 min-w-0 truncate text-ink">{s.name}</span>
              <span className="num text-xs text-ink/50 w-9 text-right flex-shrink-0">{Math.max(0, Math.round((s.value / total) * 100))}%</span>
              <span className="num font-semibold text-ink text-right flex-shrink-0 min-w-[3.5rem]">{format(s.value)}</span>
            </>
          );
          return onSelect && s.name !== otherLabel ? (
            <button
              key={s.name}
              onClick={() => onSelect(s.name)}
              className="w-full py-2 flex items-center gap-2.5 text-sm text-left hover:bg-nv-50 -mx-1 px-1 rounded-md cursor-pointer"
            >
              {row}
            </button>
          ) : (
            <div key={s.name} className="py-2 flex items-center gap-2.5 text-sm">
              {row}
            </div>
          );
        })}
      </div>
    </div>
    </div>
  );
}
