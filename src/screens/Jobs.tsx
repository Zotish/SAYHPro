import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, MessageCircle, Phone, Trash2 } from "lucide-react";
import { useApp, Job, JobStatus, Sale } from "../context/AppContext";
import { useKept } from "../context/Trail";
import BottomSheet from "../components/BottomSheet";
import { WEEKDAYS, dayStart, daysInRange, shortDay } from "../components/DateRangeCalendar";
import PlainPage, { UTabs, plain } from "../components/PlainPage";
import PlainSheet, { BigField, Field, LongField, NumberPad, PadAmount, PersonLine, Question, Row, Steps, Words, canType, mainButton, rawAmount } from "../components/SheetKit";
import { todayInputValue, parseDateInput, startOfDay } from "../utils/erpCalculations";
import { toWhatsAppNumber } from "../utils/receiptPdf";

interface JobsProps {
  lang: "en" | "bn";
}

const STEPS: Array<{ id: JobStatus; en: string; bn: string }> = [
  { id: "waiting", en: "Waiting", bn: "Ɛretwɛn" },
  { id: "working", en: "Working", bn: "Ɛreyɛ" },
  { id: "ready", en: "Ready", bn: "Ayɛ krado" },
  { id: "collected", en: "Collected", bn: "Wɔafa" },
];

const PAY_METHODS: Array<{ id: Sale["paymentMethod"]; en: string; bn: string }> = [
  { id: "cash", en: "Cash", bn: "Sika" },
  { id: "bkash", en: "MoMo", bn: "MoMo" },
];

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";
const DAY = 86_400_000;

const owes = (j: Job) => Math.max(0, j.price - j.paid);

/**
 * Job orders for tailors, carpenters, mechanics and other artisans: what to
 * make, for whom, by when, the deposit taken and what is still owed.
 */
export default function Jobs({ lang }: JobsProps) {
  const { jobs, updateJob, addJobPayment, deleteJob, formatTaka, tNum, settings } = useApp();
  const isBn = lang === "bn";

  const [tab, setTab] = useKept<"open" | "ready" | "done">("jobs.tab", "open");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"none" | "new" | "pay" | "handover">("none");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [payAmount, setPayAmount] = useState("");

  const today = startOfDay(new Date()).getTime();
  const dueTime = (j: Job) => parseDateInput(j.dueDate).getTime();
  const isLate = (j: Job) => (j.status === "waiting" || j.status === "working") && dueTime(j) < today;

  const open = jobs.filter(j => j.status === "waiting" || j.status === "working");
  const ready = jobs.filter(j => j.status === "ready");
  const done = jobs.filter(j => j.status === "collected");
  const toCollect = [...open, ...ready].reduce((s, j) => s + owes(j), 0);
  const late = open.filter(isLate).length;

  const shown = useMemo(() => {
    const list = tab === "open" ? open : tab === "ready" ? ready : done;
    return [...list].sort((a, b) =>
      tab === "done" ? b.createdAt.localeCompare(a.createdAt) : dueTime(a) - dueTime(b)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs, tab]);

  const job = jobs.find(j => j.id === openId) || null;

  const dueText = (j: Job) => {
    if (j.status === "collected") return isBn ? "Wɔafa" : "Collected";
    const days = Math.round((dueTime(j) - today) / DAY);
    if (j.status === "ready") return isBn ? "Ayɛ krado" : "Ready";
    if (days < 0) return isBn ? `Atwam nna ${tNum(-days)}` : `Late ${tNum(-days)} ${-days === 1 ? "day" : "days"}`;
    if (days === 0) return isBn ? "Ɛnnɛ" : "Due today";
    if (days === 1) return isBn ? "Ɔkyena" : "Due tomorrow";
    return `${isBn ? "Da" : "Due"} ${parseDateInput(j.dueDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  };

  const nextStep: Partial<Record<JobStatus, { to: JobStatus; en: string; bn: string }>> = {
    waiting: { to: "working", en: "Start work", bn: "Fi ase" },
    working: { to: "ready", en: "Mark ready", bn: "Ayɛ krado" },
  };

  const readyMessage = (j: Job) =>
    `Hello ${j.customer}, your ${j.title} is ready at ${settings.shopName}.` +
    (owes(j) > 0 ? ` Balance to pay: ${formatTaka(owes(j))}.` : "") +
    " Thank you!";

  const closeAll = () => {
    setOpenId(null);
    setSheet("none");
    setConfirmDelete(false);
  };

  return (
    <PlainPage>
      {/* Summary */}
      <div>
        <div className={plain.label}>{isBn ? "Sika a ɛsɛ sɛ wogye" : "To collect"}</div>
        <div className={plain.big}>{formatTaka(Math.round(toCollect))}</div>
      </div>
      <div className={plain.list}>
        {[
          { l: isBn ? "Ayɛ krado" : "Ready", v: ready.length },
          { l: isBn ? "Adwuma" : "Open jobs", v: open.length },
          { l: isBn ? "Atwam" : "Late", v: late },
        ].map(r => (
          <div key={r.l} className={plain.row}>
            <span className="text-ink/55">{r.l}</span>
            <span className="num font-medium">{tNum(r.v)}</span>
          </div>
        ))}
      </div>

      <UTabs
        items={(
          [
            { id: "open", en: "Open", bn: "Ɛreyɛ", n: open.length },
            { id: "ready", en: "Ready", bn: "Krado", n: ready.length },
            { id: "done", en: "Done", bn: "Awie", n: done.length },
          ] as const
        ).map(t => ({
          id: t.id,
          label: (
            <>
              {isBn ? t.bn : t.en} <span className="num">{tNum(t.n)}</span>
            </>
          ),
        }))}
        value={tab}
        onChange={setTab}
      />

      {shown.length === 0 ? (
        <p className="py-7 text-center text-[13px] text-ink/55">
          {jobs.length === 0 ? (isBn ? "Adwuma biara nni hɔ" : "No jobs yet") : isBn ? "Biribiara nni ha" : "Nothing here"}
        </p>
      ) : (
        <div className={plain.list}>
          {shown.map(j => (
            <button key={j.id} onClick={() => setOpenId(j.id)} className={`${plain.row} cursor-pointer`}>
              <span className="min-w-0">
                <span className="block truncate">{j.title}</span>
                <span className={`block truncate ${plain.sub}`}>
                  {j.customer} · <span className={isLate(j) ? "font-medium text-ink" : ""}>{dueText(j)}</span>
                </span>
              </span>
              <span className="text-right flex-shrink-0">
                <span className="block num font-medium">{formatTaka(j.price)}</span>
                {owes(j) > 0 ? (
                  <span className="block text-[13px] text-ink/55 mt-0.5">
                    {isBn ? "Aka" : "Owes"} <span className="num font-medium text-ink">{formatTaka(owes(j))}</span>
                  </span>
                ) : (
                  <span className="block text-[13px] font-medium text-em-700 mt-0.5">{isBn ? "Wɔatua" : "Paid"}</span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}

      <button onClick={() => setSheet("new")} className={plain.btn}>
        {isBn ? "Adwuma foforɔ" : "New job"}
      </button>

      {/* Job details */}
      <BottomSheet
        open={!!job && sheet === "none"}
        onClose={closeAll}
        title={job?.title || ""}
        footer={
          job && job.status !== "collected" ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setPayAmount("");
                  setSheet("pay");
                }}
                disabled={owes(job) <= 0}
                className="h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-bold text-ink cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isBn ? "Gye sika" : "Add payment"}
              </button>
              {job.status === "ready" ? (
                <button
                  onClick={() => setSheet("handover")}
                  className="h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer"
                >
                  {isBn ? "De ma no" : "Hand over"}
                </button>
              ) : (
                <button
                  onClick={() => updateJob(job.id, { status: nextStep[job.status]!.to })}
                  className="h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer"
                >
                  {isBn ? nextStep[job.status]!.bn : nextStep[job.status]!.en}
                </button>
              )}
            </div>
          ) : null
        }
      >
        {job && (
          <div className="space-y-4">
            {/* Status */}
            <div className="grid grid-cols-4 gap-1">
              {STEPS.map((st, i) => {
                const reached = STEPS.findIndex(x => x.id === job.status) >= i;
                return (
                  <div key={st.id} className="space-y-1.5">
                    <div className={`h-1.5 rounded-full ${reached ? "bg-em-600" : "bg-nv-200"}`} />
                    <div className={`text-[11px] text-center ${job.status === st.id ? "font-bold text-ink" : "text-ink/50"}`}>{isBn ? st.bn : st.en}</div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-nv-200 divide-y divide-nv-100">
              {[
                { l: isBn ? "Boɔ" : "Price", v: formatTaka(job.price) },
                { l: isBn ? "Wɔatua" : "Paid", v: formatTaka(job.paid) },
                { l: isBn ? "Aka" : "Owes", v: formatTaka(owes(job)), strong: true },
                { l: isBn ? "Nneɛma ka" : "Material", v: formatTaka(job.materialCost) },
                { l: isBn ? "Mfasoɔ" : "Profit", v: formatTaka(job.price - job.materialCost), green: true },
                { l: isBn ? "Da" : "Ready by", v: parseDateInput(job.dueDate).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) },
              ].map(r => (
                <div key={r.l} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm">
                  <span className="text-ink/60">{r.l}</span>
                  <span className={`num font-bold ${r.green ? "text-em-700" : "text-ink"}`}>{r.v}</span>
                </div>
              ))}
            </div>

            {job.notes && (
              <div>
                <div className={label}>{isBn ? "Nsɛm" : "Notes"}</div>
                <div className="text-sm text-ink whitespace-pre-wrap bg-nv-50 border border-nv-200 rounded-xl p-3">{job.notes}</div>
              </div>
            )}

            {job.phone && (
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`https://wa.me/${toWhatsAppNumber(job.phone)}?text=${encodeURIComponent(readyMessage(job))}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-10 rounded-xl border border-nv-200 text-sm font-semibold text-ink flex items-center justify-center gap-2 hover:bg-nv-50"
                >
                  <MessageCircle size={15} /> {job.status === "ready" ? (isBn ? "Ka kyerɛ no" : "Tell it's ready") : "WhatsApp"}
                </a>
                <a
                  href={`tel:${job.phone}`}
                  className="h-10 rounded-xl border border-nv-200 text-sm font-semibold text-ink flex items-center justify-center gap-2 hover:bg-nv-50"
                >
                  <Phone size={15} /> {isBn ? "Frɛ" : "Call"}
                </a>
              </div>
            )}

            {job.status !== "collected" &&
              (confirmDelete ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-nv-200 p-3">
                  <span className="text-sm text-ink">{isBn ? "Yi adwuma yi fi hɔ?" : "Delete this job?"}</span>
                  <div className="flex gap-2">
                    <button onClick={() => setConfirmDelete(false)} className="px-3 h-9 rounded-lg border border-nv-200 text-sm font-semibold text-ink cursor-pointer">
                      {isBn ? "Daabi" : "No"}
                    </button>
                    <button
                      onClick={() => {
                        deleteJob(job.id);
                        closeAll();
                      }}
                      className="px-3 h-9 rounded-lg bg-ink text-white text-sm font-semibold cursor-pointer"
                    >
                      {isBn ? "Yi" : "Delete"}
                    </button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setConfirmDelete(true)} className="text-xs font-semibold text-ink/50 hover:text-ink flex items-center gap-1.5 cursor-pointer">
                  <Trash2 size={13} /> {isBn ? "Yi adwuma yi" : "Delete job"}
                </button>
              ))}
          </div>
        )}
      </BottomSheet>

      {/* Add payment */}
      <BottomSheet
        open={!!job && sheet === "pay"}
        onClose={() => setSheet("none")}
        depth={2}
        title={isBn ? "Gye sika" : "Add payment"}
        footer={
          <button
            onClick={() => {
              if (!job) return;
              addJobPayment(job.id, Number(payAmount) || 0);
              setSheet("none");
            }}
            disabled={!(Number(payAmount) > 0)}
            className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isBn ? "Kora" : "Save"}
          </button>
        }
      >
        <label className={label}>{isBn ? "Sika dodoɔ (₵)" : "Amount (₵)"}</label>
        <input type="number" inputMode="decimal" autoFocus value={payAmount} onChange={e => setPayAmount(e.target.value)} className={field} placeholder="0" />
      </BottomSheet>

      {job && sheet === "handover" && (
        <HandOverSheet
          job={job}
          isBn={isBn}
          onClose={() => setSheet("none")}
          onDone={() => {
            closeAll();
            setTab("done");
          }}
        />
      )}
      {sheet === "new" && (
        <NewJobSheet
          isBn={isBn}
          onClose={() => setSheet("none")}
          onSaved={() => {
            setSheet("none");
            setTab("open");
          }}
        />
      )}
    </PlainPage>
  );
}

/** Gives the finished work to the customer and takes what is still owed. */
function HandOverSheet({ job, isBn, onClose, onDone }: { job: Job; isBn: boolean; onClose: () => void; onDone: () => void }) {
  const { collectJob, formatTaka } = useApp();
  const owed = owes(job);
  const [amount, setAmount] = useState(rawAmount(owed));
  const [method, setMethod] = useState<Sale["paymentMethod"]>("cash");

  const given = Number(amount) || 0;
  const pays = Math.min(owed, given);
  const left = owed - pays;
  // Without a name there is nobody to put the rest under
  const named = !!job.customer && !/^walk-in/i.test(job.customer);
  const outcome =
    left > 0
      ? named
        ? `${isBn ? "Aka a ɛbɛkɔ Dues mu" : "Goes to dues"} ${formatTaka(left)}`
        : `${isBn ? "Aka" : "Left to pay"} ${formatTaka(left)}`
      : given > owed
      ? `${isBn ? "Nsesaeɛ" : "Change"} ${formatTaka(given - owed)}`
      : isBn
      ? `Aka ${formatTaka(0)}`
      : "Nothing left to pay";

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      depth={2}
      title={isBn ? "De ma otɔfoɔ no" : "Hand over"}
      footer={
        <button
          onClick={() => {
            collectJob(job.id, pays, method);
            onDone();
          }}
          className={mainButton}
        >
          {isBn ? "De ma no" : "Hand over"}
          {pays > 0 ? ` · ${formatTaka(pays)}` : ""}
        </button>
      }
    >
      <Row label={job.customer} item end={owed <= 0}>
        <span className="text-ink/55">{owed > 0 ? `${isBn ? "Aka" : "owes"} ${formatTaka(owed)}` : isBn ? "Wɔatua" : "Paid"}</span>
      </Row>
      {owed > 0 ? (
        <>
          <PadAmount value={amount} />
          <p className="num -mt-1 pb-1.5 text-center text-sm text-ink/55">{outcome}</p>
          <Words value={method} onChange={setMethod} items={PAY_METHODS.map(m => ({ id: m.id, label: isBn ? m.bn : m.en }))} />
          <NumberPad value={amount} onChange={setAmount} filled />
        </>
      ) : null}
    </PlainSheet>
  );
}

/** A new job, one question at a time: what, for whom and how much, and by when. */
function NewJobSheet({ isBn, onClose, onSaved }: { isBn: boolean; onClose: () => void; onSaved: () => void }) {
  const { addJob, formatTaka, tNum } = useApp();
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [customer, setCustomer] = useState("");
  const [phone, setPhone] = useState("");
  const [price, setPrice] = useState("");
  const [deposit, setDeposit] = useState("");
  const [material, setMaterial] = useState("");
  const [day, setDay] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7).getTime();
  });

  const cost = Number(price) || 0;
  const paid = Number(deposit) || 0;
  const away = daysInRange(Date.now(), day) - 1;
  const ready = step === 1 ? !!title.trim() : cost > 0;

  const next = () => {
    if (!ready) return;
    if (step < 3) return setStep(step + 1);
    addJob({
      customer: customer.trim() || "Walk-in",
      phone: phone.trim() || undefined,
      title: title.trim(),
      notes: notes.trim() || undefined,
      price: cost,
      paid,
      materialCost: Number(material) || 0,
      dueDate: todayInputValue(new Date(day)),
    });
    onSaved();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={step > 1 ? () => setStep(step - 1) : undefined}
      depth={step}
      title={step > 1 ? title.trim() : isBn ? "Adwuma foforɔ" : "New job"}
      footer={
        <button onClick={next} disabled={!ready} className={mainButton}>
          {step < 3 ? (isBn ? "Toa so" : "Next") : isBn ? "Kora adwuma no" : "Save job"}
        </button>
      }
    >
      <Steps at={step} of={3} />
      {step === 1 ? (
        <>
          <Question>{isBn ? "Deɛ wobɛyɛ" : "What to make or fix?"}</Question>
          <BigField name={isBn ? "Deɛ wobɛyɛ" : "What to make or fix"} value={title} onChange={setTitle} placeholder="Kaba & slit" autoFocus onEnter={next} />
          <LongField
            name={isBn ? "Nsusuiɛ & nsɛm" : "Measurements & notes"}
            placeholder={isBn ? "Nsusuiɛ & nsɛm" : "Measurements & notes"}
            value={notes}
            onChange={setNotes}
            className="pt-3.5 text-[15px] leading-[22px] min-h-[80px]"
          />
        </>
      ) : step === 2 ? (
        <>
          <Question>{isBn ? "Otɔfoɔ & boɔ" : "Customer & price"}</Question>
          <PersonLine
            name={customer}
            phone={phone}
            onName={setCustomer}
            onPhone={setPhone}
            namePlaceholder={isBn ? "Otɔfoɔ" : "Customer"}
            phonePlaceholder={isBn ? "Fon" : "Phone"}
          />
          <Field label={isBn ? "Boɔ" : "Price"} value={price} onChange={setPrice} money autoFocus={canType()} />
          <Field label={isBn ? "Wɔatua" : "Deposit"} value={deposit} onChange={setDeposit} money />
          <Field label={isBn ? "Nneɛma ka" : "Material"} value={material} onChange={setMaterial} money end />
        </>
      ) : (
        <>
          <WeeksAhead isBn={isBn} day={day} onPick={setDay} />
          <Row label={`${new Date(day).toLocaleDateString("en-US", { weekday: "short" })} ${shortDay(day)}`} item>
            {away === 0 ? (isBn ? "Ɛnnɛ" : "Today") : away === 1 ? (isBn ? "Ɔkyena" : "Tomorrow") : isBn ? `Nna ${tNum(away)}` : `${tNum(away)} days`}
          </Row>
          <Row label={customer.trim() || "Walk-in"} item end onClick={() => setStep(2)}>
            <span className="text-ink/55">
              {formatTaka(cost)}
              {paid > 0 ? ` · ${formatTaka(Math.min(paid, cost))} ${isBn ? "wɔatua" : "paid"}` : ""}
            </span>
          </Row>
        </>
      )}
    </PlainSheet>
  );
}

/** Three weeks at a time, from this one on: a job is mostly due soon. */
function WeeksAhead({ isBn, day, onPick }: { isBn: boolean; day: number; onPick: (day: number) => void }) {
  const today = dayStart(Date.now());
  const [turn, setTurn] = useState(0);
  const now = new Date(today);
  const days = Array.from({ length: 21 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + turn * 21 + i).getTime());
  const month = (stamp: number) => new Date(stamp).toLocaleDateString("en-US", { month: "short" });
  const [first, last] = [month(Math.max(today, days[0])), month(days[20])];
  const arrow = "w-9 h-9 rounded-full flex items-center justify-center text-ink/70 hover:bg-nv-100 cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed disabled:hover:bg-transparent";
  return (
    <>
      <Question
        right={
          <span className="-mr-2.5 flex items-center text-sm text-ink/55">
            <button type="button" aria-label="Earlier" disabled={turn === 0} onClick={() => setTurn(turn - 1)} className={arrow}>
              <ChevronLeft size={18} />
            </button>
            {first === last ? first : `${first} – ${last}`}
            <button type="button" aria-label="Later" onClick={() => setTurn(turn + 1)} className={arrow}>
              <ChevronRight size={18} />
            </button>
          </span>
        }
      >
        {isBn ? "Ɛbɛyɛ krado da" : "Ready by"}
      </Question>
      <div className="num grid grid-cols-7 gap-y-0.5 pb-2.5 text-center text-sm">
        {WEEKDAYS.map((w, i) => (
          <span key={i} className="h-7 leading-7 text-[11px] text-ink/45">
            {w}
          </span>
        ))}
        {days.map(d => (
          <button
            key={d}
            type="button"
            disabled={d < today}
            aria-pressed={d === day}
            aria-label={shortDay(d)}
            onClick={() => onPick(d)}
            className={`h-[34px] rounded-[10px] cursor-pointer disabled:cursor-not-allowed ${
              d === day ? "bg-em-700 text-white font-medium" : d < today ? "text-ink/25" : "text-ink hover:bg-nv-100"
            }`}
          >
            {new Date(d).getDate()}
          </button>
        ))}
      </div>
    </>
  );
}
