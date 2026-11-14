import { useState } from "react";
import { Plus, Phone, MessageCircle, Check, ChevronRight, Trash2, Camera } from "lucide-react";
import { useApp, Employee } from "../context/AppContext";
import BottomSheet from "../components/BottomSheet";
import { initialsOf } from "../utils/avatar";
import { toWhatsAppNumber } from "../utils/receiptPdf";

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
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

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
  const { employees, addEmployee, updateEmployee, deleteEmployee, paySalary, accounts, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";
  const monthName = new Date().toLocaleDateString("en-US", { month: "long" });

  const [openId, setOpenId] = useState<number | null>(null);

  // Add employee
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState(ROLES[2].id);
  const [phone, setPhone] = useState("");
  const [salary, setSalary] = useState("");
  const [photo, setPhoto] = useState("");

  const payroll = employees.reduce((s, e) => s + e.salary, 0);
  const unpaid = employees.filter(e => !paidThisMonth(e));
  const toPay = unpaid.reduce((s, e) => s + e.salary, 0);

  const openAdd = () => {
    setName("");
    setRole(ROLES[2].id);
    setPhone("");
    setSalary("");
    setPhoto("");
    setShowAdd(true);
  };
  const canSave = name.trim().length > 1 && phone.replace(/\D/g, "").length >= 9 && Number(salary) > 0;
  const saveEmployee = () => {
    if (!canSave) return;
    const r = ROLES.find(x => x.id === role);
    addEmployee({
      name: name.trim(),
      nameBn: name.trim(),
      role,
      roleBn: r?.labelBn || role,
      phone: phone.trim(),
      salary: Number(salary),
      joined: new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" }),
      photo: photo || undefined,
    });
    setShowAdd(false);
  };

  const open = employees.find(e => e.id === openId) || null;

  return (
    <div className="p-3 sm:p-6 space-y-4 sm:space-y-5 pb-6 lg:pb-8">
      {/* Primary action */}
      <div className="flex sm:justify-end">
        <button
          onClick={openAdd}
          className="w-full sm:w-auto h-12 sm:h-10 px-5 flex items-center justify-center gap-2 bg-em-700 hover:bg-em-800 active:bg-em-900 text-white rounded-xl text-sm font-bold cursor-pointer transition-colors whitespace-nowrap"
        >
          <Plus size={18} /> {isBn ? "Adwumayɛfoɔ Foforɔ" : "Add Employee"}
        </button>
      </div>

      {/* Payroll */}
      <div className="bg-white rounded-2xl border border-nv-200">
        <div className="grid grid-cols-2 divide-x divide-nv-100">
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-[13px] font-medium text-ink/60">{isBn ? "Akatua bosome biara" : "Monthly pay"}</div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(payroll)}</div>
          </div>
          <div className="p-4 sm:p-5 min-w-0">
            <div className="text-xs text-ink/55">
              {isBn ? "Aka sɛ wotua" : "Still to pay"} · {monthName}
            </div>
            <div className="num text-lg sm:text-xl font-medium tracking-tight text-ink mt-1 truncate">{formatTaka(toPay)}</div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-2.5 border-t border-nv-100 text-xs text-ink/55">
          <span>
            {isBn ? "Adwumayɛfoɔ" : "Staff"} <span className="num font-semibold text-ink">{tNum(employees.length)}</span>
          </span>
          <span>
            {isBn ? "Wɔatua" : "Paid"} <span className="num font-semibold text-ink">{tNum(employees.length - unpaid.length)}</span>
          </span>
        </div>
      </div>

      {/* Staff */}
      <div className="bg-white rounded-2xl border border-nv-200 overflow-hidden">
        <div className="px-4 sm:px-5 pt-4 pb-2">
          <h3 className="font-display font-bold text-sm text-ink">{isBn ? "Adwumayɛfoɔ" : "Staff"}</h3>
        </div>
        <div className="divide-y divide-nv-100">
          {employees.map(e => {
            const paid = paidThisMonth(e);
            return (
              <button key={e.id} onClick={() => setOpenId(e.id)} className="w-full px-4 sm:px-5 py-3.5 flex items-center gap-3 text-left hover:bg-nv-50 cursor-pointer">
                <Avatar e={e} />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-ink truncate">{isBn ? e.nameBn : e.name}</div>
                  <div className="text-xs text-ink/50 truncate mt-0.5">{isBn ? e.roleBn : e.role}</div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="num text-sm font-semibold text-ink">{formatTaka(e.salary)}</div>
                  <div className={`text-xs mt-0.5 ${paid ? "text-em-700" : "text-ink/45"}`}>{paid ? (isBn ? "Wɔatua" : "Paid") : isBn ? "Ɛnnya ntuaeɛ" : "Not paid"}</div>
                </div>
                <ChevronRight size={16} className="hidden sm:block text-ink/25 flex-shrink-0" />
              </button>
            );
          })}
          {employees.length === 0 && <div className="p-10 text-center text-sm text-ink/55">{isBn ? "Adwumayɛfoɔ biara nni hɔ." : "No staff yet."}</div>}
        </div>
      </div>

      {/* ---------------- One employee ---------------- */}
      {open && (
        <EmployeeSheet
          key={`${open.id}-${open.lastPaid}`}
          employee={open}
          accounts={accounts}
          isBn={isBn}
          onClose={() => setOpenId(null)}
          onPay={account => paySalary(open.id, account)}
          onPhoto={dataUrl => updateEmployee(open.id, { photo: dataUrl })}
          onDelete={() => {
            deleteEmployee(open.id);
            setOpenId(null);
          }}
          formatTaka={formatTaka}
        />
      )}

      {/* ---------------- Add employee ---------------- */}
      <BottomSheet
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title={isBn ? "Adwumayɛfoɔ foforɔ" : "New employee"}
        footer={
          <div className="flex gap-2">
            <button onClick={() => setShowAdd(false)} className="h-12 px-5 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
              {isBn ? "Gyae" : "Cancel"}
            </button>
            <button
              onClick={saveEmployee}
              disabled={!canSave}
              className="flex-1 h-12 rounded-xl bg-em-700 hover:bg-em-800 active:bg-em-900 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              <Check size={18} /> {isBn ? "Kora" : "Save employee"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <label className="flex items-center gap-3 cursor-pointer w-fit">
            <Avatar e={{ name: name || "?", photo }} size="w-14 h-14 text-base" />
            <span className="text-sm font-semibold text-em-700">{photo ? (isBn ? "Sesa mfonini" : "Change photo") : isBn ? "Fa mfonini ka ho" : "Add photo"}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={ev => {
                const f = ev.target.files?.[0];
                if (f) readPhoto(f, setPhoto);
              }}
            />
          </label>
          <div>
            <label className={label}>{isBn ? "Din" : "Full name"}</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Kojo Antwi" className={field} />
          </div>
          <div>
            <label className={label}>{isBn ? "Adwuma" : "Role"}</label>
            <div className="flex flex-wrap gap-2">
              {ROLES.map(r => (
                <button
                  key={r.id}
                  onClick={() => setRole(r.id)}
                  className={`h-9 px-3.5 rounded-full border text-xs font-semibold cursor-pointer ${
                    role === r.id ? "bg-em-50 border-em-500 text-em-800" : "bg-white border-nv-200 text-ink/70 hover:bg-nv-50"
                  }`}
                >
                  {isBn ? r.labelBn : r.id}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className={label}>{isBn ? "Fon nɔma" : "Phone"}</label>
              <input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="024 412 3456" className={`${field} num`} />
            </div>
            <div className="min-w-0">
              <label className={label}>{isBn ? "Akatua (bosome)" : "Monthly salary"}</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/45">₵</span>
                <input type="number" min="0" step="any" value={salary} onChange={e => setSalary(e.target.value)} placeholder="0" className={`${field} num pl-7`} />
              </div>
            </div>
          </div>
        </div>
      </BottomSheet>
    </div>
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

  return (
    <BottomSheet
      open
      onClose={onClose}
      title={isBn ? employee.nameBn : employee.name}
      subtitle={`${isBn ? employee.roleBn : employee.role} · ${employee.phone}`}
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
