import { useState } from "react";

export interface PeriodOption {
  days: number;
  label: string;
  labelBn: string;
}

interface PeriodTabsProps {
  lang: "en" | "bn";
  options: PeriodOption[];
  /** Selected number of days. A value that matches no option counts as "Custom". */
  value: number;
  onChange: (days: number) => void;
  /** Quick picks shown inside the Custom dropdown. */
  customPresets?: number[];
  maxDays?: number;
  /** Stretch the control across its container with equal-width segments. */
  fullWidth?: boolean;
}

/**
 * The home screen's Day / Week / Month / Custom segmented control, shared so
 * every period picker in the app looks and behaves the same way.
 */
export default function PeriodTabs({ lang, options, value, onChange, customPresets = [7, 15, 30, 60, 90], maxDays = 365, fullWidth = false }: PeriodTabsProps) {
  const isBn = lang === "bn";
  const isCustom = !options.some(o => o.days === value);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState(String(value));

  const apply = (days: number) => {
    const clamped = Math.max(1, Math.min(maxDays, Math.round(days)));
    onChange(clamped);
    setInput(String(clamped));
    setOpen(false);
  };

  return (
    <div className="relative">
      <div
        className={`${fullWidth ? "grid w-full" : "inline-flex items-center"} p-0.5 bg-nv-100 border border-nv-200 rounded-lg`}
        style={fullWidth ? { gridTemplateColumns: `repeat(${options.length + 1}, minmax(0, 1fr))` } : undefined}
      >
        {options.map(o => (
          <button
            key={o.days}
            type="button"
            onClick={() => {
              setOpen(false);
              onChange(o.days);
            }}
            className={`${fullWidth ? "py-1.5 text-center" : "py-1"} px-2.5 sm:px-3 rounded-md text-xs whitespace-nowrap transition-colors cursor-pointer ${
              !isCustom && value === o.days ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
            }`}
          >
            {isBn ? o.labelBn : o.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setInput(String(value));
            setOpen(prev => !prev);
          }}
          className={`${fullWidth ? "py-1.5 text-center" : "py-1"} px-2.5 sm:px-3 rounded-md text-xs whitespace-nowrap transition-colors cursor-pointer ${
            isCustom ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"
          }`}
        >
          {isCustom ? `${value}d` : isBn ? "Pɔtee" : "Custom"}
        </button>
      </div>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1.5 z-50 w-56 bg-white rounded-xl shadow-xl border border-nv-200 p-3">
            <label className="block text-[11px] font-semibold text-ink/70 mb-1">{isBn ? "Nna pɔtee" : "Custom days"}</label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <input
                  type="number"
                  min="1"
                  max={maxDays}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && Number(input) > 0) apply(Number(input));
                  }}
                  placeholder="e.g. 10"
                  className="w-full h-8 px-2.5 pr-9 text-xs font-medium text-ink bg-nv-50 border border-nv-200 rounded-lg focus:outline-none focus:border-em-600 focus:bg-white"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-ink/40 pointer-events-none">{isBn ? "nna" : "days"}</span>
              </div>
              <button
                type="button"
                onClick={() => Number(input) > 0 && apply(Number(input))}
                className="h-8 px-2.5 bg-em-600 hover:bg-em-700 active:bg-em-800 text-white text-xs font-semibold rounded-lg shadow-xs cursor-pointer"
              >
                {isBn ? "Fa" : "Apply"}
              </button>
            </div>

            {customPresets.length > 0 && (
              <>
                <div className="h-px bg-nv-100 my-2" />
                <div className="text-[10px] font-semibold uppercase tracking-wider text-ink/50 px-1 mb-1">{isBn ? "Ntɛm" : "Presets"}</div>
                <div className="space-y-0.5">
                  {customPresets.map(d => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => apply(d)}
                      className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs cursor-pointer ${
                        value === d ? "bg-em-50 text-em-800 font-semibold" : "text-ink hover:bg-nv-50"
                      }`}
                    >
                      <span>
                        {d} {isBn ? "nna" : "days"}
                      </span>
                      {value === d && <span className="w-1.5 h-1.5 rounded-full bg-em-600" />}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
