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
 * field under it and, tapped again, clears and closes it. On a computer, which
 * has no such bar, the page shows the field itself.
 */
export default function usePageSearch({ isBn, value, onChange, placeholder, tight }: PageSearchProps) {
  const [searching, setSearching] = useState(!!value);
  const label = isBn ? "Hwehwɛ" : "Search";

  const field = (words: string) => (
    <div className="relative">
      <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" />
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        type="text"
        autoFocus={searching && !value}
        aria-label={label}
        placeholder={words}
        className="w-full h-[46px] pl-10 pr-3 text-[15px] bg-white border border-nv-200 rounded-xl placeholder:text-ink/40 focus:border-ink focus:outline-hidden focus:shadow-none!"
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
          setSearching(!searching);
          onChange("");
        }}
      />
    ),
    /** Under the title bar of a phone, while it is open. */
    searchBelow: searching ? <div className="lg:hidden">{field(placeholder)}</div> : null,
    searchField: field(tight ? label : placeholder),
  };
}
