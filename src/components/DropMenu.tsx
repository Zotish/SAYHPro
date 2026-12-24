import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBack } from "../context/Trail";

/** One line of the list. */
export const menuLine = "w-full h-11 px-4 flex items-center gap-3 text-[15px] text-ink text-left hover:bg-nv-50 active:bg-nv-100 cursor-pointer";

interface DropMenuProps {
  /** What the button is for, in words. */
  label: string;
  icon: ReactNode;
  /** The button's size and corners. */
  shape?: string;
  /** The list's width. */
  width?: string;
  children: (close: () => void) => ReactNode;
}

/** An icon button with a short list under it. A tap beside the list, Escape or the phone's back button closes it. */
export default function DropMenu({ label, icon, shape = "w-10 h-10 rounded-full", width = "w-52", children }: DropMenuProps) {
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const close = () => setPos(null);
  useBack(pos ? 1 : 0, close);
  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPos(null);
    };
    const onResize = () => setPos(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [pos]);
  const toggle = () => {
    if (pos) return close();
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
  };
  return (
    <>
      <button
        ref={btn}
        onClick={toggle}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        className={`${shape} flex items-center justify-center text-ink hover:bg-nv-100 active:bg-nv-100 cursor-pointer ${pos ? "bg-nv-100" : ""}`}
      >
        {icon}
      </button>
      {pos &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[70]" onClick={close} aria-hidden />
            <div role="menu" aria-label={label} className={`fixed z-[71] ${width} py-1.5 bg-white rounded-xl border border-nv-200 shadow-lg`} style={{ top: pos.top, right: pos.right }}>
              {children(close)}
            </div>
          </>,
          document.body
        )}
    </>
  );
}
