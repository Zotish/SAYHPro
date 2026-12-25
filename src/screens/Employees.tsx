import { useState } from "react";
import { Phone, MessageCircle, Check, ChevronRight, Trash2, Camera } from "lucide-react";
import { useApp, Employee } from "../context/AppContext";
import { useKept } from "../context/Trail";
import BottomSheet from "../components/BottomSheet";
import PinSheet from "../components/PinSheet";
import RightsSheet from "../components/RightsSheet";
import PlainPage, { BarRow, HBar, Seg, plain } from "../components/PlainPage";
import PlainSheet, { Bars, Field, Hero, Row, mainButton } from "../components/SheetKit";
import { firstNames, initialsOf } from "../utils/avatar";
import { toWhatsAppNumber } from "../utils/receiptPdf";
import { RIGHTS, rightsOfRole } from "../utils/rights";

interface EmployeesProps {
  lang: "en" | "bn";
  onBack?: () => void;
}

const ROLES = [
  { id: "Store Manager", labelBn: "Dukan Panyin" },
  { id: "Cashier", labelBn: "Sika Sohwɛfoɔ" },
  { id: "Sales Staff", labelBn: "Tɔnfoɔ" },
  { id: "Inventory Staff", labelBn: "Akorae Sohwɛfoɔ" },
];

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";

/** Was this salary already paid in the current calendar month? */
const paidThisMonth = (e: Employee) => {
  const d = new Date(e.lastPaid || "");
  if (isNaN(d.getTime())) return false;
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
};

const readPhoto = (file: File, done: (dataUrl: string) => void) => {
  const reader = new FileReader();
  reader.onloadend = () => done(reader.result as string);
  reader.readAsDataURL(file);
};

function Avatar({ e, size = "w-10 h-10 text-sm" }: { e: { name: string; photo?: string }; size?: string }) {
  return e.photo ? (
    <img src={e.photo} alt={e.name} className={`${size} rounded-full object-cover flex-shrink-0 border border-nv-200`} />
  ) : (
    <div className={`${size} rounded-full bg-white border border-nv-200 text-ink/70 flex items-center justify-center font-semibold flex-shrink-0`}>{initialsOf(e.name)}</div>
  );
}

export default function Employees({ lang }: EmployeesProps) {
  const { employees, updateEmployee, deleteEmployee, paySalary, askIfShort, accounts, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const monthName = new Date().toLocaleDateString("en-US", { month: "long" });

  const [openId, setOpenId] = useState<number | null>(null);
  const [filter, setFilter] = useKept<"all" | "unpaid" | "paid">("employees.filter", "all");

  const [showAdd, setShowAdd] = useState(false);

  const payroll = employees.reduce((s, e) => s + e.salary, 0);
  const unpaid = employees.filter(e => !paidThisMonth(e));
  const toPay = unpaid.reduce((s, e) => s + e.salary, 0);

  const open = employees.find(e => e.id === openId) || null;

  const paidStaff = employees.filter(paidThisMonth);
  const paidSoFar = payroll - toPay;
  const shown = filter === "all" ? employees : filter === "unpaid" ? unpaid : paidStaff;
  // Bars compare each salary with the highest one
  const topSalary = Math.max(1, ...employees.map(e => e.salary));

  return (
    <PlainPage
      footer={
        <button onClick={() => setShowAdd(true)} className={plain.btn}>
          {isBn ? "Adwumayɛfoɔ foforɔ" : "Add employee"}
        </button>
      }
    >
      <Seg
        items={(
          [
            { id: "all", label: isBn ? "Nyinaa" : "All", n: employees.length },
            { id: "unpaid", label: isBn ? "Ɛnnya ntuaeɛ" : "Not paid", n: unpaid.length },
            { id: "paid", label: isBn ? "Wɔatua" : "Paid", n: paidStaff.length },
          ] as const
        ).map(f => ({
          id: f.id,
          label: (
            <>
              {f.label} <span className="num">{tNum(f.n)}</span>
            </>
          ),
        }))}
        value={filter}
        onChange={setFilter}
      />

      {/* This month's pay: how much of it has gone out */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className={plain.label}>
            {isBn ? "Wɔatua" : "Paid"} · {monthName}
          </span>
          <span>
            <span className={plain.mid}>{formatTaka(paidSoFar)}</span>{" "}
            <span className="text-[13px] text-ink/55">
              {isBn ? "wɔ" : "of"} <span className="num">{formatTaka(payroll)}</span>
            </span>
          </span>
        </div>
        <HBar share={payroll > 0 ? (paidSoFar / payroll) * 100 : 0} />
      </div>

      <div className={plain.section}>{isBn ? "Akatua, obiara" : "Pay by staff"}</div>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink/55">
          {employees.length === 0 ? (isBn ? "Adwumayɛfoɔ biara nni hɔ" : "No staff yet") : isBn ? "Obiara nni ha" : "Nobody here"}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {shown.map(e => (
            <BarRow
              key={e.id}
              label={isBn ? e.nameBn : e.name}
              value={formatTaka(e.salary)}
              share={(e.salary / topSalary) * 100}
              sub={paidThisMonth(e) ? (isBn ? "Wɔatua" : "Paid") : undefined}
              onClick={() => setOpenId(e.id)}
            />
          ))}
        </div>
      )}

      {/* ---------------- One employee ---------------- */}
      {open && (
        <EmployeeSheet
          key={`${open.id}-${open.lastPaid}`}
          employee={open}
          accounts={accounts}
          isBn={isBn}
          onClose={() => setOpenId(null)}
          onPay={account =>
            askIfShort(account, open.salary, () => {
              paySalary(open.id, account);
              // Left open, the same button would at once offer "Pay again" to a second tap
              setOpenId(null);
            })
          }
          onPhoto={dataUrl => updateEmployee(open.id, { photo: dataUrl })}
          onDelete={() => {
            deleteEmployee(open.id);
            setOpenId(null);
          }}
          formatTaka={formatTaka}
        />
      )}

      {showAdd && <NewEmployeeSheet isBn={isBn} onClose={() => setShowAdd(false)} />}
    </PlainPage>
  );
}

/** One employee: contact, salary and pay. */
function EmployeeSheet({
  employee,
  accounts,
  isBn,
  onClose,
  onPay,
  onPhoto,
  onDelete,
  formatTaka,
}: {
  employee: Employee;
  accounts: Array<{ id: string; name: string }>;
  isBn: boolean;
  onClose: () => void;
  onPay: (accountId: string) => void;
  onPhoto: (dataUrl: string) => void;
  onDelete: () => void;
  formatTaka: (n: number) => string;
}) {
  const { user, setUser, settings, updateSettings, updateEmployee } = useApp();
  const [step, setStep] = useState<"pin" | "owner" | "rights" | null>(null);
  const [account, setAccount] = useState(accounts[0]?.id || "cash");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const paid = paidThisMonth(employee);
  const wa = toWhatsAppNumber(employee.phone);
  const tel = employee.phone.replace(/\s/g, "");
  const action = "flex-1 h-11 rounded-xl border border-nv-200 bg-white hover:bg-nv-50 text-sm font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer";

  const info = (k: string, v: string) => (
    <div className="min-w-0">
      <div className="text-[11px] text-ink/50">{k}</div>
      <div className="num text-sm font-semibold text-ink truncate mt-0.5">{v}</div>
    </div>
  );

  const shownName = isBn ? employee.nameBn : employee.name;
  const rights = employee.rights ?? rightsOfRole(employee.role);
  const allowed = RIGHTS.filter(r => rights.includes(r.id));
  const back = () => setStep(null);
  const line = "w-full flex items-center justify-between gap-3 min-h-[48px] text-left cursor-pointer";

  if (step === "pin") {
    return (
      <PinSheet
        key="pin"
        isBn={isBn}
        title={`PIN · ${shownName}`}
        onClose={onClose}
        onBack={back}
        onDone={pin => {
          updateEmployee(employee.id, { pin, rights });
          if (settings.staffLogin) return back();
          // The first PIN switches staff login on. The owner needs one too, or they would be locked out of their own shop
          if (!settings.ownerPin) return setStep("owner");
          setUser("owner");
          updateSettings({ staffLogin: true });
          back();
        }}
        onRemove={
          employee.pin
            ? () => {
                updateEmployee(employee.id, { pin: undefined });
                back();
              }
            : undefined
        }
      />
    );
  }
  if (step === "owner") {
    return (
      <PinSheet
        key="owner"
        isBn={isBn}
        title={isBn ? "Wo PIN" : "Your PIN"}
        onClose={onClose}
        onBack={back}
        onDone={ownerPin => {
          setUser("owner");
          updateSettings({ ownerPin, staffLogin: true });
          back();
        }}
      />
    );
  }
  if (step === "rights") {
    return (
      <RightsSheet
        isBn={isBn}
        title={isBn ? "Deɛ ɔtumi bue" : "Can open"}
        value={rights}
        onClose={onClose}
        onBack={back}
        onDone={next => {
          updateEmployee(employee.id, { rights: next });
          back();
        }}
      />
    );
  }

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={shownName}
      footer={
        <button
          onClick={() => onPay(account)}
          className={`w-full h-12 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer ${
            paid ? "border border-nv-200 text-ink hover:bg-nv-50" : "bg-em-700 hover:bg-em-800 active:bg-em-900 text-white"
          }`}
        >
          <Check size={18} /> {paid ? (isBn ? "Tua bio" : "Pay again") : isBn ? "Tua akatua" : "Pay salary"} · <span className="num">{formatTaka(employee.salary)}</span>
        </button>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-4">
          <label className="relative cursor-pointer flex-shrink-0" title={isBn ? "Sesa mfonini" : "Change photo"}>
            <Avatar e={employee} size="w-16 h-16 text-lg" />
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-white border border-nv-200 flex items-center justify-center text-ink/70">
              <Camera size={12} />
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={ev => {
                const f = ev.target.files?.[0];
                if (f) readPhoto(f, onPhoto);
              }}
            />
          </label>
          <div className="flex gap-2 flex-1">
            <a href={`tel:${tel}`} className={action}>
              <Phone size={16} /> {isBn ? "Frɛ" : "Call"}
            </a>
            {wa && (
              <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className={action}>
                <MessageCircle size={16} /> WhatsApp
              </a>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-nv-200 p-4 grid grid-cols-3 gap-3">
          {info(isBn ? "Akatua" : "Salary", formatTaka(employee.salary))}
          {info(isBn ? "Ofii ase" : "Joined", employee.joined)}
          {info(isBn ? "Tuaa a etwa to" : "Last paid", employee.lastPaid || "—")}
        </div>

        {/* Only the owner says who signs in and what they see */}
        {user?.id === "owner" && (
          <div className="rounded-2xl border border-nv-200 px-4 divide-y divide-nv-100">
            <button type="button" onClick={() => setStep("pin")} className={line}>
              <span className="text-sm text-ink">PIN</span>
              <span className="flex items-center gap-1 text-sm text-ink/55">
                {employee.pin ? (isBn ? "Sesa" : "Change") : isBn ? "Fa ka ho" : "Add"}
                <ChevronRight size={15} className="text-ink/40" aria-hidden />
              </span>
            </button>
            <button type="button" onClick={() => setStep("rights")} className={line}>
              <span className="text-sm text-ink flex-shrink-0">{isBn ? "Deɛ ɔtumi bue" : "Can open"}</span>
              <span className="flex items-center gap-1 text-sm text-ink/55 min-w-0">
                <span className="truncate">
                  {allowed.length === 0 ? (isBn ? "Hwee" : "Nothing") : allowed.length === RIGHTS.length ? (isBn ? "Ne nyinaa" : "Everything") : allowed.map(r => (isBn ? r.labelBn : r.label)).join(", ")}
                </span>
                <ChevronRight size={15} className="text-ink/40 flex-shrink-0" aria-hidden />
              </span>
            </button>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-xs font-semibold text-ink/70">{isBn ? "Tua fi" : "Pay from"}</div>
          <select value={account} onChange={e => setAccount(e.target.value)} className={`${field} cursor-pointer`}>
            {accounts.map(a => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          {paid && (
            <p className="text-xs text-em-800">
              {isBn ? "Wɔatua bosome yi dada" : "Already paid this month"} ({employee.lastPaid}).
            </p>
          )}
          <p className="text-xs text-ink/45">{isBn ? "Ɛbɛkɔ Ka (Salary) mu." : "Recorded under Expenses → Salary."}</p>
        </div>

        <button
          onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
          className={`w-full h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            confirmDelete ? "bg-ink text-white" : "text-ink hover:bg-nv-100"
          }`}
        >
          <Trash2 size={14} /> {confirmDelete ? (isBn ? "Tap bio na yi no" : "Tap again to remove") : isBn ? "Yi adwumayɛfoɔ yi" : "Remove employee"}
        </button>
      </div>
    </BottomSheet>
  );
}

/** The most salaries drawn side by side; the new one is always among them. */
const MOST_BARS = 6;

/** A new member of staff, with the salary shown beside everyone else's while it is typed. */
function NewEmployeeSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { employees, addEmployee, formatTaka } = useApp();
  const [name, setName] = useState("");
  const [roleId, setRoleId] = useState(ROLES[2].id);
  const [phone, setPhone] = useState("");
  const [salary, setSalary] = useState("");
  const [photo, setPhoto] = useState("");
  const [picking, setPicking] = useState(false);

  const role = ROLES.find(r => r.id === roleId) || ROLES[2];
  const pay = Number(salary) || 0;
  const canSave = name.trim().length > 1 && phone.replace(/\D/g, "").length >= 9 && pay > 0;

  const staff = [
    ...employees.map(e => ({ id: String(e.id), name: isBn ? e.nameBn : e.name, value: e.salary, isNew: false })),
    ...(pay > 0 ? [{ id: "new", name: name.trim() || (isBn ? "Foforɔ" : "New"), value: pay, isNew: true }] : []),
  ].sort((a, b) => b.value - a.value);
  const others = staff.filter(e => !e.isNew).slice(0, MOST_BARS - (pay > 0 ? 1 : 0));
  const shown = staff.filter(e => e.isNew || others.includes(e));
  const called = firstNames(staff.map(e => e.name));

  const save = () => {
    if (!canSave) return;
    addEmployee({
      name: name.trim(),
      nameBn: name.trim(),
      role: role.id,
      roleBn: role.labelBn,
      phone: phone.trim(),
      salary: pay,
      joined: new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" }),
      photo: photo || undefined,
    });
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Adwumayɛfoɔ foforɔ" : "New employee"}
      footer={
        <button onClick={save} disabled={!canSave} className={mainButton}>
          {isBn ? "Kora" : "Save employee"}
        </button>
      }
      list={
        picking
          ? {
              title: isBn ? "Adwuma" : "Role",
              value: role.id,
              items: ROLES.map(r => ({ id: r.id, label: isBn ? r.labelBn : r.id })),
              onPick: id => {
                setRoleId(id);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      <Field
        label={isBn ? "Din" : "Name"}
        value={name}
        onChange={setName}
        placeholder="Kojo Antwi"
        after={
          <label className="-ml-1 flex-shrink-0 cursor-pointer text-em-700" title={isBn ? "Fa mfonini ka ho" : "Add photo"}>
            {photo ? <img src={photo} alt="" className="w-7 h-7 rounded-full object-cover" /> : <Camera size={20} strokeWidth={1.6} aria-hidden />}
            <input
              type="file"
              accept="image/*"
              aria-label={photo ? (isBn ? "Sesa mfonini" : "Change photo") : isBn ? "Fa mfonini ka ho" : "Add photo"}
              className="sr-only"
              onChange={ev => {
                const f = ev.target.files?.[0];
                if (f) readPhoto(f, setPhoto);
              }}
            />
          </label>
        }
      />
      <Row label={isBn ? "Adwuma" : "Role"} onClick={() => setPicking(true)}>
        {isBn ? role.labelBn : role.id}
      </Row>
      <Field label={isBn ? "Fon" : "Phone"} value={phone} onChange={setPhone} type="tel" placeholder="024 412 3456" />
      <Field label={isBn ? "Akatua (bosome)" : "Salary a month"} value={salary} onChange={setSalary} money />
      <div className="h-3" />
      <Hero label={isBn ? "Akatua nyinaa" : "All salaries"} end>
        {formatTaka(employees.reduce((sum, e) => sum + e.salary, 0) + pay)}
      </Hero>
      <Bars format={formatTaka} rows={shown.map(e => ({ id: e.id, label: called(e.name), value: e.value, light: e.isNew, on: e.isNew }))} />
    </PlainSheet>
  );
}
