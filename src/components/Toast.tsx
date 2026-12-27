import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Undo2, X } from "lucide-react";
import { KEYBOARD } from "../utils/typeOver";

export type ToastType = "success" | "error" | "warning" | "info";

export interface Toast {
  /** success shows a check, error and warning a "!", info (something deleted) neither. */
  type: ToastType;
  /** What happened, in a few words. */
  title: string;
  /** Written before the title: a name, for one. Cut when it is too long, so the title always fits. */
  lead?: string;
  /** Sell still sends a second line; see oneLine. */
  message?: string;
  /** Takes it back. The green line is the time left to press it. */
  undo?: () => void;
  /** What it says once taken back (in Twi there is one word for all). */
  undone?: string;
  /** Has another go at what went wrong. The toast then stays until it is pressed. */
  again?: () => void;
}

let show: ((t: Toast | null) => void) | null = null;

/** Shows one short message. A new one takes the place of the last. */
export function toast(t: Toast) {
  show?.(t);
}

/** Takes the message away: what it told is on the screen now. */
export function clearToast() {
  show?.(null);
}

/** Sell still sends a heading and a sentence. How many are left is the part worth showing. */
const oneLine = ({ type, title, message }: Toast, isBn: boolean) =>
  (type === "warning" && !isBn && message && /\d/.test(message) ? message : title).replace(/[!.]+$/, "");

/** The popup, bar or button a toast standing `up` pixels from the bottom would cover, if any. With a keyboard open it may cover the popup, not the line being typed in. */
function inTheWay(pill: HTMLElement, floor: number, up: number, typing: boolean) {
  const middle = window.innerWidth / 2;
  const side = pill.offsetWidth / 2 - 20;
  for (const x of [middle - side, middle, middle + side]) {
    for (let y = floor - up; y >= floor - up - pill.offsetHeight; y -= pill.offsetHeight / 4) {
      const under = document.elementsFromPoint(x, y).find(el => !pill.contains(el));
      const line = typing && under?.closest("label:focus-within, input:focus, textarea:focus");
      if (line) return line;
      const popup = !typing && under?.closest('[role="dialog"]');
      // Over a popup that leaves room for it; on a taller one, over the buttons at its foot
      if (popup && popup.getBoundingClientRect().top > pill.offsetHeight + 24) return popup;
      // A total above the buttons is part of the foot
      const bar = under?.closest("[data-foot]")?.firstElementChild || under?.closest('nav, button[class*="text-white"], a[class*="text-white"]');
      // A side menu is a nav as well, but not a bar across the bottom
      if (bar && bar.getBoundingClientRect().height < 120) return bar;
    }
  }
  return null;
}

function Pill({ item, isBn, onGone }: { item: Toast; isBn: boolean; onGone: () => void }) {
  const pill = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ up: 0, glide: false });
  const [undone, setUndone] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // Looked at again while it shows: a popup may open, or another page come under it
  useLayoutEffect(() => {
    const put = (glide: boolean) => {
      const el = pill.current;
      if (!el) return;
      const row = el.parentElement!;
      const floor = row.getBoundingClientRect().bottom;
      const rest = parseFloat(getComputedStyle(row).paddingBottom);
      const clear = (from: number, typing = false) => {
        let up = from;
        for (let i = 0; i < 4; i++) {
          const block = inTheWay(el, floor, up, typing);
          if (!block) break;
          up = floor - block.getBoundingClientRect().top + (block.tagName === "NAV" ? 8 : 12);
        }
        return up;
      };
      let up = clear(rest);
      // A keyboard covers the foot of the page, or slides its top out of sight
      const view = window.visualViewport;
      if (view && floor - view.height > KEYBOARD) {
        const end = view.offsetTop + view.height;
        if (floor - up > end || floor - up - el.offsetHeight < view.offsetTop) up = clear(floor - end + 12, true);
      }
      setPlace(was => (was.up === up - rest ? was : { up: up - rest, glide }));
    };
    put(false);
    const timer = window.setInterval(put, 250, true);
    return () => window.clearInterval(timer);
  }, []);

  const problem = !undone && (item.type === "error" || item.type === "warning");
  const undo = undone ? undefined : item.undo;
  const again = undone ? undefined : item.again;
  const lead = undone ? "" : item.lead;
  const title = undone ? (isBn ? "Wɔde asan aba" : item.undone || "Undone") : oneLine(item, isBn);
  const seconds = undone ? 2 : undo || problem ? 5 : 3;
  const word = "font-semibold text-em-300 whitespace-nowrap cursor-pointer";

  return (
    <div
      ref={pill}
      onAnimationEnd={e => {
        if (e.animationName === "toast-time") setLeaving(true);
        if (e.animationName === "toast-out") onGone();
      }}
      data-page={undone ? "undone" : ""}
      style={{ marginBottom: place.up }}
      className={`toast ${leaving ? "leaving" : ""} relative h-12 max-w-full sm:max-w-md rounded-full bg-ink text-white text-[14.5px] leading-5 tracking-[-0.01em] font-medium px-[22px] flex items-center gap-2.5 ${
        undo ? "pb-2" : ""
      } ${undo || again ? "pointer-events-auto" : ""} ${place.glide ? "transition-[margin] duration-200" : ""}`}
    >
      {undone ? (
        <Undo2 size={18} aria-hidden className="text-em-300 flex-shrink-0" />
      ) : problem ? (
        <span aria-hidden className="w-[18px] h-[18px] rounded-full bg-white text-ink text-xs leading-[18px] font-bold text-center flex-shrink-0">
          !
        </span>
      ) : item.type === "success" ? (
        <Check size={18} aria-hidden className="text-em-300 flex-shrink-0" />
      ) : null}

      <span className="flex min-w-0">
        {lead ? <span className="min-w-0 truncate">{lead}</span> : null}
        <span className={lead ? "ml-[0.28em] whitespace-nowrap" : "min-w-0 truncate"}>{title}</span>
      </span>

      {undo ? (
        <button
          onClick={() => {
            undo();
            setUndone(true);
            setLeaving(false);
          }}
          className={`${word} self-stretch -mb-2 pb-2 -mr-[22px] pl-2 pr-[22px]`}
        >
          {isBn ? "San kɔ" : "Undo"}
        </button>
      ) : null}
      {again ? (
        <span className="flex self-stretch -mr-[22px]">
          <button
            onClick={() => {
              onGone();
              again();
            }}
            className={`${word} pl-2 pr-[7px]`}
          >
            {isBn ? "San hwɛ bio" : "Try again"}
          </button>
          <button onClick={() => setLeaving(true)} aria-label={isBn ? "To mu" : "Close"} className="pl-[7px] pr-[22px] text-nv-400 cursor-pointer">
            <X size={18} />
          </button>
        </span>
      ) : (
        // The time left. Only drawn where there is something to undo.
        <span aria-hidden className={undo ? "absolute inset-x-[22px] bottom-2 h-[2.5px] rounded-full bg-white/20 overflow-hidden" : "absolute opacity-0"}>
          <span key={`${undone}`} className="toast-time block h-full bg-em-400" style={{ animationDuration: `${seconds}s` }} />
        </span>
      )}
    </div>
  );
}

/** One black pill over the bottom bar. */
export function ToastProvider({ lang }: { lang: "en" | "bn" }) {
  const [item, setItem] = useState<(Toast & { id: number }) | null>(null);

  useEffect(() => {
    let count = 0;
    show = t => setItem(t && { ...t, id: ++count });
    return () => {
      show = null;
    };
  }, []);

  return (
    <div
      role="status"
      className="no-print fixed inset-x-0 bottom-0 z-[100] flex justify-center px-2 pb-[calc(16px+env(safe-area-inset-bottom))] lg:pb-6 pointer-events-none"
    >
      {item ? <Pill key={item.id} item={item} isBn={lang === "bn"} onGone={() => setItem(now => (now?.id === item.id ? null : now))} /> : null}
    </div>
  );
}
