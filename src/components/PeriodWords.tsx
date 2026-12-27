/** The line right under a page's tabs: what the figures below cover. */
export const underTabs = "num -mt-3.5 -mb-1 h-10 flex items-center text-[13px]";

interface PeriodWordsProps<T extends string> {
  isBn: boolean;
  /** `on`: how the word reads while its period shows, so it is plain which month, year or days that is. */
  items: Array<{ id: T; label: string; on?: string }>;
  value: T;
  onChange: (id: T) => void;
  /** In small under the words: the dates they do not tell. */
  dates?: string | null;
  /** On paper there is nothing to tap, so this line stands there instead. */
  onPaper: string;
}

/** The periods as words in a row right under a page's tabs, as on Home: one tap each. */
export default function PeriodWords<T extends string>({ isBn, items, value, onChange, dates, onPaper }: PeriodWordsProps<T>) {
  return (
    <div>
      <div className={`${underTabs} lg:mb-1.5 justify-between gap-2 lg:justify-start lg:gap-8 overflow-x-auto no-scrollbar print:hidden`} role="tablist" aria-label={isBn ? "Bere" : "Period"}>
        {items.map(p => {
          const on = p.id === value;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onChange(p.id)}
              className={`h-full whitespace-nowrap cursor-pointer ${on ? "text-ink font-medium" : "text-ink/55 hover:text-ink"}`}
            >
              {(on && p.on) || p.label}
            </button>
          );
        })}
      </div>
      {dates && <div className="num mt-1 text-[13px] text-ink/55 print:hidden">{dates}</div>}
      <div className="hidden print:block num text-[13px] text-ink/55">{onPaper}</div>
    </div>
  );
}
