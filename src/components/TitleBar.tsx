import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Plus, type LucideIcon } from "lucide-react";
import { daysText } from "./CustomPeriodSheet";
import DropMenu, { menuLine } from "./DropMenu";
import type { Period } from "./PeriodSheet";

/** What a page puts on the right of the phone's title bar. A computer has no such bar: there the page shows its own buttons. */
export default function TitleBar({ children }: { children: ReactNode }) {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setBar(document.getElementById("mobile-bar-actions")), []);
  return bar && createPortal(children, bar);
}

interface BarAction {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}

export function BarIcon({ icon: Icon, label, onClick, disabled }: BarAction & { disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
    >
      <Icon size={20} />
    </button>
  );
}

/** The days the page shows, by their number: "30 days". */
export function BarPeriod({ period, isBn, onClick }: { period: Period; isBn: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label={`${isBn ? "Bere" : "Period"}: ${daysText(period, isBn)}`}
      className="h-10 px-1.5 rounded-lg flex items-center gap-[3px] text-sm text-ink/60 whitespace-nowrap hover:bg-nv-100 active:bg-nv-100 cursor-pointer"
    >
      <span className="num">{daysText(period, isBn)}</span>
      <ChevronDown size={16} />
    </button>
  );
}

/** "+" on a page with more than one thing to add: it lists them. */
export function BarAdd({ items }: { items: BarAction[] }) {
  return (
    <DropMenu label={items.map(it => it.label).join(", ")} icon={<Plus size={20} />} width="w-44">
      {close =>
        items.map(({ icon: Icon, label, onClick }) => (
          <button
            key={label}
            role="menuitem"
            onClick={() => {
              close();
              onClick();
            }}
            className={menuLine}
          >
            <Icon size={18} strokeWidth={1.8} className="flex-shrink-0" />
            {label}
          </button>
        ))
      }
    </DropMenu>
  );
}
