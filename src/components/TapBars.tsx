import { useState, type CSSProperties } from "react";

export interface TapBar {
  key: number | string;
  /** The word under the bar. Empty where there is no room for every one. */
  tick: string;
  /** Said under the chart once the bar is tapped: which days, and how much. */
  name: string;
  amount: string;
  /** One bar, or more side by side. */
  values: number[];
  /** Today: its word stands out. */
  now?: boolean;
}

interface TapBarsProps {
  bars: TapBar[];
  /** Height of the tallest bar, in px. */
  height: number;
  /** For bars side by side: the colour of each, as a class. Single bars are light. */
  tones?: string[];
  /** The single bar that is dark until another is tapped. */
  dark?: number;
}

/** A bar chart read with a finger, as on Home: the tapped bar says its amount where the words under the chart were. */
export default function TapBars({ bars, height, tones, dark }: TapBarsProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const tallest = Math.max(1, ...bars.flatMap(b => b.values));
  const dense = bars.length > 7;
  const shown = picked === null ? null : bars[picked];

  /** Under the bar, but never past the ends of the chart. `room` is what the words need on each side, in % of its width. */
  const under = (i: number, room: number): CSSProperties => {
    const centre = ((i + 0.5) / bars.length) * 100;
    if (centre < room) return { left: 0 };
    if (centre > 100 - room) return { right: 0 };
    return { left: `${centre}%`, transform: "translateX(-50%)" };
  };

  return (
    <div>
      <div
        className="grid border-b border-nv-200"
        style={{ height, gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))`, columnGap: dense ? 2 : 3 }}
        onPointerLeave={e => e.pointerType === "mouse" && setPicked(null)}
      >
        {bars.map((b, i) => (
          <button
            key={b.key}
            type="button"
            aria-label={`${b.name}: ${b.amount}`}
            aria-pressed={picked === i}
            onPointerEnter={e => e.pointerType === "mouse" && setPicked(i)}
            onClick={() => setPicked(p => (p === i ? null : i))}
            className="h-full flex items-end justify-center gap-0.5 cursor-pointer"
          >
            {b.values.map((v, k) => (
              <span
                key={k}
                className={`w-full rounded-t-[3px] transition-colors ${tones ? `max-w-[15px] ${tones[k]}` : (picked ?? dark) === i ? "bg-em-700" : "bg-em-300"} ${
                  tones && shown && picked !== i ? "opacity-40" : ""
                }`}
                style={{ height: v > 0 ? Math.max(2, (v / tallest) * height) : 0 }}
              />
            ))}
          </button>
        ))}
      </div>
      <div className="relative h-4 mt-1.5 text-xs leading-4 text-ink/55 whitespace-nowrap">
        {shown ? (
          <span className="absolute top-0 font-medium text-ink" style={under(picked!, tones ? 32 : 22)}>
            {shown.name} · <span className="num">{shown.amount}</span>
          </span>
        ) : dense ? (
          bars.map((b, i) =>
            b.tick ? (
              <span key={b.key} className={`num absolute top-0 ${b.now ? "text-ink font-medium" : ""}`} style={under(i, 6)}>
                {b.tick}
              </span>
            ) : null
          )
        ) : (
          <div className="grid gap-[3px] text-center" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
            {bars.map(b => (
              <span key={b.key} className={`num ${b.now ? "text-ink font-medium" : ""}`}>
                {b.tick}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
