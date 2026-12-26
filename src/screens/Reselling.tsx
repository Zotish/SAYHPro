import { useMemo, useState } from "react";
import { Check, Star } from "lucide-react";
import { useApp, ResellProduct } from "../context/AppContext";
import { useKept } from "../context/Trail";
import ProductThumb from "../components/ProductThumb";
import BottomSheet from "../components/BottomSheet";
import usePageSearch from "../components/PageSearch";
import PlainPage, { CutBar, Figure, Legend, Thumb, UTabs, counted, plain } from "../components/PlainPage";
import TitleBar, { BarChoice } from "../components/TitleBar";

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
  const { searchIcon, searchBelow, searchField } = usePageSearch({ isBn, value: query, onChange: setQuery, placeholder: isBn ? "Hwehwɛ adeɛ anaa agorɔfoɔ" : "Search item or supplier" });
  const [openId, setOpenId] = useState<string | null>(null);
  const [price, setPrice] = useState("");

  const mine = resellProducts.filter(p => p.isAddedToStore);
  const categories = useMemo(() => Array.from(new Set(resellProducts.map(p => p.category))).sort(), [resellProducts]);

  const sellPrice = (p: ResellProduct) => p.mySellingPrice ?? p.suggestedRetailPrice;
  const profit = (p: ResellProduct) => sellPrice(p) - p.wholesalePrice;

  const q = query.trim().toLowerCase();
  const shown = (tab === "mine" ? mine : resellProducts).filter(p => {
    return (
      (category === "all" || p.category === category) &&
      (!q || p.name.toLowerCase().includes(q) || p.nameBn.toLowerCase().includes(q) || p.supplier.toLowerCase().includes(q))
    );
  });

  const dearest = Math.max(1, ...resellProducts.map(sellPrice));

  const types = {
    label: isBn ? "Nkyekyɛmu" : "Type",
    items: [{ id: "all", label: isBn ? "Nyinaa" : "All types" }, ...categories.map(c => ({ id: c, label: c }))],
    value: category,
    onChange: setCategory,
  };

  const open = resellProducts.find(p => p.id === openId) || null;
  const priceNum = Number(price) || 0;

  const openItem = (p: ResellProduct) => {
    setOpenId(p.id);
    setPrice(String(sellPrice(p)));
  };

  return (
    <PlainPage>
      <TitleBar>
        {searchIcon}
        {categories.length > 1 && <BarChoice {...types} />}
      </TitleBar>
      {searchBelow}
      <div className="hidden lg:flex items-center gap-2">
        <div className="flex-1">{searchField}</div>
        {categories.length > 1 && <BarChoice {...types} shape={plain.side} />}
      </div>

      <UTabs
        fit
        items={[
          { id: "all", label: counted(isBn ? "Nyinaa" : "All items", tNum(resellProducts.length)) },
          { id: "mine", label: counted(isBn ? "Me dukan" : "My store", tNum(mine.length)) },
        ]}
        value={tab}
        onChange={setTab}
      />

      {q || shown.length === 0 ? null : (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1.5">
            <Figure big label={isBn ? "Mfasoɔ biara" : "Profit each"}>
              {formatTaka(Math.round(shown.reduce((s, p) => s + profit(p), 0) / shown.length))}
            </Figure>
            <Figure label={isBn ? "Agorɔfoɔ" : "Suppliers"}>{tNum(new Set(shown.map(p => p.supplier)).size)}</Figure>
          </div>
          <Legend
            items={[
              { label: isBn ? "Tɔ" : "Cost", tone: "bg-em-200" },
              { label: isBn ? "Mfasoɔ" : "Profit", tone: "bg-em-700" },
            ]}
          />
        </div>
      )}

      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink/55">
          {tab === "mine" && mine.length === 0
            ? isBn ? "Wonnya mfaa biribiara nhyɛɛ wo dukan mu" : "Nothing in your store yet"
            : isBn ? "Biribiara nni ha" : "No items here"}
        </p>
      ) : (
        <div className={`${plain.list} -mt-1`}>
          {shown.map(p => (
            <button key={p.id} onClick={() => openItem(p)} className="w-full py-3 flex items-center gap-3 border-b border-nv-100 text-left text-[15px] text-ink cursor-pointer">
              <Thumb src={p.image} size={44} />
              <span className="flex-1 min-w-0">
                <span className="block truncate leading-5">{isBn ? p.nameBn : p.name}</span>
                {/* As long as the price is high, next to the dearest item */}
                <span className="block mt-[7px]" style={{ width: `${(sellPrice(p) / dearest) * 100}%` }}>
                  <CutBar
                    parts={[
                      { value: p.wholesalePrice, tone: "bg-em-200" },
                      { value: profit(p), tone: "bg-em-700" },
                    ]}
                  />
                </span>
                <span className="num mt-[5px] flex justify-between gap-3 text-[13px] leading-[18px]">
                  <span className="text-ink/55">
                    {isBn ? "Tɔ" : "Cost"} {formatTaka(p.wholesalePrice)}
                  </span>
                  <span className="font-medium">
                    {isBn ? "Mfasoɔ" : "Profit"} {formatTaka(profit(p))}
                  </span>
                </span>
              </span>
              {/* As wide in every line, so that the bars can be compared */}
              <span className={`${isBn ? "w-14" : "w-9"} flex justify-end flex-shrink-0 whitespace-nowrap`}>
                {p.isAddedToStore ? (
                  <Check size={18} strokeWidth={2.25} className="text-em-700" aria-label={isBn ? "Wɔ me dukan mu" : "In my store"} />
                ) : (
                  <span className="text-sm font-medium text-em-700">{isBn ? "Fa ka ho" : "Add"}</span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}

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
                { l: isBn ? "Agorɔfoɔ" : "Supplier", v: open.supplier },
                { l: isBn ? "Wo tɔ boɔ" : "Your cost", v: formatTaka(open.wholesalePrice) },
                { l: isBn ? "Boɔ a wɔkamfo" : "Suggested price", v: formatTaka(open.suggestedRetailPrice) },
                ...(open.isAddedToStore ? [{ l: isBn ? "Wo boɔ" : "Your price", v: formatTaka(sellPrice(open)) }] : []),
              ].map(r => (
                <div key={r.l} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm">
                  <span className="text-ink/60 whitespace-nowrap">{r.l}</span>
                  <span className="num font-bold text-ink min-w-0 truncate">{r.v}</span>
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
    </PlainPage>
  );
}
