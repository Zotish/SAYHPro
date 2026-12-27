import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Delete, Minus, Plus, Search, type LucideIcon } from "lucide-react";
import BottomSheet from "./BottomSheet";
import DateRangeCalendar from "./DateRangeCalendar";
import { toast } from "./Toast";

/**
 * The quiet sheet and the pieces it is built from: one fact per line, a
 * hairline under it, the name on the left and the value on the right. No boxes.
 * The line being typed on turns green.
 */

const LINE = "flex items-center justify-between gap-4 min-h-[47px] border-b text-base sm:text-[15px]";
/** Turns the line green while something on it is being typed. */
const TYPING = "focus-within:border-em-700 focus-within:shadow-[0_1px_0_0_var(--color-em-700)]";
const hair = (end?: boolean) => (end ? "border-transparent" : "border-nv-100");
/** A text field with no box and no ring of its own: the line around it shows the focus. */
const BARE = "bg-transparent border-0 p-0 text-ink placeholder:text-ink/35 focus:outline-hidden focus:shadow-none!";
/** Inline, so it wins over the 16px rule phones apply to every field. */
const SAME_TEXT = { font: "inherit", letterSpacing: "inherit" } as const;

export const mainButton =
  "w-full h-12 flex-shrink-0 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-[15px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed num";
export const greenLink = "text-sm font-medium text-em-700 hover:text-em-800 cursor-pointer";

/** What a form still needs: the name of its empty line, or other words to say and where to go then. */
export type Need = string | false | { say?: string; at?: string; go?: () => void };

/** "Shop name" is "shop name" inside a sentence. "Ghana Card" stays as it is. */
const inside = (name: string) => (/^.[^A-Z]*$/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);

/** The line of this name in the same popup: the field to type in, or the button that opens its list. */
const lineNamed = (name: string, button: HTMLElement) => {
  const says = (el?: Element | null) => el?.textContent?.trim() === name;
  const lines = (button.closest('[role="dialog"]') || document).querySelectorAll<HTMLElement>("input, textarea, button");
  return [...lines].find(
    el => el !== button && (el.getAttribute("aria-label") === name || says(el.closest("label")?.firstElementChild) || (el.tagName === "BUTTON" && (says(el) || says(el.firstElementChild))))
  );
};

interface MainButtonProps {
  isBn: boolean;
  onClick: () => void;
  children: ReactNode;
  /** The first thing still missing. Until there is none the button is pale, and pressing it says what it is and goes there. */
  need?: Need;
  busy?: boolean;
  /** The classes of another kind of button. */
  look?: string;
  className?: string;
}

/** The green button of a popup. */
export function MainButton({ isBn, onClick, children, need, busy, look = mainButton, className = "" }: MainButtonProps) {
  const press = (button: HTMLElement) => {
    if (!need) return onClick();
    const { say, at, go }: Exclude<Need, string | false> = typeof need === "string" ? { at: need } : need;
    const line = at ? lineNamed(at, button) : undefined;
    const opens = line?.tagName === "BUTTON";
    const words = say ?? (at ? `${opens ? (isBn ? "Paw" : "Choose") : isBn ? "Kyerɛw" : "Enter"} ${inside(at)}` : "");
    if (words) toast({ type: "info", title: words });
    if (opens) line?.click();
    else line?.focus();
    go?.();
  };
  return (
    <button
      type="button"
      disabled={busy}
      aria-disabled={need ? true : undefined}
      onClick={e => press(e.currentTarget)}
      className={`${look} ${need || busy ? "opacity-40" : ""} ${className}`}
    >
      {children}
    </button>
  );
}

/** On a computer the first amount is ready to type; on a phone that would push the keyboard over the sheet. */
export const canType = () => typeof window !== "undefined" && !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

// ---------------------------------------------------------------------------
// Amounts
// ---------------------------------------------------------------------------

/** "1200.5" → "1,200.5", as it looks while it is typed. */
export const withCommas = (raw: string) => {
  const [whole, part] = raw.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (part === undefined ? "" : `.${part}`);
};

/** Keeps the digits and one point: "12,00.505" → "1200.50". */
export const cleanAmount = (text: string, decimals = 2) => {
  const kept = text.replace(/[^\d.]/g, "");
  const dot = kept.indexOf(".");
  const whole = (dot < 0 ? kept : kept.slice(0, dot)).replace(/^0+(?=\d)/, "").slice(0, 9);
  if (dot < 0 || decimals === 0) return whole;
  return `${whole || "0"}.${kept.slice(dot + 1).replace(/\./g, "").slice(0, decimals)}`;
};

/** A saved amount as it is put into a field: 9.5 → "9.50", 0 → "". */
export const rawAmount = (n: number) => (n > 0 ? (Number.isInteger(n) ? String(n) : n.toFixed(2)) : "");

interface AmountInputProps {
  value: string;
  onChange: (raw: string) => void;
  /** Said by a screen reader when the line has no label of its own. */
  name?: string;
  unit?: string;
  decimals?: number;
  placeholder?: string;
  autoFocus?: boolean;
  /** Grey, for an amount that is seldom changed. */
  quiet?: boolean;
}

/** An amount typed in place: as wide as its digits, so the ₵ stays beside them. */
export function AmountInput({ value, onChange, name, unit = "₵", decimals = 2, placeholder = "0", autoFocus, quiet }: AmountInputProps) {
  const field = useRef<HTMLInputElement>(null);
  /** Digits left of the caret, kept while the commas move. */
  const caret = useRef<number | null>(null);
  const shown = withCommas(value);
  useLayoutEffect(() => {
    if (!field.current || caret.current === null) return;
    let at = 0;
    for (let left = caret.current; at < shown.length && left > 0; at++) if (shown[at] !== ",") left--;
    field.current.setSelectionRange(at, at);
    caret.current = null;
  }, [shown]);
  return (
    <span className={`num inline-flex items-baseline ${!value ? "text-ink/35" : quiet ? "text-ink/55" : "text-ink"}`}>
      {unit}
      <span className="relative inline-block">
        <span className="invisible whitespace-pre" aria-hidden>
          {shown || placeholder}
        </span>
        <input
          ref={field}
          type="text"
          inputMode={decimals ? "decimal" : "numeric"}
          autoComplete="off"
          autoFocus={autoFocus}
          aria-label={name}
          value={shown}
          placeholder={placeholder}
          onChange={e => {
            const before = e.target.value.slice(0, e.target.selectionStart ?? e.target.value.length);
            caret.current = before.replace(/[^\d.]/g, "").length;
            onChange(cleanAmount(e.target.value, decimals));
          }}
          // "9.5" becomes "9.50" once the typing is done
          onBlur={() => decimals === 2 && value.includes(".") && onChange(rawAmount(Number(value)))}
          style={SAME_TEXT}
          className={`${BARE} text-inherit! absolute inset-y-0 left-0 -right-0.5`}
        />
      </span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

export type Tone = "dark" | "light" | "grey";
const FILL: Record<Tone, string> = { dark: "bg-em-700", light: "bg-em-300", grey: "bg-nv-200" };

const Dot = ({ tone }: { tone: Tone }) => <span className={`w-[9px] h-[9px] rounded-[3px] flex-shrink-0 ${FILL[tone]}`} aria-hidden />;
const Go = () => <ChevronRight size={16} strokeWidth={1.8} className="text-ink/35 flex-shrink-0" aria-hidden />;

interface RowProps {
  label: ReactNode;
  children?: ReactNode;
  /** Makes the line open something, and shows an arrow for it. */
  onClick?: () => void;
  /** The colour this line has in the picture above it. */
  dot?: Tone;
  /** The name is the news here (an item, a person), so it is black. */
  item?: boolean;
  /** The sum of the lines above. */
  sum?: boolean;
  end?: boolean;
}

/** One line to read, or to tap. */
export function Row({ label, children, onClick, dot, item, sum, end }: RowProps) {
  const inside = (
    <>
      <span className={`flex items-center gap-2 ${item || sum ? "min-w-0 text-ink" : "flex-shrink-0 text-ink/55"}`}>
        {dot ? <Dot tone={dot} /> : null}
        <span className="truncate">{label}</span>
      </span>
      <span className={`num flex items-center gap-1.5 text-ink ${item ? "flex-shrink-0" : "min-w-0"} ${sum ? "text-lg font-medium" : ""}`}>
        <span className="truncate">{children}</span>
        {onClick ? <Go /> : null}
      </span>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={`${LINE} ${hair(end)} w-full text-left cursor-pointer`}>
      {inside}
    </button>
  ) : (
    <div className={`${LINE} ${hair(end)}`}>{inside}</div>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** An amount in cedis. */
  money?: boolean;
  /** A plain number, such as units in stock. */
  count?: boolean;
  type?: "text" | "tel" | "time";
  dot?: Tone;
  autoFocus?: boolean;
  /** Something small after the field, such as a camera. */
  after?: ReactNode;
  end?: boolean;
}

/** One line to type on. */
export function Field({ label, value, onChange, placeholder, money, count, type = "text", dot, autoFocus, after, end }: FieldProps) {
  return (
    <div className={`${LINE} ${hair(end)} ${TYPING}`}>
      <label className="flex flex-1 min-w-0 items-center justify-between gap-4 self-stretch cursor-text">
        <span className="flex items-center gap-2 flex-shrink-0 text-ink/55">
          {dot ? <Dot tone={dot} /> : null}
          {label}
        </span>
        {money || count ? (
          <AmountInput value={value} onChange={onChange} placeholder={placeholder} autoFocus={autoFocus} {...(count ? { unit: "", decimals: 3 } : {})} />
        ) : (
          <input
            type={type}
            inputMode={type === "tel" ? "tel" : undefined}
            autoComplete="off"
            autoFocus={autoFocus}
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder={placeholder}
            style={SAME_TEXT}
            className={`${BARE} ${type === "time" ? "w-auto min-w-20" : "flex-1 min-w-0"} self-stretch text-right text-ellipsis ${type === "text" ? "" : "num"}`}
          />
        )}
      </label>
      {after}
    </div>
  );
}

/** One line for a number that is kept as a number. What is typed stays as it is typed ("9."), and the number goes up. */
export function NumberLine({ value, onChange, min = 0, ...line }: { label: string; value: number; onChange: (n: number) => void; min?: number; money?: boolean; count?: boolean; end?: boolean }) {
  const [text, setText] = useState(rawAmount(value));
  const typed = Math.max(min, Number(text) || 0);
  // Set from outside (another item, prices put back): show that
  const known = useRef(value);
  useEffect(() => {
    if (value !== known.current && value !== typed) setText(rawAmount(value));
    known.current = value;
  }, [value, typed]);
  return (
    <Field
      {...line}
      value={text}
      onChange={raw => {
        setText(raw);
        onChange(Math.max(min, Number(raw) || 0));
      }}
    />
  );
}

/** One line with something other than a word on its right: a stepper, a few choices. */
export function Line({ label, children, end }: { label: ReactNode; children: ReactNode; end?: boolean }) {
  return (
    <div className={`${LINE} ${hair(end)}`}>
      <span className="min-w-0 truncate text-ink/55">{label}</span>
      {children}
    </div>
  );
}

/** A field with nothing around it, for places that draw their own line. */
export function BareInput({ value, onChange, name, placeholder = name, className = "" }: { value: string; onChange: (v: string) => void; name: string; placeholder?: string; className?: string }) {
  return (
    <input
      autoComplete="off"
      aria-label={name}
      placeholder={placeholder}
      value={value}
      onChange={e => onChange(e.target.value)}
      style={SAME_TEXT}
      className={`${BARE} min-w-0 text-ellipsis ${className}`}
    />
  );
}

/** A small grey heading over a group of lines. */
export const Part = ({ children }: { children: ReactNode }) => <div className="pt-3.5 pb-1 text-[13px] text-ink/55">{children}</div>;

interface PersonProps {
  name: string;
  phone: string;
  onName: (v: string) => void;
  onPhone: (v: string) => void;
  namePlaceholder: string;
  phonePlaceholder: string;
  end?: boolean;
}

/** A person on one line: the name on the left, the phone number on the right. */
export function PersonLine({ name, phone, onName, onPhone, namePlaceholder, phonePlaceholder, end }: PersonProps) {
  return (
    <div className={`${LINE} ${hair(end)} ${TYPING}`}>
      <input
        autoComplete="off"
        aria-label={namePlaceholder}
        placeholder={namePlaceholder}
        value={name}
        onChange={e => onName(e.target.value)}
        style={SAME_TEXT}
        className={`${BARE} flex-1 min-w-0 self-stretch text-ellipsis`}
      />
      <input
        type="tel"
        inputMode="tel"
        autoComplete="off"
        aria-label={phonePlaceholder}
        placeholder={phonePlaceholder}
        value={phone}
        onChange={e => onPhone(e.target.value)}
        style={SAME_TEXT}
        className={`${BARE} num w-[124px] flex-shrink-0 self-stretch text-right text-ink/55 focus:text-ink`}
      />
    </div>
  );
}

/** Two choices on one line, each with its own arrow. */
export function Pair({ left, right, onLeft, onRight, end }: { left: ReactNode; right: ReactNode; onLeft?: () => void; onRight?: () => void; end?: boolean }) {
  const half = (body: ReactNode, onClick: (() => void) | undefined, room: string) =>
    onClick ? (
      <button type="button" onClick={onClick} className={`num flex items-center gap-1.5 ${room} self-stretch text-ink cursor-pointer`}>
        <span className="truncate">{body}</span>
        <Go />
      </button>
    ) : (
      body
    );
  return (
    <div className={`${LINE} ${hair(end)} ${onLeft && onRight ? "" : TYPING}`}>
      {half(left, onLeft, "min-w-0")}
      {half(right, onRight, "flex-shrink-0")}
    </div>
  );
}

/** A field for the right half of a Pair: its grey name stands in until something is typed. */
export function PairField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex flex-1 min-w-0 items-center gap-1.5 self-stretch cursor-text">
      <input
        autoComplete="off"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
        style={SAME_TEXT}
        className={`${BARE} flex-1 min-w-0 self-stretch text-right text-ellipsis`}
      />
      {value ? null : <Go />}
    </label>
  );
}

/** Words to choose between; the line under one says which. `fit` spreads them over the width. */
export function Words<T extends string>({ items, value, onChange, fit }: { items: Array<{ id: T; label: ReactNode }>; value: T | null; onChange: (id: T) => void; fit?: boolean }) {
  return (
    <div className={`flex border-b border-nv-100 text-sm overflow-x-auto no-scrollbar ${fit ? "justify-between gap-3" : "gap-[22px]"}`} role="tablist">
      {items.map(w => (
        <button
          key={w.id}
          type="button"
          role="tab"
          aria-selected={value === w.id}
          onClick={() => onChange(w.id)}
          className={`num pt-[11px] pb-[10px] -mb-px whitespace-nowrap border-b-2 cursor-pointer ${
            value === w.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
          }`}
        >
          {w.label}
        </button>
      ))}
    </div>
  );
}

interface TapProps {
  label: ReactNode;
  icon?: LucideIcon;
  /** A small grey fact beside the name. */
  note?: ReactNode;
  value?: ReactNode;
  on?: boolean;
  /** Opens something instead of being chosen. */
  go?: boolean;
  /** Several may be chosen: a tick box in front. */
  tick?: boolean;
  /** Nothing on this list is ever marked, so no room is kept for the ✓. */
  bare?: boolean;
  end?: boolean;
  onClick: () => void;
}

/** A big line to tap: pick one, tick several, or open something. */
export function Tap({ label, icon: Icon, note, value, on = false, go, tick, bare, end, onClick }: TapProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={go ? undefined : on}
      className={`flex items-center gap-3.5 w-full min-h-[52px] border-b ${hair(end)} text-base sm:text-[15px] text-ink text-left cursor-pointer`}
    >
      {tick ? <TickBox on={on} /> : null}
      {Icon ? <Icon size={21} strokeWidth={1.6} className="text-em-700 flex-shrink-0" aria-hidden /> : null}
      <span className={`flex-1 min-w-0 truncate ${on ? "font-medium" : ""}`}>{label}</span>
      {note ? <span className="num text-sm text-ink/55 flex-shrink-0">{note}</span> : null}
      {value !== undefined ? <span className="num min-w-[66px] text-right flex-shrink-0">{value}</span> : null}
      {go ? <Go /> : tick || bare ? null : <span className="w-[18px] flex-shrink-0 text-em-700">{on ? <Check size={18} aria-hidden /> : null}</span>}
    </button>
  );
}

export function TickBox({ on }: { on: boolean }) {
  return (
    <span className={`w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0 text-white ${on ? "bg-em-700" : "border-[1.5px] border-nv-300"}`} aria-hidden>
      {on ? <Check size={14} strokeWidth={3} className="text-white" /> : null}
    </span>
  );
}

/** The two small headings over a list of taps, in line with its columns. */
export function TapHead({ left, right }: { left: string; right: string }) {
  return (
    <div className="flex items-center gap-3.5 min-h-[42px] border-b border-nv-100 text-sm text-ink/55">
      <span className="flex-1 min-w-0 truncate">{left}</span>
      <span>{right}</span>
      <span className="w-[18px] flex-shrink-0" />
    </div>
  );
}

/** The last line under a list of amounts: tap it to type one that is not there. */
export function OtherAmount({ label, value, onChange, on, onOpen, result, end }: { label: string; value: string; onChange: (raw: string) => void; on: boolean; onOpen: () => void; result: ReactNode; end?: boolean }) {
  if (!on) return <Tap label={label} go end={end} onClick={onOpen} />;
  return (
    <label className={`flex items-center gap-3.5 min-h-[52px] border-b ${hair(end)} ${TYPING} text-base sm:text-[15px] text-ink cursor-text`}>
      <span className="flex-1 min-w-0 font-medium">
        <AmountInput value={value} onChange={onChange} name={label} autoFocus />
      </span>
      <span className="num min-w-[66px] text-right flex-shrink-0">{result}</span>
      <span className="w-[18px] flex-shrink-0 text-em-700">
        <Check size={18} aria-hidden />
      </span>
    </label>
  );
}

/** − 10 +, with the number itself open to typing. */
export function Stepper({ value, onChange, name, decimals = 0, by = 1, min = 0, max = Infinity, autoFocus }: { value: string; onChange: (raw: string) => void; name: string; decimals?: number; by?: number; min?: number; max?: number; autoFocus?: boolean }) {
  const n = Number(value) || 0;
  const move = (to: number) => onChange(String(Math.min(max, Math.max(min, Math.round(to * 1000) / 1000))));
  const key = "h-9 flex items-center text-em-700 cursor-pointer flex-shrink-0 disabled:text-ink/20 disabled:cursor-default";
  return (
    <span className="flex items-center flex-shrink-0">
      <button type="button" aria-label={`${name}: less`} disabled={n <= min} onClick={() => move(n - by)} className={`${key} w-9 justify-center`}>
        <Minus size={18} strokeWidth={1.8} />
      </button>
      <span className="min-w-[30px] text-center border-b border-transparent focus-within:border-em-700">
        <AmountInput value={value === "0" ? "" : value} onChange={raw => onChange(Number(raw) > max ? String(max) : raw || "0")} unit="" decimals={decimals} name={name} autoFocus={autoFocus} />
      </span>
      <button type="button" aria-label={`${name}: more`} disabled={n >= max} onClick={() => move(n + by)} className={`${key} w-9 -mr-2 justify-center`}>
        <Plus size={18} strokeWidth={1.8} />
      </button>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Numbers and pictures
// ---------------------------------------------------------------------------

/** The one large figure of a sheet, with its name above it. */
export function Hero({ label, children, right, end }: { label: ReactNode; children: ReactNode; right?: ReactNode; end?: boolean }) {
  return (
    <div className={`pt-1 ${end ? "pb-1" : "pb-3.5"}`}>
      <div className="flex items-baseline justify-between gap-3 text-[13px] text-ink/55">
        <span className="truncate">{label}</span>
        {right}
      </div>
      <div className="num mt-[3px] text-[30px] leading-9 font-medium tracking-tight text-ink truncate">{children}</div>
    </div>
  );
}

/** The large figure when it is the one being typed. */
export function HeroField({ label, right, className = "mb-2", ...amount }: AmountInputProps & { label: string; right?: ReactNode; className?: string }) {
  return (
    <div className={`border-b border-nv-100 ${TYPING} ${className}`}>
      <div className="flex items-baseline justify-between gap-3 pt-1 text-[13px] text-ink/55">
        <span>{label}</span>
        {right}
      </div>
      <label className="block pt-[3px] pb-2.5 text-[30px] leading-9 font-medium tracking-tight cursor-text">
        <AmountInput {...amount} name={label} />
      </label>
    </div>
  );
}

/** One bar cut into its parts. A part of nothing is left out. */
export function Stack({ parts, height = 18 }: { parts: Array<{ value: number; tone?: Tone }>; height?: number }) {
  const whole = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  return (
    <div className="flex gap-0.5 flex-shrink-0" style={{ height }} aria-hidden>
      {whole > 0 ? (
        parts.map((p, i) =>
          p.value > 0 ? (
            <span
              key={i}
              className={`rounded min-w-1 transition-[flex-grow] duration-200 ${FILL[p.tone || "dark"]}`}
              style={{ flexGrow: (p.value / whole) * 100, flexBasis: 0 }}
            />
          ) : null
        )
      ) : (
        <span className="flex-1 rounded bg-nv-100" />
      )}
    </div>
  );
}

/** Small words at the two ends of a picture. */
export function Ends({ left, right }: { left: ReactNode; right?: ReactNode }) {
  return (
    <div className="num flex justify-between gap-3 pt-2 text-[13px] text-ink/55">
      <span>{left}</span>
      <span>{right}</span>
    </div>
  );
}

export interface Bar {
  id: string;
  label: string;
  value: number;
  /** The new part, drawn light after `value`. */
  added?: number;
  /** Drawn light as a whole: it is not saved yet. */
  light?: boolean;
  on?: boolean;
}

/** Name | bar | amount, drawn against the largest. With `onPick` the bars are also how you choose. */
export function Bars({ rows, format, onPick }: { rows: Bar[]; format: (n: number) => string; onPick?: (id: string) => void }) {
  const total = (r: Bar) => r.value + (r.added || 0);
  const top = Math.max(1, ...rows.map(total));
  const wide = Math.max(6, ...rows.map(r => format(total(r)).length));
  // The names get the room the longest one needs, up to a third of a phone
  const names = Math.min(132, Math.max(76, ...rows.map(r => r.label.length * 8.8)));
  const columns = { gridTemplateColumns: `${names}px 1fr ${wide}ch${onPick ? " 16px" : ""}` };
  return (
    <div>
      {rows.map(r => {
        const inside = (
          <>
            <span className="truncate">{r.label}</span>
            <span className="flex gap-0.5" aria-hidden>
              <span className={`h-2 rounded-[3px] min-w-1 ${r.light ? "bg-em-300" : "bg-em-700"}`} style={{ width: `${(r.value / top) * 100}%` }} />
              {r.added ? <span className="h-2 rounded-[3px] min-w-1 bg-em-300" style={{ width: `${(r.added / top) * 100}%` }} /> : null}
            </span>
            <span className="num text-right">{format(total(r))}</span>
            {onPick ? <span className="text-em-700">{r.on ? <Check size={16} strokeWidth={2.2} aria-hidden /> : null}</span> : null}
          </>
        );
        const shape = `grid items-center gap-3 w-full text-sm text-ink text-left ${r.on ? "font-medium" : ""}`;
        return onPick ? (
          <button key={r.id} type="button" aria-pressed={!!r.on} onClick={() => onPick(r.id)} className={`${shape} min-h-10 cursor-pointer`} style={columns}>
            {inside}
          </button>
        ) : (
          <div key={r.id} className={`${shape} min-h-9`} style={columns}>
            {inside}
          </div>
        );
      })}
    </div>
  );
}

/** The amount above a number pad. */
export function PadAmount({ value }: { value: string }) {
  return (
    <div className="num text-center text-[42px] leading-[48px] tracking-[-0.02em] pt-[18px] pb-3.5 text-ink" aria-live="polite">
      <small className="text-2xl text-ink/55 tracking-normal mr-1.5">₵</small>
      <span className={value ? "" : "text-ink/35"}>{withCommas(value) || "0"}</span>
      <span className="inline-block w-0.5 h-9 bg-em-700 ml-1 -mb-1.5 animate-pulse" aria-hidden />
    </div>
  );
}

export interface IconChoice {
  id: string;
  label: string;
  icon: LucideIcon;
}

/** Icons to choose from, each with its name under it: one row, or as many to a row as `columns` says. */
export function Icons({ items, value, onPick, columns = items.length }: { items: IconChoice[]; value?: string; onPick: (id: string) => void; columns?: number }) {
  return (
    <div className="grid gap-y-2 pt-1 pb-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {items.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onPick(id)}
          className={`flex flex-col items-center gap-1.5 min-w-0 px-0.5 py-1 text-xs cursor-pointer ${value === id ? "text-em-700" : "text-ink/55"}`}
        >
          <Icon size={24} strokeWidth={1.6} aria-hidden />
          <span className="line-clamp-2 text-center leading-4">{label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Digits to tap. On a computer the keyboard types here too, unless a field has the focus.
 * With `filled` the amount was put there for them, so the first digit starts a new one.
 */
export function NumberPad({ value, onChange, filled = false }: { value: string; onChange: (raw: string) => void; filled?: boolean }) {
  const given = useRef(filled);
  const press = (key: string) => {
    onChange(key === "back" ? value.slice(0, -1) : cleanAmount((given.current ? "" : value) + key));
    given.current = false;
  };
  const latest = useRef(press);
  latest.current = press;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, select")) return;
      if (/^[\d.]$/.test(e.key)) latest.current(e.key);
      else if (e.key === "Backspace") latest.current("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="num grid grid-cols-3 pt-1.5 text-[23px] text-ink select-none">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"].map(k => (
        <button
          key={k}
          type="button"
          onClick={() => press(k)}
          aria-label={k === "back" ? "Delete" : k === "." ? "Point" : k}
          className="h-[49px] rounded-xl flex items-center justify-center active:bg-nv-100 cursor-pointer"
        >
          {k === "back" ? <Delete size={22} strokeWidth={1.6} /> : k}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One question at a time
// ---------------------------------------------------------------------------

export function Steps({ at, of }: { at: number; of: number }) {
  return (
    <div className="flex gap-1.5" role="progressbar" aria-valuenow={at} aria-valuemin={1} aria-valuemax={of}>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={`flex-1 h-[3px] rounded-sm ${i < at ? "bg-em-700" : "bg-nv-200"}`} />
      ))}
    </div>
  );
}

export const Question = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div className="flex items-center justify-between gap-3 pt-5 pb-1.5">
    <span className="text-xl font-semibold text-ink">{children}</span>
    {right}
  </div>
);

/** The answer to a question, typed large. */
export function BigField({ value, onChange, placeholder, name, type = "text", autoFocus, onEnter }: { value: string; onChange: (v: string) => void; placeholder?: string; name: string; type?: "text" | "tel"; autoFocus?: boolean; onEnter?: () => void }) {
  return (
    <input
      type={type}
      inputMode={type === "tel" ? "tel" : undefined}
      autoComplete="off"
      autoFocus={autoFocus}
      aria-label={name}
      placeholder={placeholder}
      value={value}
      onChange={e => onChange(e.target.value)}
      onKeyDown={e => e.key === "Enter" && onEnter?.()}
      style={{ fontSize: 24 }}
      className={`${BARE} num w-full py-2.5 border-b-2! border-nv-200! focus:border-em-700!`}
    />
  );
}

/** Several lines typed in place, growing with the text. */
export function LongField({ value, onChange, placeholder, name, autoFocus, className = "" }: { value: string; onChange: (v: string) => void; placeholder?: string; name: string; autoFocus?: boolean; className?: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "0";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={area}
      rows={1}
      autoFocus={autoFocus}
      aria-label={name}
      placeholder={placeholder}
      value={value}
      onChange={e => onChange(e.target.value)}
      className={`${BARE} block w-full resize-none overflow-hidden ${className}`}
    />
  );
}

// ---------------------------------------------------------------------------
// The sheet, and the list or calendar a line of it opens
// ---------------------------------------------------------------------------

export interface PickItem {
  id: string;
  label: string;
  note?: string;
  value?: string;
  icon?: LucideIcon;
}

/** A list one of the lines opens. */
export interface PickList {
  title: string;
  items: PickItem[];
  value?: string;
  onPick: (id: string) => void;
  /** Lets a name that is not on the list be typed and used. */
  onNew?: (text: string) => void;
}

/** A calendar one of the lines opens, for one day. */
export interface PickDay {
  title: string;
  /** null when no day is chosen yet. */
  day: number | null;
  min?: number;
  max?: number;
  onPick: (day: number) => void;
  onClear?: () => void;
}

/** Longer lists get a search box. */
const SEARCH_FROM = 9;
const FAR = new Date(2100, 0, 1).getTime();

/** The search line on top of a list in a sheet; it stays in sight while the list moves. */
export function SearchLine({ value, onChange, isBn, placeholder = isBn ? "Hwehwɛ" : "Search" }: { value: string; onChange: (text: string) => void; isBn: boolean; placeholder?: string }) {
  return (
    <div className={`${LINE} border-nv-100 ${TYPING} gap-3! sticky top-0 bg-white z-10`}>
      <Search size={17} className="text-ink/40 flex-shrink-0" aria-hidden />
      <input
        autoComplete="off"
        autoFocus={canType()}
        aria-label={isBn ? "Hwehwɛ" : "Search"}
        placeholder={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
        style={SAME_TEXT}
        className={`${BARE} flex-1 min-w-0 self-stretch`}
      />
    </div>
  );
}

function ListPage({ pick, isBn }: { pick: PickList; isBn: boolean }) {
  const [text, setText] = useState("");
  const q = text.trim().toLowerCase();
  const found = pick.items.filter(i => `${i.label} ${i.note || ""}`.toLowerCase().includes(q));
  const known = pick.items.some(i => i.label.toLowerCase() === q);
  return (
    <>
      {pick.items.length >= SEARCH_FROM || pick.onNew ? (
        <SearchLine isBn={isBn} value={text} onChange={setText} placeholder={pick.onNew ? (isBn ? "Hwehwɛ anaa kyerɛw" : "Search or type a new one") : undefined} />
      ) : null}
      {pick.onNew && q && !known ? <Tap label={`+ ${text.trim()}`} go onClick={() => pick.onNew!(text.trim())} /> : null}
      {found.map((i, n) => (
        <Tap key={i.id} label={i.label} icon={i.icon} note={i.note} value={i.value} on={i.id === pick.value} bare={pick.value === undefined} end={n === found.length - 1} onClick={() => pick.onPick(i.id)} />
      ))}
      {found.length === 0 && !(pick.onNew && q) ? <p className="py-8 text-center text-sm text-ink/55">{isBn ? "Biribiara nni hɔ" : "Nothing found"}</p> : null}
    </>
  );
}

interface PlainSheetProps {
  open?: boolean;
  onClose: () => void;
  title: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  /** Steps back inside the sheet. */
  onBack?: () => void;
  /** On which of its steps it is (see BottomSheet). */
  depth?: number;
  /** Shown in place of the form while one of its lines is being chosen. */
  list?: PickList | null;
  calendar?: PickDay | null;
  onPickClose?: () => void;
  /** Which of its pages the sheet is showing. Each one keeps its own scroll place. */
  page?: string;
  isBn: boolean;
}

export default function PlainSheet({ open = true, onClose, title, footer, children, onBack, depth = onBack ? 2 : 1, list, calendar, onPickClose, page, isBn }: PlainSheetProps) {
  const pick = list || calendar;
  if (open && pick) {
    return (
      <BottomSheet open onClose={onPickClose || onClose} depth={depth + 1} title={pick.title} page={pick.title}>
        {list ? <ListPage key={list.title} pick={list} isBn={isBn} /> : null}
        {!list && calendar ? (
          <>
            <DateRangeCalendar from={calendar.day} to={calendar.day} min={calendar.min} max={calendar.max ?? FAR} onPick={calendar.onPick} />
            {calendar.onClear ? (
              <button type="button" onClick={calendar.onClear} className={`${greenLink} block mt-3 py-1`}>
                {isBn ? "Yi fi hɔ" : "Remove"}
              </button>
            ) : null}
          </>
        ) : null}
      </BottomSheet>
    );
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={title} footer={footer} onBack={onBack} depth={depth} page={page}>
      {children}
    </BottomSheet>
  );
}

/** A sheet title that is itself a choice: the name, and a small arrow. */
export function TitleChoice({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-1 max-w-full font-[inherit] cursor-pointer">
      <span className="truncate">{children}</span>
      <ChevronDown size={18} strokeWidth={1.8} className="text-ink/45 flex-shrink-0" />
    </button>
  );
}
