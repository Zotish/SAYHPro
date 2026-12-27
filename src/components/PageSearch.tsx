import { useState } from "react";
import { Search, X } from "lucide-react";
import { BarIcon } from "./TitleBar";

interface PageSearchProps {
  isBn: boolean;
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  /** Beside many buttons there is room for one word only. */
  tight?: boolean;
}

/**
 * Search on a page. On a phone it is an icon in the title bar that opens the
 * field under it and, tapped again, clears and closes it. On a computer the
 * field stands beside the page's name.
 */
export default function usePageSearch({ isBn, value, onChange, placeholder, tight }: PageSearchProps) {
  const [tapped, setTapped] = useState(false);
  const searching = tapped || !!value;
  const label = isBn ? "Hwehwɛ" : "Search";

  const field = (words: string, shape: string, size: string) => (
    <div className={`relative ${shape}`}>
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        type="text"
        autoFocus={tapped && !value}
        aria-label={label}
        placeholder={words}
        className={`w-full ${size} pl-10 pr-3 bg-white border border-nv-200 rounded-xl placeholder:text-ink/40 focus:border-ink focus:outline-hidden focus:shadow-none!`}
      />
    </div>
  );

  return {
    /** For the title bar. */
    searchIcon: (
      <BarIcon
        icon={searching ? X : Search}
        label={label}
        pressed={searching}
        onClick={() => {
          setTapped(!searching);
          onChange("");
        }}
      />
    ),
    /** Under the title bar of a phone, while it is open. */
    searchBelow: searching ? field(placeholder, "lg:hidden", "h-[46px] text-[15px]") : null,
    /** Beside the page's name on a computer. */
    searchField: field(tight ? label : placeholder, "w-[280px] min-w-28 shrink", "h-10 text-sm"),
  };
}
