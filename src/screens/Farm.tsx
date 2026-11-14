import { useMemo, useState } from "react";
import { Plus, Sprout, Trash2 } from "lucide-react";
import { useApp, FarmCrop, Sale } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";

interface FarmProps {
  lang: "en" | "bn";
}

const CROPS = ["Maize", "Cassava", "Yam", "Tomato", "Pepper", "Plantain", "Rice", "Cocoa", "Groundnut", "Onion"];
const UNITS = ["bags", "crates", "kg", "tubers", "bunches", "boxes"];
const COST_TYPES = [
  { en: "Seed", bn: "Aba" },
  { en: "Fertiliser", bn: "Sradeɛ" },
  { en: "Labour", bn: "Adwumayɛfoɔ" },
  { en: "Spraying", bn: "Aduro" },
  { en: "Transport", bn: "Kwan so ka" },
  { en: "Land", bn: "Asase" },
  { en: "Other", bn: "Foforɔ" },
];
const PAY_METHODS: Array<{ id: Sale["paymentMethod"]; en: string; bn: string }> = [
  { id: "cash", en: "Cash", bn: "Sika" },
  { id: "bkash", en: "MoMo", bn: "MoMo" },
  { id: "due", en: "Credit", bn: "Bosea" },
];

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";
const chip = (on: boolean) =>
  `px-3 h-9 rounded-lg border text-sm font-semibold cursor-pointer whitespace-nowrap ${on ? "border-em-600 bg-em-50 text-ink" : "border-nv-200 text-ink"}`;

/** Per crop and season: what went in, what came out, what sold — and the cost of each bag. */
function totals(c: FarmCrop) {
  const spent = c.costs.reduce((s, x) => s + x.amount, 0);
  const harvested = c.harvests.reduce((s, x) => s + x.qty, 0);
  const soldQty = c.sold.reduce((s, x) => s + x.qty, 0);
  const soldAmount = c.sold.reduce((s, x) => s + x.amount, 0);
  return {
    spent,
    harvested,
    soldQty,
    soldAmount,
    left: Math.max(0, harvested - soldQty),
    profit: soldAmount - spent,
    costPerUnit: harvested > 0 ? spent / harvested : 0,
  };
}

export default function Farm({ lang }: FarmProps) {
  const { farmCrops, addFarmCrop, updateFarmCrop, addFarmCost, addFarmHarvest, sellFarmHarvest, deleteFarmCrop, accounts, formatTaka, tNum } = useApp();
  const isBn = lang === "bn";
  const year = new Date().getFullYear();

  const [tab, setTab] = useState<"active" | "closed">("active");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"none" | "new" | "cost" | "harvest" | "sell">("none");
  const [confirmDelete, setConfirmDelete] = useState(false);

  // New crop
  const [cropName, setCropName] = useState("");
  const [season, setSeason] = useState<"Major" | "Minor">("Major");
  const [fieldName, setFieldName] = useState("");
  const [unit, setUnit] = useState("bags");

  // Entries
  const [costType, setCostType] = useState(COST_TYPES[0].en);
  const [amount, setAmount] = useState("");
  const [qty, setQty] = useState("");
  const [paidFrom, setPaidFrom] = useState(accounts[0]?.name || "Cash");
  const [buyer, setBuyer] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [payMethod, setPayMethod] = useState<Sale["paymentMethod"]>("cash");

  const active = farmCrops.filter(c => !c.closed);
  const closed = farmCrops.filter(c => c.closed);
  const shown = tab === "active" ? active : closed;
  const sum = useMemo(
    () =>
      active.reduce(
        (acc, c) => {
          const t = totals(c);
          return { spent: acc.spent + t.spent, sold: acc.sold + t.soldAmount };
        },
        { spent: 0, sold: 0 }
      ),
    [active]
  );

  const crop = farmCrops.find(c => c.id === openId) || null;
  const t = crop ? totals(crop) : null;
  const unitOne = (u: string) => (u.endsWith("s") ? u.slice(0, -1) : u);

  const resetEntry = () => {
    setAmount("");
    setQty("");
    setBuyer("");
    setBuyerPhone("");
    setPayMethod("cash");
  };
  const openEntry = (s: "cost" | "harvest" | "sell") => {
    resetEntry();
    setSheet(s);
  };
  const closeAll = () => {
    setOpenId(null);
    setSheet("none");
    setConfirmDelete(false);
  };

  const saveCrop = () => {
    if (!cropName.trim()) return;
    const c = addFarmCrop({ crop: cropName.trim(), season: `${season} season ${year}`, field: fieldName.trim() || undefined, unit });
    setCropName("");
    setFieldName("");
    setSheet("none");
    setTab("active");
    setOpenId(c.id);
  };

  // Recent activity on one crop, newest first (ids carry the time)
  const activity = crop
    ? [
        ...crop.costs.map(x => ({ id: x.id, t: Number(x.id.split("-")[1]), text: x.label, value: `−${formatTaka(x.amount)}`, green: false })),
        ...crop.harvests.map(x => ({ id: x.id, t: Number(x.id.split("-")[1]), text: isBn ? "Twaeɛ" : "Harvest", value: `+${tNum(x.qty)} ${crop.unit}`, green: false })),
        ...crop.sold.map(x => ({
          id: x.id,
          t: Number(x.id.split("-")[1]),
          text: `${isBn ? "Tɔn" : "Sold"} ${tNum(x.qty)} ${crop.unit}${x.buyer ? ` · ${x.buyer}` : ""}`,
          value: `+${formatTaka(x.amount)}`,
          green: true,
        })),
      ].sort((a, b) => b.t - a.t)
    : [];

  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Tɔn" : "Sold"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(Math.round(sum.sold))}</div>
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Ka" : "Spent"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(Math.round(sum.spent))}</div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-2.5 border-t border-nv-100 text-xs text-ink/55">
          <span>
            {isBn ? "Mfasoɔ" : "Profit"}{" "}
            <span className={`num font-bold ${sum.sold - sum.spent >= 0 ? "text-em-700" : "text-ink"}`}>{formatTaka(Math.round(sum.sold - sum.spent))}</span>
          </span>
          <span>
            {isBn ? "Nnɔbae" : "Crops"} <span className="num font-bold text-ink">{tNum(active.length)}</span>
          </span>
        </div>
      </div>

      <button
        onClick={() => setSheet("new")}
        className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
      >
        <Plus size={17} /> {isBn ? "Nnɔbae foforɔ" : "New crop"}
      </button>

      {/* List */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="grid grid-cols-2 gap-1 p-1 m-3 bg-nv-100 border border-nv-200 rounded-lg">
          {([
            { id: "active", en: "This season", bn: "Bere yi", n: active.length },
            { id: "closed", en: "Closed", bn: "Awie", n: closed.length },
          ] as const).map(x => (
            <button
              key={x.id}
              onClick={() => setTab(x.id)}
              className={`py-1.5 rounded-md text-xs cursor-pointer ${tab === x.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"}`}
            >
              {isBn ? x.bn : x.en} <span className="num text-ink/50">{tNum(x.n)}</span>
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="px-6 pb-10 pt-6 text-center text-sm text-ink/55">
            {farmCrops.length === 0
              ? isBn ? "Nnɔbae biara nni hɔ. Fa nea edi kan ka ho." : "No crops yet. Add your first crop."
              : isBn ? "Biribiara nni ha." : "Nothing here."}
          </div>
        ) : (
          <div className="divide-y divide-nv-100 border-t border-nv-100">
            {shown.map(c => {
              const ct = totals(c);
              return (
                <button key={c.id} onClick={() => setOpenId(c.id)} className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer">
                  <span className="w-10 h-10 rounded-full bg-white border border-nv-200 text-ink/70 flex items-center justify-center flex-shrink-0">
                    <Sprout size={18} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">{c.crop}</div>
                    <div className="text-xs text-ink/50 truncate mt-0.5">{[c.season, c.field].filter(Boolean).join(" · ")}</div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="text-xs text-ink/50">
                      {isBn ? "Mfasoɔ" : "Profit"}{" "}
                      <span className={`num text-sm font-bold ${ct.profit >= 0 ? "text-em-700" : "text-ink"}`}>{formatTaka(Math.round(ct.profit))}</span>
                    </div>
                    <div className="text-xs text-ink/50">
                      {isBn ? "Aka" : "Left"} <span className="num font-semibold text-ink">{tNum(ct.left)}</span> {c.unit}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Crop details */}
      <BottomSheet
        open={!!crop && sheet === "none"}
        onClose={closeAll}
        title={crop?.crop || ""}
        subtitle={crop ? [crop.season, crop.field].filter(Boolean).join(" · ") : ""}
        footer={
          crop && !crop.closed ? (
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => openEntry("cost")} className="h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-bold text-ink cursor-pointer">
                {isBn ? "Ka" : "Add cost"}
              </button>
              <button onClick={() => openEntry("harvest")} className="h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-bold text-ink cursor-pointer">
                {isBn ? "Twaeɛ" : "Harvest"}
              </button>
              <button onClick={() => openEntry("sell")} className="h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer">
                {isBn ? "Tɔn" : "Sell"}
              </button>
            </div>
          ) : null
        }
      >
        {crop && t && (
          <div className="space-y-4">
            <div className="rounded-xl border border-nv-200 divide-y divide-nv-100">
              {[
                { l: isBn ? "Ka" : "Spent", v: formatTaka(Math.round(t.spent)) },
                { l: isBn ? "Twaeɛ" : "Harvested", v: `${tNum(t.harvested)} ${crop.unit}` },
                { l: isBn ? "Tɔn" : "Sold", v: `${tNum(t.soldQty)} ${crop.unit} · ${formatTaka(Math.round(t.soldAmount))}` },
                { l: isBn ? "Aka" : "Left", v: `${tNum(t.left)} ${crop.unit}` },
                ...(t.harvested > 0
                  ? [{ l: `${isBn ? "Ka" : "Cost per"} ${unitOne(crop.unit)}`, v: formatTaka(Math.round(t.costPerUnit * 100) / 100) }]
                  : []),
                { l: isBn ? "Mfasoɔ" : "Profit", v: formatTaka(Math.round(t.profit)), green: t.profit >= 0 },
              ].map(r => (
                <div key={r.l} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm">
                  <span className="text-ink/60">{r.l}</span>
                  <span className={`num font-bold ${"green" in r && r.green ? "text-em-700" : "text-ink"}`}>{r.v}</span>
                </div>
              ))}
            </div>

            {t.harvested > 0 && t.costPerUnit > 0 && (
              <div className="rounded-xl bg-em-50 border border-em-200 px-3.5 py-3 text-sm text-ink">
                {isBn ? "Tɔn boro" : "Sell above"} <span className="num font-bold">{formatTaka(Math.ceil(t.costPerUnit * 2) / 2)}</span> {isBn ? "biara" : `a ${unitOne(crop.unit)}`}
              </div>
            )}

            {activity.length > 0 && (
              <div>
                <div className={label}>{isBn ? "Nea asi" : "Recent"}</div>
                <div className="rounded-xl border border-nv-200 divide-y divide-nv-100">
                  {activity.slice(0, 8).map(a => (
                    <div key={a.id} className="flex items-center justify-between gap-4 px-3.5 py-2 text-sm">
                      <span className="text-ink truncate">{a.text}</span>
                      <span className={`num font-semibold flex-shrink-0 ${a.green ? "text-em-700" : "text-ink"}`}>{a.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <button
                onClick={() => updateFarmCrop(crop.id, { closed: !crop.closed })}
                className="text-xs font-semibold text-ink/60 hover:text-ink cursor-pointer"
              >
                {crop.closed ? (isBn ? "Bue bio" : "Reopen") : isBn ? "Bere no awie" : "Close season"}
              </button>
              {confirmDelete ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-ink">{isBn ? "Yi?" : "Delete?"}</span>
                  <button onClick={() => setConfirmDelete(false)} className="px-3 h-8 rounded-lg border border-nv-200 text-xs font-semibold text-ink cursor-pointer">
                    {isBn ? "Daabi" : "No"}
                  </button>
                  <button
                    onClick={() => {
                      deleteFarmCrop(crop.id);
                      closeAll();
                    }}
                    className="px-3 h-8 rounded-lg bg-ink text-white text-xs font-semibold cursor-pointer"
                  >
                    {isBn ? "Yi" : "Delete"}
                  </button>
                </div>
              ) : (
                <button onClick={() => setConfirmDelete(true)} className="text-xs font-semibold text-ink/50 hover:text-ink flex items-center gap-1.5 cursor-pointer">
                  <Trash2 size={13} /> {isBn ? "Yi" : "Delete"}
                </button>
              )}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Add cost */}
      <BottomSheet
        open={!!crop && sheet === "cost"}
        onClose={() => setSheet("none")}
        title={isBn ? "Ka" : "Add cost"}
        subtitle={crop?.crop}
        footer={
          <button
            onClick={() => {
              if (!crop) return;
              const ct = COST_TYPES.find(c => c.en === costType)!;
              addFarmCost(crop.id, { label: isBn ? ct.bn : ct.en, amount: Number(amount) || 0, paidFrom });
              setSheet("none");
            }}
            disabled={!(Number(amount) > 0)}
            className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isBn ? "Kora" : "Save"}
          </button>
        }
      >
        <div className="space-y-3.5">
          <div className="flex flex-wrap gap-2">
            {COST_TYPES.map(c => (
              <button key={c.en} onClick={() => setCostType(c.en)} className={chip(costType === c.en)}>
                {isBn ? c.bn : c.en}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>{isBn ? "Sika (₵)" : "Amount (₵)"}</label>
              <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className={field} placeholder="0" />
            </div>
            <div>
              <label className={label}>{isBn ? "Firi" : "Paid from"}</label>
              <select value={paidFrom} onChange={e => setPaidFrom(e.target.value)} className={`${field} cursor-pointer`}>
                {accounts.map(a => (
                  <option key={a.id} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Harvest */}
      <BottomSheet
        open={!!crop && sheet === "harvest"}
        onClose={() => setSheet("none")}
        title={isBn ? "Twaeɛ" : "Add harvest"}
        subtitle={crop?.crop}
        footer={
          <button
            onClick={() => {
              if (!crop) return;
              addFarmHarvest(crop.id, Number(qty) || 0);
              setSheet("none");
            }}
            disabled={!(Number(qty) > 0)}
            className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isBn ? "Kora" : "Save"}
          </button>
        }
      >
        <label className={label}>
          {isBn ? "Dodoɔ" : "How many"} ({crop?.unit})
        </label>
        <input type="number" inputMode="decimal" autoFocus value={qty} onChange={e => setQty(e.target.value)} className={field} placeholder="0" />
      </BottomSheet>

      {/* Sell */}
      <BottomSheet
        open={!!crop && sheet === "sell"}
        onClose={() => setSheet("none")}
        title={isBn ? "Tɔn" : "Sell harvest"}
        subtitle={crop && t ? `${isBn ? "Aka" : "Left"} ${tNum(t.left)} ${crop.unit}` : ""}
        footer={
          <button
            onClick={() => {
              if (!crop) return;
              sellFarmHarvest(crop.id, {
                qty: Number(qty) || 0,
                amount: Number(amount) || 0,
                buyer: buyer.trim() || undefined,
                buyerPhone: buyerPhone.trim() || undefined,
                paymentMethod: payMethod,
              });
              setSheet("none");
            }}
            disabled={!(Number(qty) > 0) || !(Number(amount) > 0) || (payMethod === "due" && !buyer.trim())}
            className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isBn ? "Kora" : "Save sale"}
          </button>
        }
      >
        {crop && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>
                  {isBn ? "Dodoɔ" : "How many"} ({crop.unit})
                </label>
                <input type="number" inputMode="decimal" value={qty} onChange={e => setQty(e.target.value)} className={field} placeholder="0" />
              </div>
              <div>
                <label className={label}>{isBn ? "Sika nyinaa (₵)" : "Total (₵)"}</label>
                <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className={field} placeholder="0" />
              </div>
            </div>
            {Number(qty) > 0 && Number(amount) > 0 && (
              <div className="text-sm text-ink">
                {isBn ? "Biara" : `Per ${unitOne(crop.unit)}`} <span className="num font-bold">{formatTaka(Math.round((Number(amount) / Number(qty)) * 100) / 100)}</span>
                {t && t.costPerUnit > 0 && (
                  <span className={Number(amount) / Number(qty) >= t.costPerUnit ? "text-em-700 font-semibold" : "font-semibold"}>
                    {" · "}
                    {Number(amount) / Number(qty) >= t.costPerUnit ? (isBn ? "Mfasoɔ wom" : "Above cost") : isBn ? "Ase sen ka" : "Below cost"}
                  </span>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>{isBn ? "Otɔfoɔ" : "Buyer"}</label>
                <input value={buyer} onChange={e => setBuyer(e.target.value)} className={field} placeholder={isBn ? "Din" : "Name"} />
              </div>
              <div>
                <label className={label}>{isBn ? "Fon" : "Phone"}</label>
                <input type="tel" inputMode="tel" value={buyerPhone} onChange={e => setBuyerPhone(e.target.value)} className={field} placeholder="024…" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {PAY_METHODS.map(m => (
                <button key={m.id} onClick={() => setPayMethod(m.id)} className={chip(payMethod === m.id)}>
                  {isBn ? m.bn : m.en}
                </button>
              ))}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* New crop */}
      <BottomSheet
        open={sheet === "new"}
        onClose={() => setSheet("none")}
        title={isBn ? "Nnɔbae foforɔ" : "New crop"}
        footer={
          <button
            onClick={saveCrop}
            disabled={!cropName.trim()}
            className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isBn ? "Kora" : "Save crop"}
          </button>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className={label}>{isBn ? "Nnɔbae" : "Crop"}</label>
            <input value={cropName} onChange={e => setCropName(e.target.value)} className={field} placeholder={isBn ? "Aburo" : "Maize"} />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {CROPS.map(c => (
                <button key={c} onClick={() => setCropName(c)} className={`px-2.5 h-8 rounded-lg border text-xs font-semibold cursor-pointer ${cropName === c ? "border-em-600 bg-em-50 text-ink" : "border-nv-200 text-ink"}`}>
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={label}>{isBn ? "Bere" : "Season"}</label>
            <div className="grid grid-cols-2 gap-2">
              {(["Major", "Minor"] as const).map(s => (
                <button key={s} onClick={() => setSeason(s)} className={chip(season === s)}>
                  {s} {year}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={label}>{isBn ? "Ɛkan no wɔ" : "Counted in"}</label>
            <div className="flex flex-wrap gap-2">
              {UNITS.map(u => (
                <button key={u} onClick={() => setUnit(u)} className={chip(unit === u)}>
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={label}>{isBn ? "Afuo (sɛ wopɛ)" : "Field (optional)"}</label>
            <input value={fieldName} onChange={e => setFieldName(e.target.value)} className={field} placeholder={isBn ? "Afuo a ɛwɔ akyi" : "Back field, 2 acres"} />
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
