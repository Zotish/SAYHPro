import { useMemo, useState } from "react";
import { Plus, Sprout, Trash2 } from "lucide-react";
import { useApp, FarmCrop, Sale } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { BarRow, Seg, plain } from "../components/PlainPage";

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

  // Sold and Spent are drawn against the larger of the two
  const flowMax = Math.max(1, sum.sold, sum.spent);

  return (
    <PlainPage>
      <Seg
        items={(
          [
            { id: "active", en: "This season", bn: "Bere yi", n: active.length },
            { id: "closed", en: "Closed", bn: "Awie", n: closed.length },
          ] as const
        ).map(x => ({
          id: x.id,
          label: (
            <>
              {isBn ? x.bn : x.en} <span className="num">{tNum(x.n)}</span>
            </>
          ),
        }))}
        value={tab}
        onChange={setTab}
      />

      {/* This season: profit, and what it is made of */}
      <div className="flex items-baseline justify-between gap-3">
        <span className={plain.label}>{isBn ? "Mfasoɔ" : "Profit"}</span>
        <span className={plain.mid}>{formatTaka(Math.round(sum.sold - sum.spent)).replace("-", "−")}</span>
      </div>
      <div className="flex flex-col gap-3.5">
        <BarRow label={<span className="text-ink/55">{isBn ? "Tɔn" : "Sold"}</span>} value={formatTaka(Math.round(sum.sold))} share={(sum.sold / flowMax) * 100} />
        <BarRow label={<span className="text-ink/55">{isBn ? "Ka" : "Spent"}</span>} value={formatTaka(Math.round(sum.spent))} share={(sum.spent / flowMax) * 100} light />
      </div>

      <div className={plain.section}>
        <span>{isBn ? "Nnɔbae" : "Crops"}</span>
        <span className="num">{tNum(shown.length)}</span>
      </div>
      {shown.length === 0 ? (
        <p className="py-7 text-center text-[13px] text-ink/55">
          {farmCrops.length === 0 ? (isBn ? "Nnɔbae biara nni hɔ" : "No crops yet") : isBn ? "Biribiara nni ha" : "Nothing here"}
        </p>
      ) : (
        <div className={`${plain.list} -mt-2.5`}>
          {shown.map(c => {
            const ct = totals(c);
            return (
              <button key={c.id} onClick={() => setOpenId(c.id)} className={`${plain.row} cursor-pointer`}>
                <span className="min-w-0">
                  <span className="block truncate">{c.crop}</span>
                  <span className={`block truncate ${plain.sub}`}>{[c.season, c.field].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="text-right flex-shrink-0 text-[13px] text-ink/55">
                  <span className="block">
                    {isBn ? "Mfasoɔ" : "Profit"}{" "}
                    <span className={`num text-[15px] font-medium ${ct.profit >= 0 ? "text-em-700" : "text-ink"}`}>{formatTaka(Math.round(ct.profit)).replace("-", "−")}</span>
                  </span>
                  <span className="block mt-0.5">
                    {isBn ? "Aka" : "Left"} <span className="num font-medium text-ink">{tNum(ct.left)}</span> {c.unit}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <button onClick={() => setSheet("new")} className={plain.btn}>
        {isBn ? "Nnɔbae foforɔ" : "New crop"}
      </button>

      {/* Crop details */}
      <BottomSheet
        open={!!crop && sheet === "none"}
        onClose={closeAll}
        title={crop?.crop || ""}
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
    </PlainPage>
  );
}
