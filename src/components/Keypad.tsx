import type { ReactNode } from "react";
import { Delete } from "lucide-react";

interface KeypadProps {
  onDigit: (d: string) => void;
  onDelete: () => void;
  deleteLabel: string;
  /** The free key at the bottom left. */
  corner?: ReactNode;
}

/** The app's own number pad: the phone keyboard never covers the screen while a number is typed. */
export default function Keypad({ onDigit, onDelete, deleteLabel, corner }: KeypadProps) {
  const key = "h-[54px] rounded-xl text-2xl font-normal text-ink hover:bg-nv-50 active:bg-nv-100 cursor-pointer touch-manipulation select-none";
  return (
    <div className="grid grid-cols-3 gap-y-1 flex-shrink-0">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(d => (
        <button key={d} type="button" onClick={() => onDigit(d)} className={`num ${key}`}>
          {d}
        </button>
      ))}
      {corner ?? <span />}
      <button type="button" onClick={() => onDigit("0")} className={`num ${key}`}>
        0
      </button>
      <button type="button" onClick={onDelete} aria-label={deleteLabel} className={`${key} flex items-center justify-center text-ink/70`}>
        <Delete size={22} strokeWidth={1.8} />
      </button>
    </div>
  );
}
