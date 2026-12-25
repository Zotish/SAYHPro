import { useEffect, useRef, type ReactNode } from "react";
import Keypad from "./Keypad";
import { PIN_LENGTH } from "../utils/rights";

interface PinPadProps {
  value: string;
  onChange: (pin: string) => void;
  /** Under the dots: what went wrong, or how long to wait. */
  note?: ReactNode;
  disabled?: boolean;
  corner?: ReactNode;
  isBn: boolean;
}

/** Four dots and the number pad. A computer's own keys work too. */
export default function PinPad({ value, onChange, note, disabled, corner, isBn }: PinPadProps) {
  const type = (d: string) => !disabled && value.length < PIN_LENGTH && onChange(value + d);
  const remove = () => onChange(value.slice(0, -1));
  const keys = useRef({ type, remove });
  keys.current = { type, remove };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input, textarea")) return;
      if (/^\d$/.test(e.key)) keys.current.type(e.key);
      else if (e.key === "Backspace") keys.current.remove();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="w-full max-w-xs mx-auto">
      <div className="flex justify-center gap-5" role="img" aria-label={`PIN: ${value.length}/${PIN_LENGTH}`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span key={i} className={`w-3.5 h-3.5 rounded-full border-[1.5px] ${i < value.length ? "bg-em-700 border-em-700" : "border-nv-300"}`} />
        ))}
      </div>
      <div className="h-12 flex items-center justify-center text-[13px] text-ink/70 num" aria-live="polite">
        {note}
      </div>
      <div className={disabled ? "opacity-30 pointer-events-none" : ""}>
        <Keypad onDigit={type} onDelete={remove} deleteLabel={isBn ? "Pepa" : "Delete"} corner={corner} />
      </div>
    </div>
  );
}
