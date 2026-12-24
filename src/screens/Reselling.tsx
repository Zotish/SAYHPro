import { useMemo, useState } from "react";
import { Search, Star } from "lucide-react";
import { useApp, ResellProduct } from "../context/AppContext";
import { useKept } from "../context/Trail";
import ProductThumb from "../components/ProductThumb";
import BottomSheet from "../components/BottomSheet";

interface ResellingProps {
  lang: "en" | "bn";
  setScreen: (s: string) => void;
  onBack?: () => void;
}

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";

/**
 * Wholesale items you can sell without holding stock: pick one, set your
 * price, and it shows in your store. The supplier ships it.
 */
export default function Reselling({ lang }: ResellingProps) {
  const { resellProducts, toggleResellProduct, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [tab, setTab] = useKept<"all" | "mine">("reselling.tab", "all");
  const [category, setCategory] = useKept("reselling.category", "all");
  const [query, setQuery] = useKept("reselling.search", "");
  const [openId, setOpenId] = useState<string | null>(null);
  const [price, setPrice] = useState("");

  const mine = resellProducts.filter(p => p.isAddedToStore);
  const categories = useMemo(() => Array.from(new Set(resellProducts.map(p => p.category))).sort(), [resellProducts]);
  const suppliers = new Set(resellProducts.map(p => p.supplier)).size;

  const sellPrice = (p: ResellProduct) => p.mySellingPrice ?? p.suggestedRetailPrice;
  const profit = (p: ResellProduct) => sellPrice(p) - p.wholesalePrice;
  const avgProfit = mine.length ? mine.reduce((s, p) => s + profit(p), 0) / mine.length : 0;

  const shown = (tab === "mine" ? mine : resellProducts).filter(p => {
    const q = query.trim().toLowerCase();
    return (
      (category === "all" || p.category === category) &&
      (!q || p.name.toLowerCase().includes(q) || p.nameBn.toLowerCase().includes(q) || p.supplier.toLowerCase().includes(q))
    );
  });

  const open = resellProducts.find(p => p.id === openId) || null;
  const priceNum = Number(price) || 0;

  const openItem = (p: ResellProduct) => {
    setOpenId(p.id);
    setPrice(String(sellPrice(p)));
  };

  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Summary — the item count already shows on the "All items" tab */}
      <div className="bg-white rounded-2xl border border-nv-200 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-3 divide-x divide-nv-100">
          {[
            { l: isBn ? "Wɔ me dukan mu" : "In my store", v: tNum(mine.length), tone: "text-ink" },
            { l: isBn ? "Mfasoɔ biara" : "Profit each", v: formatTaka(Math.round(avgProfit)), tone: "text-em-700" },
            { l: isBn ? "Agorɔfoɔ" : "Suppliers", v: tNum(suppliers), tone: "text-ink" },
          ].map(c => (
            <div key={c.l} className="p-3.5 sm:p-5 min-w-0">
              <div className="text-[13px] font-medium text-ink/60 truncate">{c.l}</div>
              <div className={`num text-lg sm:text-xl font-medium tracking-tight mt-1 truncate ${c.tone}`}>{c.v}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Filters — on the page, not boxed inside the list */}
      <div className="space-y-2.5">
        <div className="flex gap-5 border-b border-nv-200">
          {([
            { id: "all", en: "All items", bn: "Nyinaa", n: resellProducts.length },
            { id: "mine", en: "My store", bn: "Me dukan", n: mine.length },
          ] as const).map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`pb-2 -mb-px text-xs border-b-2 cursor-pointer ${tab === t.id ? "text-ink font-medium border-ink" : "text-ink/55 border-transparent hover:text-ink"}`}
            >
              {isBn ? t.bn : t.en} <span className="num text-ink/50">{tNum(t.n)}</span>
            </button>
          ))}
        </div>
        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/45" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={isBn ? "Hwehwɛ adeɛ anaa agorɔfoɔ" : "Search item or supplier"}
            className="w-full h-10 pl-10 pr-3 text-sm bg-white border border-nv-200 rounded-xl focus:border-em-600 focus:outline-hidden"
          />
        </div>
        {categories.length > 1 && (
          <div className="flex gap-1 sm:gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {["all", ...categories].map(c => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`flex-auto px-2 sm:px-3 h-8 rounded-full border text-[11px] sm:text-xs font-semibold text-center whitespace-nowrap cursor-pointer ${
                  category === c ? "border-em-600 bg-em-50 text-ink" : "border-nv-200 bg-white text-ink"
                }`}
              >
                {c === "all" ? (isBn ? "Nyinaa" : "All") : c}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        {shown.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink/55">
            {tab === "mine" && mine.length === 0
              ? isBn ? "Wonnya mfaa biribiara nhyɛɛ wo dukan mu." : "Nothing in your store yet."
              : isBn ? "Biribiara nni ha." : "No items here."}
          </div>
        ) : (
          <div className="divide-y divide-nv-100">
            {shown.map(p => (
              <button key={p.id} onClick={() => openItem(p)} className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer">
                <ProductThumb
                  src={p.image}
                  alt={p.name}
                  className="w-11 h-11 rounded-xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                  sizeClass="text-xl"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{isBn ? p.nameBn : p.name}</div>
                  <div className="text-xs text-ink/50 truncate mt-0.5">
                    {p.isAddedToStore ? <span className="font-semibold text-em-700">{isBn ? "Wɔ me dukan mu" : "In my store"}</span> : p.supplier}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-xs text-ink/50">
                    {isBn ? "Mfasoɔ" : "Profit"} <span className="num text-sm font-bold text-em-700">{formatTaka(profit(p))}</span>
                  </div>
                  <div className="text-xs text-ink/50">
                    {isBn ? "Tɔ" : "Cost"} <span className="num font-semibold text-ink">{formatTaka(p.wholesalePrice)}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Item */}
      <BottomSheet
        open={!!open}
        onClose={() => setOpenId(null)}
        title={open ? (isBn ? open.nameBn : open.name) : ""}
        footer={
          open ? (
            open.isAddedToStore ? (
              <button
                onClick={() => {
                  toggleResellProduct(open.id);
                  setOpenId(null);
                }}
                className="w-full h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-bold text-ink cursor-pointer"
              >
                {isBn ? "Yi fi me dukan mu" : "Remove from my store"}
              </button>
            ) : (
              <button
                onClick={() => {
                  toggleResellProduct(open.id, priceNum);
                  setOpenId(null);
                }}
                disabled={priceNum <= open.wholesalePrice}
                className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isBn ? "Fa gu me dukan mu" : "Add to my store"}
              </button>
            )
          ) : null
        }
      >
        {open && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <ProductThumb
                src={open.image}
                alt={open.name}
                className="w-14 h-14 rounded-2xl object-contain bg-nv-50 p-1 border border-nv-200/70 flex-shrink-0"
                sizeClass="text-3xl"
              />
              <div className="text-sm text-ink/60 space-y-0.5">
                <div className="flex items-center gap-1">
                  <Star size={13} className="text-em-600 fill-em-600" />
                  {isBn ? "Nsɛm" : "Rating"} <span className="num font-bold text-ink">{tNum(open.rating)}</span>
                </div>
                <div>
                  {isBn ? "Ɛwɔ hɔ" : "In stock"} <span className="num font-bold text-ink">{tNum(open.stock)}</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-nv-200 divide-y divide-nv-100">
              {[
                { l: isBn ? "Wo tɔ boɔ" : "Your cost", v: formatTaka(open.wholesalePrice) },
                { l: isBn ? "Boɔ a wɔkamfo" : "Suggested price", v: formatTaka(open.suggestedRetailPrice) },
                ...(open.isAddedToStore ? [{ l: isBn ? "Wo boɔ" : "Your price", v: formatTaka(sellPrice(open)) }] : []),
              ].map(r => (
                <div key={r.l} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm">
                  <span className="text-ink/60">{r.l}</span>
                  <span className="num font-bold text-ink">{r.v}</span>
                </div>
              ))}
            </div>

            {!open.isAddedToStore && (
              <div>
                <label className="block text-xs font-semibold text-ink/70 mb-1.5">{isBn ? "Wo boɔ (₵)" : "Your price (₵)"}</label>
                <input type="number" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} className={field} />
              </div>
            )}

            <div className="rounded-xl bg-em-50 border border-em-200 px-3.5 py-3 flex items-center justify-between gap-4 text-sm">
              <span className="text-ink">{isBn ? "Mfasoɔ biara" : "Profit each"}</span>
              <span className="num font-bold text-em-700">
                {formatTaka(open.isAddedToStore ? profit(open) : Math.max(0, priceNum - open.wholesalePrice))}
              </span>
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
