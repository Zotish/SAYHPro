import { useMemo, useState } from "react";
import { Plus, MessageCircle, Phone, Trash2 } from "lucide-react";
import { useApp, Job, JobStatus, Sale } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import { todayInputValue, parseDateInput, startOfDay } from "../utils/erpCalculations";
import { toWhatsAppNumber } from "../utils/receiptPdf";
import { initialsOf } from "../utils/avatar";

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

/**
 * Job orders for tailors, carpenters, mechanics and other artisans: what to
 * make, for whom, by when, the deposit taken and what is still owed.
 */
export default function Jobs({ lang }: JobsProps) {
  const { jobs, addJob, updateJob, addJobPayment, collectJob, deleteJob, formatTaka, tNum, settings } = useApp();
  const isBn = lang === "bn";

  const [tab, setTab] = useState<"open" | "ready" | "done">("open");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"none" | "new" | "pay" | "handover">("none");
  const [confirmDelete, setConfirmDelete] = useState(false);

  // New job form
  const blank = { customer: "", phone: "", title: "", notes: "", price: "", paid: "", material: "", due: todayInputValue(new Date(Date.now() + 7 * DAY)) };
  const [form, setForm] = useState(blank);
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }));

  // Payment / hand-over
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<Sale["paymentMethod"]>("cash");

  const today = startOfDay(new Date()).getTime();
  const dueTime = (j: Job) => parseDateInput(j.dueDate).getTime();
  const owes = (j: Job) => Math.max(0, j.price - j.paid);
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

  const saveJob = () => {
    const price = Number(form.price) || 0;
    if (!form.title.trim() || price <= 0) return;
    addJob({
      customer: form.customer.trim() || "Walk-in",
      phone: form.phone.trim() || undefined,
      title: form.title.trim(),
      notes: form.notes.trim() || undefined,
      price,
      paid: Number(form.paid) || 0,
      materialCost: Number(form.material) || 0,
      dueDate: form.due || todayInputValue(),
    });
    setForm(blank);
    setSheet("none");
    setTab("open");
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
    <div className="max-w-3xl mx-auto p-3 sm:p-5 space-y-4 pb-6 lg:pb-8">
      {/* Summary */}
      <div className="bg-white rounded-2xl border border-nv-200">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Sika a ɛsɛ sɛ wogye" : "To collect"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(Math.round(toCollect))}</div>
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Ayɛ krado" : "Ready"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1">{tNum(ready.length)}</div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-2.5 border-t border-nv-100 text-xs text-ink/55">
          <span>
            {isBn ? "Adwuma" : "Open jobs"} <span className="num font-bold text-ink">{tNum(open.length)}</span>
          </span>
          <span>
            {isBn ? "Atwam" : "Late"} <span className="num font-bold text-ink">{tNum(late)}</span>
          </span>
        </div>
      </div>

      <button
        onClick={() => setSheet("new")}
        className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
      >
        <Plus size={17} /> {isBn ? "Adwuma foforɔ" : "New job"}
      </button>

      {/* List */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="grid grid-cols-3 gap-1 p-1 m-3 bg-nv-100 border border-nv-200 rounded-lg">
          {([
            { id: "open", en: "Open", bn: "Ɛreyɛ", n: open.length },
            { id: "ready", en: "Ready", bn: "Krado", n: ready.length },
            { id: "done", en: "Done", bn: "Awie", n: done.length },
          ] as const).map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`py-1.5 rounded-md text-xs cursor-pointer ${tab === t.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"}`}
            >
              {isBn ? t.bn : t.en} <span className="num text-ink/50">{tNum(t.n)}</span>
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="px-6 pb-10 pt-6 text-center text-sm text-ink/55">
            {jobs.length === 0
              ? isBn ? "Adwuma biara nni hɔ. Kyerɛw nea edi kan." : "No jobs yet. Add your first order."
              : isBn ? "Biribiara nni ha." : "Nothing here."}
          </div>
        ) : (
          <div className="divide-y divide-nv-100 border-t border-nv-100">
            {shown.map(j => (
              <button
                key={j.id}
                onClick={() => setOpenId(j.id)}
                className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer"
              >
                <span className="w-10 h-10 rounded-full bg-white border border-nv-200 text-ink/70 text-xs font-bold flex items-center justify-center flex-shrink-0">
                  {initialsOf(j.customer)}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{j.title}</div>
                  <div className="text-xs text-ink/50 truncate mt-0.5">
                    {j.customer} · <span className={isLate(j) ? "font-semibold text-ink" : ""}>{dueText(j)}</span>
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="num text-sm font-bold text-ink">{formatTaka(j.price)}</div>
                  {owes(j) > 0 ? (
                    <div className="text-xs text-ink/50">
                      {isBn ? "Aka" : "Owes"} <span className="num font-semibold text-ink">{formatTaka(owes(j))}</span>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-em-700">{isBn ? "Wɔatua" : "Paid"}</div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Job details */}
      <BottomSheet
        open={!!job && sheet === "none"}
        onClose={closeAll}
        title={job?.title || ""}
        subtitle={job ? [job.customer, job.phone].filter(Boolean).join(" · ") : ""}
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
                  onClick={() => {
                    setPayAmount(String(owes(job)));
                    setPayMethod("cash");
                    setSheet("handover");
                  }}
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
        title={isBn ? "Gye sika" : "Add payment"}
        subtitle={job ? `${isBn ? "Aka" : "Owes"} ${formatTaka(owes(job))}` : ""}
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

      {/* Hand over */}
      <BottomSheet
        open={!!job && sheet === "handover"}
        onClose={() => setSheet("none")}
        title={isBn ? "De ma otɔfoɔ no" : "Hand over"}
        subtitle={job ? `${isBn ? "Aka" : "Owes"} ${formatTaka(owes(job))}` : ""}
        footer={
          <button
            onClick={() => {
              if (!job) return;
              collectJob(job.id, Number(payAmount) || 0, payMethod);
              closeAll();
              setTab("done");
            }}
            className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer"
          >
            {isBn ? "Kora" : "Save"}
          </button>
        }
      >
        {job && (
          <div className="space-y-4">
            <div>
              <label className={label}>{isBn ? "Ɔtua seesei (₵)" : "Paying now (₵)"}</label>
              <input type="number" inputMode="decimal" value={payAmount} onChange={e => setPayAmount(e.target.value)} className={field} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {PAY_METHODS.map(m => (
                <button
                  key={m.id}
                  onClick={() => setPayMethod(m.id)}
                  className={`h-10 rounded-xl border text-sm font-semibold cursor-pointer ${payMethod === m.id ? "border-em-600 bg-em-50 text-ink" : "border-nv-200 text-ink"}`}
                >
                  {isBn ? m.bn : m.en}
                </button>
              ))}
            </div>
            {owes(job) - (Number(payAmount) || 0) > 0 && (
              <div className="text-sm text-ink">
                {isBn ? "Aka a ɛbɛkɔ Dues mu" : "Goes to Customer Dues"}{" "}
                <span className="num font-bold">{formatTaka(owes(job) - (Number(payAmount) || 0))}</span>
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      {/* New job */}
      <BottomSheet
        open={sheet === "new"}
        onClose={() => setSheet("none")}
        title={isBn ? "Adwuma foforɔ" : "New job"}
        footer={
          <button
            onClick={saveJob}
            disabled={!form.title.trim() || !(Number(form.price) > 0)}
            className="w-full h-11 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isBn ? "Kora adwuma no" : "Save job"}
          </button>
        }
      >
        <div className="space-y-3.5">
          <div>
            <label className={label}>{isBn ? "Deɛ wobɛyɛ" : "What to make or fix"}</label>
            <input value={form.title} onChange={set("title")} className={field} placeholder={isBn ? "Kaba & slit" : "Kaba & slit, gearbox repair…"} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>{isBn ? "Otɔfoɔ" : "Customer"}</label>
              <input value={form.customer} onChange={set("customer")} className={field} placeholder={isBn ? "Din" : "Name"} />
            </div>
            <div>
              <label className={label}>{isBn ? "Fon" : "Phone"}</label>
              <input type="tel" inputMode="tel" value={form.phone} onChange={set("phone")} className={field} placeholder="024…" />
            </div>
          </div>
          <div>
            <label className={label}>{isBn ? "Nsusuiɛ & nsɛm" : "Measurements & notes"}</label>
            <textarea
              value={form.notes}
              onChange={set("notes")}
              rows={3}
              className="w-full px-3 py-2.5 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden resize-none"
              placeholder={isBn ? "Waist 32, length 40…" : "Waist 32, length 40, colour…"}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={label}>{isBn ? "Boɔ (₵)" : "Price (₵)"}</label>
              <input type="number" inputMode="decimal" value={form.price} onChange={set("price")} className={field} placeholder="0" />
            </div>
            <div>
              <label className={label}>{isBn ? "Wɔatua (₵)" : "Deposit (₵)"}</label>
              <input type="number" inputMode="decimal" value={form.paid} onChange={set("paid")} className={field} placeholder="0" />
            </div>
            <div>
              <label className={label}>{isBn ? "Nneɛma (₵)" : "Material (₵)"}</label>
              <input type="number" inputMode="decimal" value={form.material} onChange={set("material")} className={field} placeholder="0" />
            </div>
          </div>
          <div>
            <label className={label}>{isBn ? "Ɛbɛyɛ krado da" : "Ready by"}</label>
            <input type="date" value={form.due} onChange={set("due")} className={field} />
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
