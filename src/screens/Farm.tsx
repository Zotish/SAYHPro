import { useMemo, useState } from "react";
import { useApp, FarmCrop, Sale } from "../context/AppContext";
import { useKept } from "../context/Trail";
import EditDelete from "../components/EditDelete";
import PlainPage, { BarRow, ListRow, Seg, Split, plain } from "../components/PlainPage";
import PlainSheet, { AmountInput, Ends, Field, HeroField, Icons, MainButton, Part, PersonLine, Row, Stack, Words, canType, mainButton, type Need } from "../components/SheetKit";
import CROPS from "../components/cropIcons";
import useAccountPick from "../components/useAccountPick";
import { idTime } from "../utils/ids";
import { phoneFits } from "../utils/phoneCheck";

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

/** A cost in the language of today, whichever it was written in. */
const costName = (label: string, isBn: boolean) => {
  const known = COST_TYPES.find(c => c.en === label || c.bn === label);
  return known ? (isBn ? known.bn : known.en) : label;
};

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
  const { farmCrops, updateFarmCrop, deleteFarmCrop, formatTaka, tNum } = useApp();
  const isBn = lang === "bn";

  const [tab, setTab] = useKept<"active" | "closed">("farm.tab", "active");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"none" | "new" | "cost" | "harvest" | "sell">("none");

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

  const closeAll = () => {
    setOpenId(null);
    setSheet("none");
  };

  // Recent activity on one crop, newest first (ids carry the time)
  const activity = crop
    ? [
        ...crop.costs.map(x => ({ id: x.id, t: idTime(x.id), text: costName(x.label, isBn), value: `−${formatTaka(x.amount)}`, green: false })),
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

  const add = (look: string) => (
    <button onClick={() => setSheet("new")} className={look}>
      {isBn ? "Nnɔbae foforɔ" : "New crop"}
    </button>
  );

  return (
    <PlainPage bar={add(plain.headMain)}>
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

      <Split
        side={
          <>
            {/* This season: profit, and what it is made of */}
            <div className="flex items-baseline justify-between gap-3">
              <span className={plain.label}>{isBn ? "Mfasoɔ" : "Profit"}</span>
              <span className={plain.mid}>{formatTaka(Math.round(sum.sold - sum.spent)).replace("-", "−")}</span>
            </div>
            <div className="flex flex-col gap-3.5">
              <BarRow label={<span className="text-ink/55">{isBn ? "Tɔn" : "Sold"}</span>} value={formatTaka(Math.round(sum.sold))} share={(sum.sold / flowMax) * 100} />
              <BarRow label={<span className="text-ink/55">{isBn ? "Ka" : "Spent"}</span>} value={formatTaka(Math.round(sum.spent))} share={(sum.spent / flowMax) * 100} light />
            </div>
          </>
        }
      >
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

        {add(`${plain.btn} lg:hidden!`)}
      </Split>

      {/* Crop details */}
      {crop && t && sheet === "none" ? (
        <PlainSheet
          isBn={isBn}
          onClose={closeAll}
          title={crop.crop}
          footer={
            crop.closed ? null : (
              <div className="grid grid-cols-3 gap-2">
                <button onClick={() => setSheet("cost")} className={`${plain.side} px-2!`}>
                  {isBn ? "Ka" : "Add cost"}
                </button>
                <button onClick={() => setSheet("harvest")} className={`${plain.side} px-2!`}>
                  {isBn ? "Twaeɛ" : "Harvest"}
                </button>
                <button onClick={() => setSheet("sell")} className={mainButton}>
                  {isBn ? "Tɔn" : "Sell"}
                </button>
              </div>
            )
          }
        >
          <Row label={isBn ? "Ka" : "Spent"}>{formatTaka(Math.round(t.spent))}</Row>
          <Row label={isBn ? "Twaeɛ" : "Harvested"}>
            {tNum(t.harvested)} {crop.unit}
          </Row>
          <Row label={isBn ? "Tɔn" : "Sold"}>
            {tNum(t.soldQty)} {crop.unit} · {formatTaka(Math.round(t.soldAmount))}
          </Row>
          <Row label={isBn ? "Aka" : "Left"}>
            {tNum(t.left)} {crop.unit}
          </Row>
          {t.harvested > 0 ? (
            <Row label={`${isBn ? "Ka" : "Cost per"} ${unitOne(crop.unit)}`}>{formatTaka(Math.round(t.costPerUnit * 100) / 100)}</Row>
          ) : null}
          {t.harvested > 0 && t.costPerUnit > 0 ? (
            <Row label={isBn ? "Tɔn boro" : "Sell above"}>
              {formatTaka(Math.ceil(t.costPerUnit * 2) / 2)} {isBn ? "biara" : `a ${unitOne(crop.unit)}`}
            </Row>
          ) : null}
          <Row label={isBn ? "Mfasoɔ" : "Profit"}>
            <span className={`font-medium ${t.profit >= 0 ? "text-em-700" : ""}`}>{formatTaka(Math.round(t.profit)).replace("-", "−")}</span>
          </Row>

          {activity.length > 0 ? (
            <>
              <Part>{isBn ? "Nea asi" : "Recent"}</Part>
              {activity.slice(0, 8).map(a => (
                <ListRow key={a.id} tight name={a.text} value={<span className={a.green ? "text-em-700" : ""}>{a.value}</span>} />
              ))}
            </>
          ) : null}

          <div className="pt-2">
            <EditDelete
              isBn={isBn}
              what="crop"
              whatBn="nnɔbae"
              edit={crop.closed ? (isBn ? "Bue bio" : "Reopen") : isBn ? "Bere no awie" : "Close season"}
              onEdit={() => updateFarmCrop(crop.id, { closed: !crop.closed })}
              onDelete={() => {
                deleteFarmCrop(crop.id);
                closeAll();
              }}
            />
          </div>
        </PlainSheet>
      ) : null}

      {crop && sheet === "cost" ? <CropCostSheet crop={crop} isBn={isBn} onClose={() => setSheet("none")} /> : null}
      {crop && sheet === "harvest" ? <HarvestSheet crop={crop} isBn={isBn} onClose={() => setSheet("none")} /> : null}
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

/** Money spent on a crop: for what, how much, and from which account. */
function CropCostSheet({ crop, isBn, onClose }: { crop: FarmCrop; isBn: boolean; onClose: () => void }) {
  const { addFarmCost, askIfShort, accounts } = useApp();
  const [kind, setKind] = useState(COST_TYPES[0].en);
  const [amount, setAmount] = useState("");
  const from = useAccountPick(isBn ? "Firi" : "Paid from");
  const spent = Number(amount) || 0;

  const save = () => {
    const paidFrom = accounts.find(a => a.id === from.accountId)?.name || "Cash";
    askIfShort(paidFrom, spent, () => {
      addFarmCost(crop.id, { label: costName(kind, isBn), amount: spent, paidFrom });
      onClose();
    });
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      depth={2}
      title={isBn ? "Ka" : "Add cost"}
      footer={
        <MainButton isBn={isBn} onClick={save} need={spent <= 0 && (isBn ? "Sika dodoɔ" : "Amount")}>
          {isBn ? "Kora" : "Save"}
        </MainButton>
      }
      list={from.list}
      onPickClose={from.close}
    >
      <HeroField label={isBn ? "Sika dodoɔ" : "Amount"} value={amount} onChange={setAmount} autoFocus={canType()} />
      <div className="flex flex-wrap gap-2 py-3">
        {COST_TYPES.map(c => (
          <button
            key={c.en}
            type="button"
            aria-pressed={kind === c.en}
            onClick={() => setKind(c.en)}
            className={`h-9 px-3.5 rounded-full border text-sm cursor-pointer ${kind === c.en ? "border-ink text-ink font-medium" : "border-nv-200 text-ink/70"}`}
          >
            {isBn ? c.bn : c.en}
          </button>
        ))}
      </div>
      {from.accountLine(true)}
    </PlainSheet>
  );
}

/** What came out of the field. */
function HarvestSheet({ crop, isBn, onClose }: { crop: FarmCrop; isBn: boolean; onClose: () => void }) {
  const { addFarmHarvest } = useApp();
  const [qty, setQty] = useState("");
  const label = `${isBn ? "Dodoɔ" : "How many"} (${crop.unit})`;
  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      depth={2}
      title={isBn ? "Twaeɛ" : "Add harvest"}
      footer={
        <MainButton
          isBn={isBn}
          onClick={() => {
            addFarmHarvest(crop.id, Number(qty) || 0);
            onClose();
          }}
          need={!(Number(qty) > 0) && { say: isBn ? "Kyerɛw dodoɔ" : "Enter how many", at: label }}
        >
          {isBn ? "Kora" : "Save"}
        </MainButton>
      }
    >
      <HeroField label={label} value={qty} onChange={setQty} unit="" decimals={1} autoFocus />
    </PlainSheet>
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
        <MainButton isBn={isBn} onClick={save} need={!name && { say: isBn ? "Paw nnɔbae" : "Choose a crop" }}>
          {isBn ? "Kora" : "Save crop"}
        </MainButton>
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
  const many = `${isBn ? "Dodoɔ" : "How many"} ${crop.unit}`;
  const need: Need =
    total <= 0 ? (isBn ? "Sika nyinaa" : "Total")
    : sold <= 0 ? { say: isBn ? "Kyerɛw dodoɔ" : "Enter how many", at: many }
    // Nothing is sold that was not harvested
    : sold > left ? { say: isBn ? `Aka ${tNum(left)}` : `Only ${tNum(left)} left`, at: many }
    : method === "due" && !buyer.trim() && (isBn ? "Otɔfoɔ" : "Buyer");

  const save = () => {
    if (need || !phoneFits(phone, isBn, true)) return;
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
        <MainButton isBn={isBn} onClick={save} need={need}>
          {isBn ? "Kora" : "Save sale"}
          {total > 0 ? ` · ${formatTaka(total)}` : ""}
        </MainButton>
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
              <AmountInput value={qty} onChange={setQty} unit="" decimals={1} name={many} />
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
