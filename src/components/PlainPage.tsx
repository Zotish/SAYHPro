import type { ReactNode } from "react";

/**
 * The quiet page style: a white page, plain rows on hairlines, one green
 * button. Screens built this way share these pieces so they look the same.
 */
export const plain = {
  label: "text-[13px] text-ink/55",
  /** The one large figure a page may have. Never bold. */
  big: "num text-[30px] leading-9 font-medium tracking-tight text-ink",
  mid: "num text-lg font-medium text-ink",
  section: "flex items-center justify-between gap-3 text-[13px] font-medium text-ink/55",
  list: "border-t border-nv-100",
  row: "w-full flex items-center justify-between gap-3 py-3 border-b border-nv-100 text-[15px] text-ink text-left",
  sub: "text-[13px] text-ink/55 mt-0.5",
  link: "text-[13px] font-medium text-em-700 hover:text-em-800 cursor-pointer",
  btn: "w-full h-12 flex-shrink-0 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-[15px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
  avatar: "w-9 h-9 rounded-full border border-nv-200 flex items-center justify-center text-xs font-medium text-ink/70 flex-shrink-0",
  /** Takes a line past the page's side padding, to both edges. */
  edge: "-mx-5 px-5 lg:-mx-6 lg:px-6",
};

interface PlainPageProps {
  children: ReactNode;
  /** The page's main button: sits at the bottom of the screen on a short page, after the content on a long one. */
  footer?: ReactNode;
  /** A wider panel on desktop, for pages with lists side by side. */
  wide?: boolean;
}

/** White page: edge to edge on phones and tablets, a centred panel on desktop. */
export default function PlainPage({ children, footer, wide }: PlainPageProps) {
  return (
    <div className="relative bg-white min-h-full flex flex-col after:absolute after:inset-x-0 after:top-full after:h-20 after:bg-white lg:after:hidden lg:min-h-0 lg:bg-transparent lg:p-5">
      <div className={`flex-1 w-full max-w-xl ${wide ? "lg:max-w-3xl" : ""} mx-auto flex flex-col gap-5 px-5 pt-[18px] pb-4 lg:flex-none lg:bg-white lg:rounded-2xl lg:border lg:border-nv-200 lg:p-6`}>
        {children}
        {footer ? <div className="mt-auto pt-1 lg:mt-1">{footer}</div> : null}
      </div>
    </div>
  );
}

interface UTabsProps<T extends string> {
  items: Array<{ id: T; label: ReactNode }>;
  value: T;
  onChange: (id: T) => void;
  /** Like the row on the home screen: the words spread evenly over the whole width. */
  fit?: boolean;
  /** The room around the words, so that the line runs from edge to edge. */
  className?: string;
}

/** Underline tabs. */
export function UTabs<T extends string>({ items, value, onChange, fit, className = "" }: UTabsProps<T>) {
  return (
    <div
      className={`flex border-b border-nv-200 text-sm ${fit ? "justify-between gap-4" : "gap-[18px] overflow-x-auto no-scrollbar"} ${className}`}
      role="tablist"
    >
      {items.map(t => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`pb-[9px] -mb-px whitespace-nowrap cursor-pointer border-b-2 ${
            value === t.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Page tabs: the words only, with a mark under the one being shown. */
export function Seg<T extends string>({ items, value, onChange }: { items: Array<{ id: T; label: ReactNode }>; value: T; onChange: (id: T) => void }) {
  return (
    <div className={`flex justify-between gap-3 border-b border-nv-200 ${items.length > 3 ? "text-xs" : "text-[13px]"}`} role="tablist">
      {items.map(t => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`pb-2 -mb-px whitespace-nowrap cursor-pointer border-b-2 ${
            value === t.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** A thin bar: how much of the whole this line is. `share` is 0–100. */
export function HBar({ share, light = false }: { share: number; light?: boolean }) {
  return (
    <div className="h-1.5 rounded-full bg-nv-100 overflow-hidden" aria-hidden>
      <div className={`h-full rounded-full ${light ? "bg-em-300" : "bg-em-700"}`} style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
    </div>
  );
}

/** A name and an amount over a thin bar. Pass `onClick` to make the line open something. */
export function BarRow({
  label,
  value,
  share,
  light,
  sub,
  onClick,
}: {
  label: ReactNode;
  value: ReactNode;
  share: number;
  light?: boolean;
  sub?: ReactNode;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-3 text-[13px]">
        <span className="min-w-0 truncate text-ink">{label}</span>
        <span className="num font-medium text-ink flex-shrink-0">{value}</span>
      </span>
      <span className="block mt-[5px]">
        <HBar share={share} light={light} />
      </span>
      {sub ? <span className="block text-xs text-ink/55 mt-1">{sub}</span> : null}
    </>
  );
  return onClick ? (
    <button onClick={onClick} className="block w-full text-left cursor-pointer">
      {body}
    </button>
  ) : (
    <div>{body}</div>
  );
}
