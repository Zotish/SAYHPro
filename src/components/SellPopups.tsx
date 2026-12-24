import { useEffect, useRef, type ReactNode } from "react";
import { addOpen, openChanged } from "../context/Trail";

/** What closes one of Sell's popups: its ✕, "Cancel", or "Next Sale" after a sale. */
const closes = (b: HTMLButtonElement) =>
  b.getAttribute("aria-label") === "Close cart" || !!b.querySelector(".lucide-x") || /Cancel|Next Sale|Tɔn Foforɔ/.test(b.innerText);

/**
 * Sell draws its own popups. This finds the one in front, so the phone's back
 * button closes it the way its own button does, and the cart stays.
 */
export default function SellPopups({ children }: { children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = area.current!;
    const popups = () => [...el.querySelectorAll<HTMLElement>(".fixed.inset-0")].filter(p => p.getClientRects().length > 0);
    const remove = addOpen({
      steps: () => popups().length,
      back: () => [...(popups().pop()?.querySelectorAll("button") ?? [])].find(closes)?.click(),
    });
    const watch = new MutationObserver(openChanged);
    watch.observe(el, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      remove();
    };
  }, []);
  return (
    <div ref={area} className="contents">
      {children}
    </div>
  );
}
