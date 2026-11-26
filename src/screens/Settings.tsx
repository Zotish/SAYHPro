import { useState, ReactNode } from "react";
import { ChevronRight, Check } from "lucide-react";
import { BUSINESS_TYPES, GHANA_TAX_RATES, useApp } from "../context/AppContext";
import { toast } from "../components/Toast";
import BottomSheet from "../components/BottomSheet";
import { OPEN_INSTALL_EVENT, useInstallMode } from "../utils/pwaInstall";

interface SettingsProps {
  lang: "en" | "bn";
  setLang: (l: "en" | "bn") => void;
  onLogout?: () => void;
}

// One shared list (also used by onboarding) — includes restaurants, artisans and farmers
const businessTypes: string[] = BUSINESS_TYPES.map(b => b.label);

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";

function Toggle({ on, onChange, label: aria }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={aria}
      onClick={() => onChange(!on)}
      className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 cursor-pointer ${on ? "bg-em-600" : "bg-nv-300"}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${on ? "translate-x-5" : ""}`} />
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="px-4 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink/45">{title}</h3>
      <div className="bg-white rounded-2xl border border-nv-200 divide-y divide-nv-100 overflow-hidden">{children}</div>
    </section>
  );
}

function Row({ title, value, onClick, danger }: { title: string; value?: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className="w-full min-h-12 px-4 py-3 flex items-center gap-3 text-left hover:bg-nv-50 active:bg-nv-50 cursor-pointer">
      <span className={`text-sm whitespace-nowrap flex-shrink-0 ${danger ? "text-ink font-semibold" : "text-ink font-medium"}`}>{title}</span>
      <span className="flex-1 min-w-0 text-sm text-ink/50 truncate text-right">{value || ""}</span>
      {!danger && <ChevronRight size={16} className="text-ink/25 flex-shrink-0" />}
    </button>
  );
}

function ToggleRow({ title, hint, on, onChange }: { title: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="min-h-12 px-4 py-3 flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-ink">{title}</div>
        {hint ? <div className="text-xs text-ink/50 mt-0.5 truncate">{hint}</div> : null}
      </div>
      <Toggle on={on} onChange={onChange} label={title} />
    </div>
  );
}

export default function Settings({ lang, setLang, onLogout }: SettingsProps) {
  const { settings, updateSettings, resetToDefaultData, products, sales, customers, suppliers, purchases, expenses, accounts, employees } = useApp();
  const isBn = lang === "bn";
  const installMode = useInstallMode();

  const [sheet, setSheet] = useState<"shop" | "footer" | "tin" | "reset" | null>(null);

  // Shop details form (filled when the sheet opens)
  const [shopName, setShopName] = useState(settings.shopName);
  const [shopNameBn, setShopNameBn] = useState(settings.shopNameBn);
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [businessType, setBusinessType] = useState(settings.businessType);
  const [phone, setPhone] = useState(settings.phone);
  const [address, setAddress] = useState(settings.address);
  const [footer, setFooter] = useState(settings.receiptFooter || "");
  const [tin, setTin] = useState(settings.tin || "");

  const openShop = () => {
    setShopName(settings.shopName);
    setShopNameBn(settings.shopNameBn);
    setOwnerName(settings.ownerName);
    setBusinessType(settings.businessType);
    setPhone(settings.phone);
    setAddress(settings.address);
    setSheet("shop");
  };

  const saveShop = () => {
    if (!shopName.trim() || !ownerName.trim()) return;
    updateSettings({
      shopName: shopName.trim(),
      shopNameBn: shopNameBn.trim() || shopName.trim(),
      ownerName: ownerName.trim(),
      businessType,
      phone: phone.trim(),
      address: address.trim(),
    });
    setSheet(null);
  };

  const exportBackup = () => {
    try {
      const data = {
        app: "HAID",
        exportDate: new Date().toISOString(),
        settings,
        products,
        sales,
        customers,
        suppliers,
        purchases,
        expenses,
        accounts,
        employees,
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(settings.shopName || "shop").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast({ type: "success", title: isBn ? "Wɔde backup akɔ" : "Backup downloaded" });
    } catch {
      toast({ type: "error", title: isBn ? "Antumi" : "Backup failed" });
    }
  };

  return (
    <div className="p-3 sm:p-6 pb-6 lg:pb-8">
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Shop */}
        <button onClick={openShop} className="w-full bg-white rounded-2xl border border-nv-200 p-4 flex items-center gap-3.5 text-left hover:bg-nv-50 cursor-pointer">
          <div className="w-12 h-12 rounded-full bg-white border border-nv-200 text-ink/70 flex items-center justify-center text-base font-bold flex-shrink-0">
            {(settings.shopName || "?").trim().charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[15px] font-semibold text-ink truncate">{isBn ? settings.shopNameBn || settings.shopName : settings.shopName}</div>
            <div className="text-xs text-ink/55 truncate mt-0.5">{settings.ownerName}</div>
          </div>
          <ChevronRight size={16} className="text-ink/25 flex-shrink-0" />
        </button>

        <Group title={isBn ? "Dukan" : "Shop"}>
          <Row
            title={isBn ? "Adwuma" : "Business type"}
            value={(() => {
              const b = BUSINESS_TYPES.find(x => x.label === settings.businessType);
              const short = (t: string) => t.replace(/\s*\(.*\)$/, "").replace(/\s*\/.*$/, "");
              return b ? (isBn ? b.labelBn : short(b.label)) : short(settings.businessType || "");
            })()}
            onClick={openShop}
          />
          <Row title={isBn ? "Fon" : "Phone"} value={settings.phone} onClick={openShop} />
          <Row title={isBn ? "Beaeɛ" : "Address"} value={settings.address} onClick={openShop} />
        </Group>

        <Group title={isBn ? "App" : "App"}>
          <div className="min-h-12 px-4 py-2 flex items-center gap-3">
            <span className="flex-1 text-sm font-medium text-ink">{isBn ? "Kasa" : "Language"}</span>
            <div className="grid grid-cols-2 p-0.5 bg-nv-100 border border-nv-200 rounded-lg w-40 flex-shrink-0">
              {([
                { id: "en", label: "English" },
                { id: "bn", label: "Twi" },
              ] as const).map(l => (
                <button
                  key={l.id}
                  onClick={() => setLang(l.id)}
                  className={`py-1 rounded-md text-xs text-center cursor-pointer ${lang === l.id ? "bg-white text-ink font-semibold shadow-xs" : "text-ink font-medium"}`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
          <ToggleRow
            title={isBn ? "Akorae a ɛso aba fam" : "Low-stock alerts"}
            hint={isBn ? "Sɛ adeɛ ko min so a" : "When an item hits its minimum"}
            on={settings.lowStockAlerts !== false}
            onChange={v => updateSettings({ lowStockAlerts: v })}
          />
          <ToggleRow
            title={isBn ? "Tɔn nnyigyei" : "Sale sound"}
            hint={isBn ? "Nnyigyei bere a tɔn awie" : "Chime after each sale"}
            on={!!settings.soundEnabled}
            onChange={v => updateSettings({ soundEnabled: v })}
          />
          {installMode && <Row title={isBn ? "Fa app no hyɛ so" : "Install app"} onClick={() => window.dispatchEvent(new Event(OPEN_INSTALL_EVENT))} />}
        </Group>

        <Group title={isBn ? "Rasiid & takisi" : "Receipts & tax"}>
          <Row
            title={isBn ? "Rasiid ase asɛm" : "Receipt message"}
            value={settings.receiptFooter || "Thank you for shopping with us! Medaase!"}
            onClick={() => {
              setFooter(settings.receiptFooter || "Thank you for shopping with us! Medaase!");
              setSheet("footer");
            }}
          />
          <ToggleRow
            title={isBn ? "Wɔakyerɛw VAT wɔ GRA" : "VAT registered"}
            hint={`VAT ${GHANA_TAX_RATES.vat}%, NHIL ${GHANA_TAX_RATES.nhil}%, GETFund ${GHANA_TAX_RATES.getfund}%`}
            on={!!settings.vatRegistered}
            onChange={v => updateSettings({ vatRegistered: v })}
          />
          {settings.vatRegistered && (
            <Row
              title="TIN"
              value={settings.tin || (isBn ? "Ka ho" : "Add")}
              onClick={() => {
                setTin(settings.tin || "");
                setSheet("tin");
              }}
            />
          )}
        </Group>

        <Group title={isBn ? "Nsɛm" : "Data"}>
          <Row title={isBn ? "Twe backup" : "Download backup"} onClick={exportBackup} />
          <Row title={isBn ? "San hyɛ demo data aseɛ" : "Reset demo data"} onClick={() => setSheet("reset")} danger />
          {onLogout && <Row title={isBn ? "Pue" : "Sign out"} onClick={onLogout} danger />}
        </Group>
      </div>

      {/* ---------------- Shop details ---------------- */}
      <BottomSheet
        open={sheet === "shop"}
        onClose={() => setSheet(null)}
        title={isBn ? "Dukan ho nsɛm" : "Shop details"}
        footer={
          <button
            onClick={saveShop}
            disabled={!shopName.trim() || !ownerName.trim()}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 disabled:bg-nv-200 disabled:text-ink/40 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check size={18} /> {isBn ? "Kora" : "Save"}
          </button>
        }
      >
        <div className="space-y-4">
          <div>
            <label className={label}>{isBn ? "Dukan din" : "Shop name"}</label>
            <input value={shopName} onChange={e => setShopName(e.target.value)} className={field} />
          </div>
          <div>
            <label className={label}>
              {isBn ? "Dukan din (Twi)" : "Shop name in Twi"} <span className="font-normal text-ink/40">({isBn ? "sɛ ɛwɔ hɔ" : "optional"})</span>
            </label>
            <input value={shopNameBn} onChange={e => setShopNameBn(e.target.value)} className={field} />
          </div>
          <div>
            <label className={label}>{isBn ? "Wura din" : "Owner name"}</label>
            <input value={ownerName} onChange={e => setOwnerName(e.target.value)} className={field} />
          </div>
          <div>
            <label className={label}>{isBn ? "Adwuma ahosuo" : "Type of business"}</label>
            <select value={businessType} onChange={e => setBusinessType(e.target.value)} className={`${field} cursor-pointer`}>
              {!businessTypes.includes(businessType) && businessType && <option value={businessType}>{businessType}</option>}
              {businessTypes.map(b => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>{isBn ? "Fon nɔma" : "Phone"}</label>
            <input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} className={`${field} num`} />
          </div>
          <div>
            <label className={label}>{isBn ? "Beaeɛ" : "Address"}</label>
            <input value={address} onChange={e => setAddress(e.target.value)} className={field} />
          </div>
        </div>
      </BottomSheet>

      {/* ---------------- Receipt message ---------------- */}
      <BottomSheet
        open={sheet === "footer"}
        onClose={() => setSheet(null)}
        title={isBn ? "Rasiid ase asɛm" : "Receipt message"}
        footer={
          <button
            onClick={() => {
              updateSettings({ receiptFooter: footer.trim() });
              setSheet(null);
            }}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check size={18} /> {isBn ? "Kora" : "Save"}
          </button>
        }
      >
        <textarea
          rows={3}
          maxLength={120}
          value={footer}
          onChange={e => setFooter(e.target.value)}
          placeholder="Thank you for shopping with us! Medaase!"
          className="w-full px-3 py-2.5 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden resize-none"
        />
        <div className="text-right text-[11px] text-ink/40 mt-1">{footer.length}/120</div>
      </BottomSheet>

      {/* ---------------- TIN ---------------- */}
      <BottomSheet
        open={sheet === "tin"}
        onClose={() => setSheet(null)}
        title="TIN"
        footer={
          <button
            onClick={() => {
              updateSettings({ tin: tin.trim() });
              setSheet(null);
            }}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Check size={18} /> {isBn ? "Kora" : "Save"}
          </button>
        }
      >
        <input value={tin} onChange={e => setTin(e.target.value.toUpperCase())} placeholder="C0001234567" className={`${field} num`} />
      </BottomSheet>

      {/* ---------------- Reset ---------------- */}
      <BottomSheet
        open={sheet === "reset"}
        onClose={() => setSheet(null)}
        title={isBn ? "San hyɛ demo data aseɛ?" : "Reset demo data?"}
        footer={
          <div className="flex gap-2">
            <button onClick={() => setSheet(null)} className="flex-1 h-12 rounded-xl border border-nv-200 text-sm font-semibold text-ink hover:bg-nv-50 cursor-pointer">
              {isBn ? "Gyae" : "Cancel"}
            </button>
            <button
              onClick={() => {
                resetToDefaultData();
                setSheet(null);
              }}
              className="flex-1 h-12 rounded-xl bg-ink hover:bg-ink/85 text-white text-sm font-bold cursor-pointer"
            >
              {isBn ? "San hyɛ aseɛ" : "Reset"}
            </button>
          </div>
        }
      >
        <p className="text-sm text-ink/70 leading-relaxed">
          {isBn
            ? "Nnoɔma, tɔn, akawnt, atɔfoɔ ne ka nyinaa bɛsan akɔ demo mu. Wontumi nsan nnya deɛ wode kaa ho."
            : "All products, sales, accounts, customers and expenses go back to the demo data. Anything you added will be lost — download a backup first if you need it."}
        </p>
      </BottomSheet>
    </div>
  );
}
