import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, X } from "lucide-react";
import { useBack } from "../context/Trail";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Pinned under the scrolling body — main actions go here. */
  footer?: ReactNode;
  size?: "md" | "lg";
  /** The quiet look: no lines around the title and the button, a bare ✕. */
  plain?: boolean;
  /** Puts a back arrow before the title, for sheets with steps. */
  onBack?: () => void;
  /** On its how-manieth page the sheet is, for the phone's back button. Known by itself up to the second. */
  depth?: number;
  /** Which of its pages the sheet is showing. Each one keeps its own scroll place. */
  page?: string;
  children: ReactNode;
}

/**
 * The app's one popup pattern: slides up from the bottom on a phone (with a
 * grab handle), a centred dialog on larger screens. Title + close on top,
 * scrolling body, actions pinned at the bottom.
 */
export default function BottomSheet({ open, onClose, title, footer, size = "md", plain = false, onBack, depth = onBack ? 2 : 1, page = "", children }: BottomSheetProps) {
  useBack(open ? depth : 0, onBack ?? onClose);

  // Escape closes; the page behind doesn't scroll while the sheet is open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // On the quiet look a line shows over the button only while there is more to scroll to
  const body = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = body.current;
    if (!open || !plain || !el) return;
    const check = () => setScrolls(el.scrollHeight > el.clientHeight + 1);
    check();
    const watch = new ResizeObserver(check);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, [open, plain]);

  const places = useRef<Record<string, number>>({});
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = places.current[page] || 0;
  }, [page]);
  useEffect(() => {
    if (!open) places.current = {};
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        // Which page it is on, so a quick second tap is not taken by the next one (utils/oneTap)
        data-page={page || (typeof title === "string" ? title : "")}
        onClick={e => e.stopPropagation()}
        className={`bg-white w-full ${size === "lg" ? "sm:max-w-xl" : "sm:max-w-md"} rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[94vh] sm:max-h-[88vh] pb-[env(safe-area-inset-bottom)]`}
      >
        <div className="sm:hidden flex justify-center pt-2.5">
          <span className="w-10 h-1 rounded-full bg-nv-200" />
        </div>

        <div className={plain ? "flex items-center gap-2 px-5 h-[54px] sm:mt-1.5 flex-shrink-0" : "flex items-center gap-3 px-4 sm:px-5 pt-3 sm:pt-4 pb-3 border-b border-nv-100"}>
          {onBack ? (
            <button onClick={onBack} aria-label="Back" className="w-9 h-9 -ml-2.5 rounded-full hover:bg-nv-100 flex items-center justify-center text-ink cursor-pointer flex-shrink-0">
              <ArrowLeft size={20} strokeWidth={1.8} />
            </button>
          ) : null}
          <div className="flex-1 min-w-0">
            <h2 className={`font-display text-ink truncate ${plain ? "font-semibold text-[17px]" : "font-bold text-base"}`}>{title}</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className={`w-9 h-9 rounded-full flex items-center justify-center text-ink cursor-pointer flex-shrink-0 ${plain ? "-mr-2 hover:bg-nv-100" : "bg-nv-100 hover:bg-nv-200"}`}
          >
            {plain ? <X size={22} strokeWidth={1.6} /> : <X size={17} />}
          </button>
        </div>

        <div ref={body} onScroll={e => (places.current[page] = e.currentTarget.scrollTop)} className={`flex-1 overflow-y-auto ${plain ? `px-5 ${footer ? "" : "pb-5"}` : "px-4 sm:px-5 py-4"}`}>
          {plain ? <div>{children}</div> : children}
        </div>

        {footer ? (
          <div data-foot className={plain ? `px-5 pb-5 rounded-b-2xl ${scrolls ? "pt-3 border-t border-nv-100" : "pt-[18px]"}` : "px-4 sm:px-5 py-3 border-t border-nv-100 bg-white rounded-b-2xl"}>{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
