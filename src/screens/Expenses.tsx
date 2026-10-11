import { useState, useMemo } from "react";
import {
  Plus, Receipt, Home, Zap, Users, Truck, Coffee, Wrench, Megaphone, Grid,
  Trash2, X, Search, ArrowLeft, HeartHandshake, GraduationCap, AlertCircle, Sliders, Check
} from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { useApp } from "../context/AppContext";
import { summarizeNonOperationalExpenses, NON_OPERATIONAL_CATEGORIES } from "../utils/erpCalculations";

interface ExpensesProps {
  lang: "en" | "bn";
  onBack?: () => void;
}

const operatingCategories = [
  { id: "Shop Rent", label: "Shop Rent", labelBn: "Dukan Ka (Rent)", icon: Home, color: "#16A34A" },
  { id: "Electricity", label: "Electricity", labelBn: "Anyinam Ahoɔden (ECG)", icon: Zap, color: "#4ADE80" },
  { id: "Salary", label: "Salary", labelBn: "Akatua (Salary)", icon: Users, color: "#D97706" },
  { id: "Transport", label: "Transport", labelBn: "Kwantuo Ka (Transport)", icon: Truck, color: "#FBBF24" },
  { id: "Food", label: "Food", labelBn: "Aduane (Food)", icon: Coffee, color: "#475569" },
  { id: "Maintenance", label: "Maintenance", labelBn: "Nnoɔma Siesie", icon: Wrench, color: "#94A3B8" },
  { id: "Marketing", label: "Marketing", labelBn: "Dawubɔ", icon: Megaphone, color: "#166534" },
  { id: "Miscellaneous", label: "Miscellaneous", labelBn: "Dukan Ka Nketewa", icon: Grid, color: "#CBD5E1" },
];

const nonOperatingCategories = [
  { id: "School Fees", label: "School Fees", labelBn: "Sukuu Ka", icon: GraduationCap, color: "#9333EA" },
  { id: "Family Support", label: "Family Support", labelBn: "Abusua Mmoa", icon: HeartHandshake, color: "#C026D3" },
  { id: "Personal Emergency", label: "Personal Emergency", labelBn: "Gye-Me-Taata / Emergency", icon: AlertCircle, color: "#E11D48" },
  { id: "Donations & Gifts", label: "Donations & Gifts", labelBn: "Akyɛdeɛ & Mmoa", icon: HeartHandshake, color: "#EA580C" },
  { id: "Personal Withdrawal", label: "Personal Withdrawal", labelBn: "Sika a Woyii", icon: Receipt, color: "#8B5CF6" },
  { id: "Other Non-Business", label: "Other Non-Business", labelBn: "Dukan Akyi Ka Foforɔ", icon: Grid, color: "#64748B" },
];

export default function Expenses({ lang, onBack }: ExpensesProps) {
  const { expenses, addExpense, deleteExpense, accounts, sales, settings, updateSettings, tNum, formatTaka } = useApp();
  const isBn = lang === "bn";

  const [filterType, setFilterType] = useState<"all" | "operational" | "non-operational">("all");
  const [showForm, setShowForm] = useState(false);
  const [showThresholdModal, setShowThresholdModal] = useState(false);
  const [expenseFormType, setExpenseFormType] = useState<"operational" | "non-operational">("operational");
  const [selectedCat, setSelectedCat] = useState("Shop Rent");
  const [amount, setAmount] = useState("");
  const [paidFrom, setPaidFrom] = useState("Cash");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [search, setSearch] = useState("");

  const thresholdConfig = settings.nonOpExpenseMonthlyThreshold || 2000;
  const [tempThreshold, setTempThreshold] = useState(thresholdConfig.toString());

  const totalRevenue = useMemo(() => {
    return sales.reduce((sum, s) => sum + s.grandTotal, 0);
  }, [sales]);

  const nonOpSummary = useMemo(() => {
    return summarizeNonOperationalExpenses({
      expenses,
      totalRevenue,
      monthlyThreshold: thresholdConfig,
    });
  }, [expenses, totalRevenue, thresholdConfig]);

  const activeCategories = expenseFormType === "operational" ? operatingCategories : nonOperatingCategories;

  const filtered = expenses.filter(e => {
    const isNonOp =
      e.type === "non-operational" ||
      nonOperatingCategories.some(c => c.id.toLowerCase() === (e.category || "").toLowerCase());
    const matchesType =
      filterType === "all" ||
      (filterType === "non-operational" && isNonOp) ||
      (filterType === "operational" && !isNonOp);

    const matchesSearch =
      e.category.toLowerCase().includes(search.toLowerCase()) ||
      e.note.toLowerCase().includes(search.toLowerCase());

    return matchesType && matchesSearch;
  });

  const handleCreateExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) return;

    const catObj = activeCategories.find(c => c.id === selectedCat) || activeCategories[0];

    addExpense({
      category: catObj.label,
      categoryBn: catObj.labelBn,
      amount: Number(amount),
      date: new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      paidFrom,
      note,
      type: expenseFormType,
    });

    setShowForm(false);
    setAmount("");
    setNote("");
  };

  const handleSaveThreshold = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(tempThreshold);
    if (!isNaN(val) && val > 0) {
      updateSettings({ nonOpExpenseMonthlyThreshold: val });
      setShowThresholdModal(false);
    }
  };

  // Group for breakdown pie
  const allCategoryTotals = useMemo(() => {
    const combined = [...operatingCategories, ...nonOperatingCategories];
    return combined
      .map(cat => {
        const sum = expenses
          .filter(e => e.category.toLowerCase() === cat.id.toLowerCase())
          .reduce((s, e) => s + e.amount, 0);
        return {
          name: isBn ? cat.labelBn : cat.label,
          value: sum,
          color: cat.color,
        };
      })
      .filter(c => c.value > 0);
  }, [expenses, isBn]);

  return (
    <div className="p-4 sm:p-6 space-y-5 pb-24 lg:pb-8 select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              aria-label={isBn ? "San Kɔ Akyi" : "Go back"}
              className="lg:hidden flex-shrink-0 w-9 h-9 rounded-full bg-nv-100 flex items-center justify-center text-ink active:bg-nv-200 cursor-pointer"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div>
            <h1 className="font-display font-bold text-base sm:text-lg text-ink">
              {isBn ? "Dukan Ka (Expenses)" : "Expenses & Cash Outflows"}
            </h1>
            <p className="text-[11px] text-ink/60">
              {isBn ? "Operating ne Non-Operating sika a woyii nyinaa" : "Track business operating costs alongside non-operational owner withdrawals"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowThresholdModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 border border-nv-200 rounded-xl text-xs font-semibold text-ink bg-white hover:bg-nv-50 transition-fast cursor-pointer"
            title="Configure Monthly Non-Op Threshold"
          >
            <Sliders size={14} />
            <span className="hidden sm:inline">Threshold: {formatTaka(thresholdConfig)}</span>
          </button>
          <button
            onClick={() => setShowForm(!showForm)}
            className="flex items-center gap-1.5 px-4 py-2 bg-em-700 hover:bg-em-800 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md transition-fast cursor-pointer"
          >
            <Plus size={16} />
            <span>{isBn ? "Ka Fa Ka Ho" : "Record Expense"}</span>
          </button>
        </div>
      </div>

      {/* Threshold Modal */}
      {showThresholdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl border border-nv-200 p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-nv-100">
              <h3 className="font-bold text-ink text-sm">Monthly Non-Op Expense Threshold</h3>
              <button onClick={() => setShowThresholdModal(false)} className="text-ink/60 hover:text-ink cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-ink/70">
              Receive a calm notification when your monthly personal / non-operational withdrawals approach or reach this limit.
            </p>
            <form onSubmit={handleSaveThreshold} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-ink block mb-1">Monthly Threshold (₵):</label>
                <input
                  type="number"
                  min="100"
                  required
                  value={tempThreshold}
                  onChange={e => setTempThreshold(e.target.value)}
                  className="w-full px-3 py-2 bg-nv-50 border border-nv-200 rounded-xl font-bold text-ink text-sm focus:border-em-600"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowThresholdModal(false)}
                  className="flex-1 py-2 border border-nv-200 rounded-xl text-xs font-semibold text-ink hover:bg-nv-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-em-700 hover:bg-em-800 text-white rounded-xl text-xs font-bold"
                >
                  Save Limit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Numerical KPI Cards (Featuring Non-Operational Expenses) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-nv-200">
          <div className="text-xs text-ink/70 font-medium mb-1">
            {isBn ? "Ka Nyinaa" : "Total Outflow"}
          </div>
          <div className="num text-lg sm:text-xl font-bold text-ink">
            {formatTaka(nonOpSummary.totalExpenses)}
          </div>
          <span className="text-[10px] text-ink/50">All recorded payments</span>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-sm border border-nv-200">
          <div className="text-xs text-ink/70 font-medium mb-1">
            {isBn ? "Dukan Mu Ka (Operating)" : "Operating Expenses"}
          </div>
          <div className="num text-lg sm:text-xl font-bold text-ink">
            {formatTaka(nonOpSummary.totalOperatingAmount)}
          </div>
          <span className="text-[10px] text-ink/50">Rent, staff, utilities</span>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-sm border border-nv-200">
          <div className="text-xs text-ink/70 font-medium mb-1">
            {isBn ? "Dukan Akyi Ka (Non-Op)" : "Non-Operational Outflow"}
          </div>
          <div className="num text-lg sm:text-xl font-bold text-purple-700">
            {formatTaka(nonOpSummary.totalNonOpAmount)}
          </div>
          <span className="text-[10px] text-ink/50">Family, school, personal</span>
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-sm border border-nv-200">
          <div className="text-xs text-ink/70 font-medium mb-1">
            {isBn ? "Non-Op % of Revenue" : "Non-Op % of Revenue"}
          </div>
          <div className="num text-lg sm:text-xl font-bold text-ink">
            {tNum(nonOpSummary.percentageOfRevenue)}%
          </div>
          <span className="text-[10px] text-ink/50">
            of {formatTaka(nonOpSummary.totalRevenue)} revenue
          </span>
        </div>
      </div>

      {/* Threshold Status Banner (Neutral, non-judgmental language) */}
      {nonOpSummary.isThresholdReached ? (
        <div className="p-3 sm:p-3.5 bg-red-50/80 border border-red-200 rounded-2xl flex items-center justify-between gap-3 text-xs text-red-900">
          <div className="flex items-center gap-2.5">
            <AlertCircle size={18} className="text-red-700 flex-shrink-0" />
            <div>
              <span className="font-bold block">Non-Operational Expense Threshold Reached</span>
              <span className="text-[11px] text-red-800">
                Non-operational withdrawals this month have reached {formatTaka(nonOpSummary.totalNonOpAmount)} (Configured limit: {formatTaka(nonOpSummary.threshold)}).
              </span>
            </div>
          </div>
        </div>
      ) : nonOpSummary.isThresholdApproached ? (
        <div className="p-3 sm:p-3.5 bg-amber-50/80 border border-amber-200 rounded-2xl flex items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2.5">
            <AlertCircle size={18} className="text-amber-700 flex-shrink-0" />
            <div>
              <span className="font-bold block">Approaching Non-Operational Limit</span>
              <span className="text-[11px] text-amber-800">
                Non-operational withdrawals are at {formatTaka(nonOpSummary.totalNonOpAmount)} of the {formatTaka(nonOpSummary.threshold)} monthly limit.
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Add Expense Form Modal / Inline Sheet */}
      {showForm && (
        <div className="bg-white rounded-2xl shadow-md border border-nv-200 p-5 animate-in fade-in zoom-in-95 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-nv-100">
            <h3 className="font-display font-bold text-ink text-base">
              {isBn ? "Kyerɛw Ka Foforɔ" : "Record Cash Expense or Outflow"}
            </h3>
            <button onClick={() => setShowForm(false)} className="text-ink/60 hover:text-ink cursor-pointer">
              <X size={18} />
            </button>
          </div>

          <form onSubmit={handleCreateExpense} className="space-y-4">
            {/* Expense Type Toggle: Operational vs Non-Operational */}
            <div className="p-1 bg-nv-100 rounded-xl flex items-center max-w-md">
              <button
                type="button"
                onClick={() => {
                  setExpenseFormType("operational");
                  setSelectedCat(operatingCategories[0].id);
                }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  expenseFormType === "operational" ? "bg-white text-ink shadow-2xs" : "text-ink/60"
                }`}
              >
                ● Business Operational
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpenseFormType("non-operational");
                  setSelectedCat(nonOperatingCategories[0].id);
                }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  expenseFormType === "non-operational" ? "bg-white text-purple-800 shadow-2xs" : "text-ink/60"
                }`}
              >
                ★ Non-Operational (Personal/Family)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs sm:text-sm">
              <div>
                <label className="block font-semibold text-ink mb-1">
                  {isBn ? "Nkyekyɛmu" : "Category"} *
                </label>
                <select
                  value={selectedCat}
                  onChange={e => setSelectedCat(e.target.value)}
                  className="w-full border border-nv-200 rounded-xl px-3 py-2 bg-white focus:border-em-500 font-medium text-xs sm:text-sm"
                >
                  {activeCategories.map(c => (
                    <option key={c.id} value={c.id}>
                      {isBn ? c.labelBn : c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-ink mb-1">
                  {isBn ? "Sika Dodoɔ (₵)" : "Amount (₵)"} *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  placeholder="0"
                  className="num w-full border border-nv-200 rounded-xl px-3 py-2 font-bold text-ink focus:border-em-500 text-xs sm:text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-ink mb-1">
                  {isBn ? "Wɔtua Firi Akawnt" : "Paid From Account"}
                </label>
                <select
                  value={paidFrom}
                  onChange={e => setPaidFrom(e.target.value)}
                  className="w-full border border-nv-200 rounded-xl px-3 py-2 bg-white focus:border-em-500 font-medium text-xs sm:text-sm"
                >
                  {accounts.map(a => (
                    <option key={a.id} value={a.name}>
                      {a.name} ({formatTaka(a.balance)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-ink mb-1">{isBn ? "Da" : "Date"}</label>
                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="w-full border border-nv-200 rounded-xl px-3 py-2 bg-white focus:border-em-500 font-medium text-xs sm:text-sm"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-semibold text-ink mb-1">
                  {isBn ? "Nkyerɛkyerɛmu / Nsɛm" : "Description / Purpose"}
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder={
                    expenseFormType === "non-operational"
                      ? "e.g. Term 1 school fees, family emergency, or home donation..."
                      : "e.g. Electricity bill or store logistics..."
                  }
                  className="w-full border border-nv-200 rounded-xl px-3 py-2 focus:border-em-500 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-2 border-t border-nv-100">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-5 py-2 border border-nv-200 rounded-xl font-semibold text-ink hover:bg-nv-50 cursor-pointer text-xs"
              >
                {isBn ? "Gyae (Cancel)" : "Cancel"}
              </button>
              <button
                type="submit"
                className="px-6 py-2 bg-em-700 hover:bg-em-800 text-white rounded-xl font-bold shadow-md cursor-pointer text-xs"
              >
                {isBn ? "Kora Ka No So" : "Save Outflow"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white p-3 rounded-2xl border border-nv-200 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-2.5">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={isBn ? "Hwehwɛ ka..." : "Search expenses..."}
            className="w-full pl-9 pr-3 py-1.5 bg-nv-50 border border-nv-200 rounded-xl text-xs text-ink focus:border-em-600 focus:outline-hidden"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto text-xs">
          {[
            { id: "all", label: isBn ? "Nyinaa" : "All Outflows" },
            { id: "operational", label: isBn ? "Dukan Ka (Operating)" : "Operating Only" },
            { id: "non-operational", label: isBn ? "Dukan Akyi (Non-Op)" : "Non-Operational" },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setFilterType(f.id as any)}
              className={`px-3 py-1.5 rounded-xl font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                filterType === f.id ? "bg-em-700 text-white" : "bg-nv-100 text-ink hover:bg-nv-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grid: Category Breakdown and Transactions Table */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Breakdown Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-nv-200 p-5 flex flex-col justify-between">
          <h3 className="font-display font-bold text-ink text-sm mb-3">
            {isBn ? "Ka Ahodoɔ Sɛdeɛ Ɛteɛ" : "Expenses by Category"}
          </h3>

          <div className="h-52 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={allCategoryTotals.length > 0 ? allCategoryTotals : [{ name: "None", value: 1, color: "#E2E8F0" }]}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {allCategoryTotals.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: any) => [formatTaka(Number(v)), ""]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="num text-xs text-ink/60">{isBn ? "Nyinaa" : "Total"}</span>
              <span className="num text-base font-bold text-ink">{formatTaka(nonOpSummary.totalExpenses)}</span>
            </div>
          </div>

          <div className="space-y-1.5 mt-2 max-h-48 overflow-y-auto">
            {allCategoryTotals.map(c => (
              <div key={c.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: c.color }} />
                  <span className="text-ink truncate">{c.name}</span>
                </div>
                <span className="num font-bold text-ink">{formatTaka(c.value)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Expenses Transactions Table */}
        <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-nv-200 overflow-hidden flex flex-col">
          <div className="p-4 border-b border-nv-100 flex items-center justify-between gap-3">
            <h3 className="font-display font-bold text-ink text-sm">
              {isBn ? "Dukan Ka Nsesaeɛ" : "Expense Transactions"}
            </h3>
            <span className="text-xs font-bold text-ink/60">
              {tNum(filtered.length)} entries
            </span>
          </div>

          <div className="divide-y divide-nv-100 overflow-y-auto max-h-96">
            {filtered.map(e => {
              const isNonOp =
                e.type === "non-operational" ||
                nonOperatingCategories.some(c => c.id.toLowerCase() === (e.category || "").toLowerCase());

              return (
                <div key={e.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-nv-50/70 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      isNonOp ? "bg-purple-50 text-purple-700" : "bg-nv-100 text-ink"
                    }`}>
                      <Receipt size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-ink">{e.category}</span>
                        {isNonOp ? (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                            Non-Operational
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-nv-100 text-ink/70">
                            Operating
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink/60 truncate">
                        {e.note || "No note recorded"} • {e.date} • {e.paidFrom}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 flex-shrink-0">
                    <span className="num font-bold text-sm text-ink">
                      {formatTaka(e.amount)}
                    </span>
                    <button
                      onClick={() => deleteExpense(e.id)}
                      className="text-nv-400 hover:text-red-600 p-1.5 rounded-lg hover:bg-nv-100 transition-colors cursor-pointer"
                      title="Delete entry"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}

            {filtered.length === 0 && (
              <div className="p-8 text-center text-ink/60 text-xs">
                No expense transactions match your selected filter.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
