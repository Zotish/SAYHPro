import { useState } from "react";
import { Camera } from "lucide-react";
import { useApp, Employee } from "../context/AppContext";
import { useKept } from "../context/Trail";
import ContactRow from "../components/ContactRow";
import EditDelete from "../components/EditDelete";
import HoursPages from "../components/HoursPages";
import PinSheet from "../components/PinSheet";
import RightsSheet from "../components/RightsSheet";
import PlainPage, { BarRow, HBar, Seg, Split, plain } from "../components/PlainPage";
import PlainSheet, { Bars, Field, Hero, MainButton, Row, mainButton, type Need } from "../components/SheetKit";
import useAccountPick from "../components/useAccountPick";
import { firstNames, initialsOf } from "../utils/avatar";
import { monthRange } from "../utils/erpCalculations";
import { phoneFits } from "../utils/phoneCheck";
import { RIGHTS, rightsOfRole } from "../utils/rights";
import { atWork, hoursText, workedIn } from "../utils/timeClock";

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
  const { employees, updateEmployee, deleteEmployee, paySalary, askIfShort, tNum, formatTaka } = useApp();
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

      <Split
        side={
          // This month's pay: how much of it has gone out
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
        }
      >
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
      </Split>

      {/* ---------------- One employee ---------------- */}
      {open && (
        <EmployeeSheet
          key={`${open.id}-${open.lastPaid}`}
          employee={open}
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
  isBn,
  onClose,
  onPay,
  onPhoto,
  onDelete,
  formatTaka,
}: {
  employee: Employee;
  isBn: boolean;
  onClose: () => void;
  onPay: (accountId: string) => void;
  onPhoto: (dataUrl: string) => void;
  onDelete: () => void;
  formatTaka: (n: number) => string;
}) {
  const { user, setUser, settings, updateSettings, updateEmployee, timeEntries } = useApp();
  const [step, setStep] = useState<"pin" | "owner" | "rights" | "hours" | null>(null);
  const from = useAccountPick(isBn ? "Tua fi" : "Pay from");
  const paid = paidThisMonth(employee);
  const shownName = isBn ? employee.nameBn : employee.name;
  const rights = employee.rights ?? rightsOfRole(employee.role);
  const allowed = RIGHTS.filter(r => rights.includes(r.id));
  const back = () => setStep(null);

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
  if (step === "hours") return <HoursPages employee={employee} isBn={isBn} depth={2} onBack={back} onClose={onClose} />;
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
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={shownName}
      footer={
        <button onClick={() => onPay(from.accountId)} className={paid ? `${plain.side} num w-full` : mainButton}>
          {paid ? (isBn ? "Tua bio" : "Pay again") : isBn ? "Tua akatua" : "Pay salary"} · {formatTaka(employee.salary)}
        </button>
      }
      list={from.list}
      onPickClose={from.close}
    >
      <div className="flex items-center gap-4 pb-3 border-b border-nv-100">
        <label className="relative cursor-pointer flex-shrink-0" title={isBn ? "Sesa mfonini" : "Change photo"}>
          <Avatar e={employee} size="w-14 h-14 text-base" />
          <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-white border border-nv-200 flex items-center justify-center text-em-700">
            <Camera size={12} aria-hidden />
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
        <ContactRow end isBn={isBn} phone={employee.phone} ways={["call", "whatsapp"]} />
      </div>
      <Row label={isBn ? "Akatua" : "Salary"}>{formatTaka(employee.salary)}</Row>
      <Row label={isBn ? "Ofii ase" : "Joined"}>{employee.joined}</Row>
      <Row label={isBn ? "Tuaa a etwa to" : "Last paid"}>{employee.lastPaid || "—"}</Row>
      <Row label={isBn ? "Bere a wɔyɛɛ adwuma" : "Hours"} onClick={() => setStep("hours")}>
        {atWork(timeEntries, employee.id) ? (isBn ? "Ɔwɔ adwuma mu" : "At work") : hoursText(workedIn(timeEntries, employee.id, monthRange(), Date.now()))}
      </Row>

      {/* Only the owner says who signs in and what they see */}
      {user?.id === "owner" ? (
        <>
          <Row label="PIN" onClick={() => setStep("pin")}>
            {employee.pin ? (isBn ? "Sesa" : "Change") : isBn ? "Fa ka ho" : "Add"}
          </Row>
          <Row label={isBn ? "Deɛ ɔtumi bue" : "Can open"} onClick={() => setStep("rights")}>
            {allowed.length === 0 ? (isBn ? "Hwee" : "Nothing") : allowed.length === RIGHTS.length ? (isBn ? "Ne nyinaa" : "Everything") : allowed.map(r => (isBn ? r.labelBn : r.label)).join(", ")}
          </Row>
        </>
      ) : null}

      {from.accountLine()}
      <div className="pt-2">
        <EditDelete isBn={isBn} what="employee" whatBn="adwumayɛfoɔ" onDelete={onDelete} />
      </div>
    </PlainSheet>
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
  const need: Need =
    name.trim().length < 2 ? (isBn ? "Din" : "Name")
    : !phone.trim() ? (isBn ? "Fon" : "Phone")
    : pay <= 0 && { say: isBn ? "Kyerɛw akatua" : "Enter salary", at: isBn ? "Akatua (bosome)" : "Salary a month" };

  const staff = [
    ...employees.map(e => ({ id: String(e.id), name: isBn ? e.nameBn : e.name, value: e.salary, isNew: false })),
    ...(pay > 0 ? [{ id: "new", name: name.trim() || (isBn ? "Foforɔ" : "New"), value: pay, isNew: true }] : []),
  ].sort((a, b) => b.value - a.value);
  const others = staff.filter(e => !e.isNew).slice(0, MOST_BARS - (pay > 0 ? 1 : 0));
  const shown = staff.filter(e => e.isNew || others.includes(e));
  const called = firstNames(staff.map(e => e.name));

  const save = () => {
    if (need || !phoneFits(phone, isBn)) return;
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
        <MainButton isBn={isBn} onClick={save} need={need}>
          {isBn ? "Kora" : "Save employee"}
        </MainButton>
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
