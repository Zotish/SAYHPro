import { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Pinned under the scrolling body — main actions go here. */
  footer?: ReactNode;
  size?: "md" | "lg";
  children: ReactNode;
}

/**
 * The app's one popup pattern: slides up from the bottom on a phone (with a
 * grab handle), a centred dialog on larger screens. Title + close on top,
 * scrolling body, actions pinned at the bottom.
 */
export default function BottomSheet({ open, onClose, title, subtitle, footer, size = "md", children }: BottomSheetProps) {
  // Escape closes; the page behind doesn't scroll while the sheet is open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-xs" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={e => e.stopPropagation()}
        className={`bg-white w-full ${size === "lg" ? "sm:max-w-xl" : "sm:max-w-md"} rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[94vh] sm:max-h-[88vh] pb-[env(safe-area-inset-bottom)]`}
      >
        <div className="sm:hidden flex justify-center pt-2.5">
          <span className="w-10 h-1 rounded-full bg-nv-200" />
        </div>

        <div className="flex items-center gap-3 px-4 sm:px-5 pt-3 sm:pt-4 pb-3 border-b border-nv-100">
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-bold text-base text-ink truncate">{title}</h2>
            {subtitle ? <div className="text-xs text-ink/55 truncate mt-0.5">{subtitle}</div> : null}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-nv-100 hover:bg-nv-200 flex items-center justify-center text-ink cursor-pointer flex-shrink-0"
          >
            <X size={17} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4">{children}</div>

        {footer ? <div className="px-4 sm:px-5 py-3 border-t border-nv-100 bg-white rounded-b-2xl">{footer}</div> : null}
      </div>
    </div>
  );
}
