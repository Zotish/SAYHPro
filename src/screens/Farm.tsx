import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { useApp, FarmCrop, Sale } from "../context/AppContext";
import { useKept } from "../context/Trail";
import BottomSheet from "../components/BottomSheet";
import PlainPage, { BarRow, Seg, plain } from "../components/PlainPage";
import PlainSheet, { AmountInput, Ends, Field, HeroField, Icons, PersonLine, Row, Stack, Words, canType, mainButton } from "../components/SheetKit";
import CROPS from "../components/cropIcons";
import { idTime } from "../utils/ids";

interface FarmProps {
  lang: "en" | "bn";
}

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

/** One of them: "bags" → "bag", "boxes" → "box". */
const unitOne = (u: string) => u.replace(/(ch|x)es$/, "$1").replace(/s$/, "");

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
  const { farmCrops, updateFarmCrop, addFarmCost, askIfShort, addFarmHarvest, deleteFarmCrop, accounts, formatTaka, tNum } = useApp();
  const isBn = lang === "bn";

  const [tab, setTab] = useKept<"active" | "closed">("farm.tab", "active");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"none" | "new" | "cost" | "harvest" | "sell">("none");
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Entries
  const [costType, setCostType] = useState(COST_TYPES[0].en);
  const [amount, setAmount] = useState("");
  const [qty, setQty] = useState("");
  const [paidFrom, setPaidFrom] = useState(accounts[0]?.name || "Cash");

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

  const openEntry = (s: "cost" | "harvest" | "sell") => {
    setAmount("");
    setQty("");
    setSheet(s);
  };
  const closeAll = () => {
    setOpenId(null);
    setSheet("none");
    setConfirmDelete(false);
  };

  // Recent activity on one crop, newest first (ids carry the time)
  const activity = crop
    ? [
        ...crop.costs.map(x => ({ id: x.id, t: idTime(x.id), text: x.label, value: `−${formatTaka(x.amount)}`, green: false })),
        ...crop.harvests.map(x => ({ id: x.id, t: idTime(x.id), text: isBn ? "Twaeɛ" : "Harvest", value: `+${tNum(x.qty)} ${crop.unit}`, green: false })),
        ...crop.sold.map(x => ({
          id: x.id,
          t: idTime(x.id),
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
        depth={2}
        title={isBn ? "Ka" : "Add cost"}
        footer={
          <button
            onClick={() => {
              if (!crop) return;
              const ct = COST_TYPES.find(c => c.en === costType)!;
              askIfShort(paidFrom, Number(amount) || 0, () => {
                addFarmCost(crop.id, { label: isBn ? ct.bn : ct.en, amount: Number(amount) || 0, paidFrom });
                setSheet("none");
              });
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
        depth={2}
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

      {crop && t && sheet === "sell" && <SellHarvestSheet crop={crop} left={t.left} costPerUnit={t.costPerUnit} isBn={isBn} onClose={() => setSheet("none")} />}
      {sheet === "new" && (
        <NewCropSheet
          isBn={isBn}
          onClose={() => setSheet("none")}
          onSaved={id => {
            setSheet("none");
            setTab("active");
            setOpenId(id);
          }}
        />
      )}
    </PlainPage>
  );
}

/** A crop for the season: tap its picture, or type one that is not there. */
function NewCropSheet({ isBn, onClose, onSaved }: { isBn: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const { addFarmCrop } = useApp();
  const year = new Date().getFullYear();
  const [picked, setPicked] = useState("");
  const [other, setOther] = useState("");
  const [season, setSeason] = useState<"Major" | "Minor">("Major");
  const [unit, setUnit] = useState(UNITS[0]);
  const [land, setLand] = useState("");
  const [picking, setPicking] = useState(false);

  const name = other.trim() || picked;
  const inCapitals = (u: string) => (u === "kg" ? u : u[0].toUpperCase() + u.slice(1));

  const save = () => {
    if (!name) return;
    onSaved(addFarmCrop({ crop: name, season: `${season} season ${year}`, field: land.trim() || undefined, unit }).id);
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Nnɔbae foforɔ" : "New crop"}
      footer={
        <button onClick={save} disabled={!name} className={mainButton}>
          {isBn ? "Kora" : "Save crop"}
        </button>
      }
      list={
        picking
          ? {
              title: isBn ? "Ɛkan no wɔ" : "Counted in",
              value: unit,
              items: UNITS.map(u => ({ id: u, label: inCapitals(u) })),
              onPick: u => {
                setUnit(u);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      <Icons
        columns={5}
        items={CROPS}
        value={other.trim() ? undefined : picked}
        onPick={id => {
          setPicked(id);
          setOther("");
        }}
      />
      <Field label={isBn ? "Foforɔ" : "Other crop"} value={other} onChange={setOther} placeholder="Okra" />
      <Words
        value={season}
        onChange={setSeason}
        items={[
          { id: "Major", label: `Major ${year}` },
          { id: "Minor", label: `Minor ${year}` },
        ]}
      />
      <Row label={isBn ? "Ɛkan no wɔ" : "Counted in"} onClick={() => setPicking(true)}>
        {inCapitals(unit)}
      </Row>
      <Field label={isBn ? "Afuo" : "Field"} value={land} onChange={setLand} placeholder={isBn ? "Afuo a ɛwɔ akyi" : "Back field, 2 acres"} end />
    </PlainSheet>
  );
}

/** The most squares drawn. With more bags than this, each square stands for several. */
const MOST_SQUARES = 40;

/** Harvest sold, with every bag drawn: tap the last one that goes. */
function SellHarvestSheet({ crop, left, costPerUnit, isBn, onClose }: { crop: FarmCrop; left: number; costPerUnit: number; isBn: boolean; onClose: () => void }) {
  const { sellFarmHarvest, formatTaka, tNum } = useApp();
  const [qty, setQty] = useState("");
  const [amount, setAmount] = useState("");
  const [buyer, setBuyer] = useState("");
  const [phone, setPhone] = useState("");
  const [method, setMethod] = useState<Sale["paymentMethod"]>("cash");

  const sold = Number(qty) || 0;
  const total = Number(amount) || 0;
  const one = unitOne(crop.unit);
  const each = Math.ceil(left / MOST_SQUARES) || 1;
  const squares = Math.ceil(left / each);
  const price = sold > 0 && total > 0 ? Math.round((total / sold) * 100) / 100 : 0;
  const cost = Math.round(costPerUnit * 100) / 100;
  const gain = Math.round((price - cost) * 100) / 100;
  const ready = sold > 0 && total > 0 && (method !== "due" || !!buyer.trim());

  const save = () => {
    if (!ready) return;
    sellFarmHarvest(crop.id, { qty: sold, amount: total, buyer: buyer.trim() || undefined, buyerPhone: phone.trim() || undefined, paymentMethod: method });
    onClose();
  };
  /** Tapping the last chosen square again gives it back. */
  const tapSquare = (n: number) => {
    const upTo = Math.min(left, n * each);
    setQty(String(sold === upTo ? (n - 1) * each : upTo).replace(/^0$/, ""));
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      depth={2}
      title={isBn ? `Tɔn ${crop.crop}` : `Sell ${crop.crop.toLowerCase()}`}
      footer={
        <button onClick={save} disabled={!ready} className={mainButton}>
          {isBn ? "Kora" : "Save sale"}
          {total > 0 ? ` · ${formatTaka(total)}` : ""}
        </button>
      }
    >
      <HeroField label={isBn ? "Sika nyinaa" : "Total"} value={amount} onChange={setAmount} autoFocus={canType()} className="mb-3" />
      {squares > 0 ? (
        <div className="grid grid-cols-10 gap-1.5">
          {Array.from({ length: squares }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`${tNum(Math.min(left, (i + 1) * each))} ${crop.unit}`}
              onClick={() => tapSquare(i + 1)}
              className={`h-6 rounded-[5px] cursor-pointer ${i * each < sold ? "bg-em-700" : "bg-em-200"}`}
            />
          ))}
        </div>
      ) : null}
      <Ends
        left={
          <label className="inline-flex items-baseline gap-1 cursor-text">
            {isBn ? "Tɔn" : "Selling"}
            <span className="border-b border-nv-300 focus-within:border-em-700">
              <AmountInput value={qty} onChange={setQty} unit="" decimals={1} name={`${isBn ? "Dodoɔ" : "How many"} ${crop.unit}`} />
            </span>
            {crop.unit}
          </label>
        }
        right={sold > left ? (isBn ? `Aka ${tNum(left)}` : `Only ${tNum(left)} left`) : isBn ? `Aka ${tNum(left - sold)}` : `${tNum(left - sold)} left`}
      />
      <div className="h-2.5" />
      {price > 0 && cost > 0 ? (
        <>
          <Stack
            height={9}
            parts={[
              { value: Math.min(cost, price), tone: "grey" },
              { value: Math.max(0, gain), tone: "dark" },
            ]}
          />
          <Ends
            left={isBn ? `Ka ${formatTaka(cost)}` : `Cost ${formatTaka(cost)} a ${one}`}
            right={gain >= 0 ? `${isBn ? "Mfasoɔ" : "Profit"} ${formatTaka(gain)}` : <span className="text-ink">{`${isBn ? "Ase sen ka" : "Below cost by"} ${formatTaka(-gain)}`}</span>}
          />
        </>
      ) : price > 0 ? (
        <Ends left={isBn ? "Biara" : `A ${one}`} right={formatTaka(price)} />
      ) : null}
      <div className="h-1.5" />
      <PersonLine
        name={buyer}
        phone={phone}
        onName={setBuyer}
        onPhone={setPhone}
        namePlaceholder={isBn ? "Otɔfoɔ" : "Buyer"}
        phonePlaceholder={isBn ? "Fon" : "Phone"}
      />
      <Words value={method} onChange={setMethod} items={PAY_METHODS.map(m => ({ id: m.id, label: isBn ? m.bn : m.en }))} />
    </PlainSheet>
  );
}
