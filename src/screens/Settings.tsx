import { useState } from "react";
import type { ComponentType, ReactNode } from "react";
import { ChevronRight, Cloud, Gift, Store, ReceiptText, Globe, Database, LogOut, LockKeyhole, MapPin, UserCheck } from "lucide-react";
import { BUSINESS_TYPES, GHANA_TAX_RATES, useApp } from "../context/AppContext";
import { toast } from "../components/Toast";
import CloudSheet, { useCloud } from "../components/CloudSheet";
import LoadBackupSheet from "../components/LoadBackupSheet";
import PlainPage, { plain } from "../components/PlainPage";
import PinSheet from "../components/PinSheet";
import PlainSheet, { BigField, Field, LongField, MainButton, NumberLine, Row as Line, Words, mainButton } from "../components/SheetKit";
import { getSession } from "../utils/auth";
import { backupName, backupText } from "../utils/backup";
import { openDisplay } from "../utils/customerDisplay";
import { downloadBlob } from "../utils/pdf";
import { OPEN_INSTALL_EVENT, useInstallMode } from "../utils/pwaInstall";
import { shopsFor } from "../utils/shops";
import { canGoDark, isDark, setDark } from "../utils/theme";
import { AT_RECOVERY } from "../utils/cloudWords";
import { useKept } from "../context/Trail";

interface SettingsProps {
  lang: "en" | "bn";
  setLang: (l: "en" | "bn") => void;
  setScreen: (s: string) => void;
  onLogout?: () => void;
  /** AT_RECOVERY: straight to the recovery code. */
  focusId?: number;
}

// One shared list (also used by onboarding) — includes restaurants, artisans and farmers
const businessTypes: string[] = BUSINESS_TYPES.map(b => b.label);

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

/** The icon a row may start with, drawn in the page's one green. */
type RowIcon = ComponentType<{ size?: number; strokeWidth?: number }>;

/** A phone with an arrow down into it: put the app on this phone. Drawn like the lucide icons beside it. */
function InstallIcon({ size = 24, strokeWidth = 2 }: { size?: number; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <rect x="6.5" y="2.5" width="11" height="19" rx="2" />
      <path d="M12 7v7M9.5 11.5 12 14l2.5-2.5" />
    </svg>
  );
}

function Row({ title, value, onClick, quiet, icon: Icon }: { title: string; value?: string; onClick: () => void; quiet?: boolean; icon?: RowIcon }) {
  return (
    <button onClick={onClick} className="w-full min-h-12 py-3 flex items-center gap-3 border-b border-nv-100 text-left cursor-pointer">
      {Icon && (
        <span className="flex-shrink-0 text-em-700" aria-hidden>
          <Icon size={20} strokeWidth={1.8} />
        </span>
      )}
      <span className="text-[15px] text-ink whitespace-nowrap flex-shrink-0">{title}</span>
      <span className="flex-1 min-w-0 text-[13px] text-ink/55 truncate text-right">{value || ""}</span>
      {!quiet && <ChevronRight size={15} className="text-ink/30 flex-shrink-0" />}
    </button>
  );
}

/** A few rows under a short name of their own. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className={plain.section}>{title}</h2>
      <div className={plain.list}>{children}</div>
    </section>
  );
}

function ToggleRow({ title, hint, on, onChange }: { title: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="min-h-12 py-3 flex items-center gap-3 border-b border-nv-100">
      <div className="flex-1 min-w-0">
        <div className="text-[15px] text-ink">{title}</div>
        {hint ? <div className="text-[13px] text-ink/55 mt-0.5 truncate">{hint}</div> : null}
      </div>
      <Toggle on={on} onChange={onChange} label={title} />
    </div>
  );
}

export default function Settings({ lang, setLang, setScreen, onLogout, focusId }: SettingsProps) {
  const { settings, updateSettings, user, setUser, lock, ownShop, resetToDefaultData, startEmpty, allRecords, employees, tNum } = useApp();
  const isBn = lang === "bn";
  const installMode = useInstallMode();
  const cloud = useCloud();
  const cloudWord = {
    off: isBn ? "Ɛnni so" : "Off", busy: isBn ? "Ɛrekora…" : "Saving…", saved: isBn ? "Ɛso" : "On", signin: isBn ? "Wura mu bio" : "Sign in again",
    offline: cloud.waiting ? (isBn ? `${tNum(cloud.waiting)} retwɛn` : `${tNum(cloud.waiting)} waiting`) : isBn ? "Ɛso" : "On",
  }[cloud.status];

  // Someone on the staff may be let in here, but not to the data and to who may do what
  const isOwner = user?.id === "owner";

  // Opened for the recovery code: once, not again when this page is come back to
  const [atRecovery, setAtRecovery] = useKept("settings.recovery", focusId === AT_RECOVERY);
  const [sheet, setSheet] = useState<"shop" | "app" | "points" | "tax" | "data" | "footer" | "tin" | "reset" | "empty" | "load" | "staff" | "pin" | "cloud" | null>(atRecovery ? "cloud" : null);
  const withPin = employees.filter(e => e.pin && e.status === "active").length;
  // Stays on while the number is typed over, and is empty for a moment
  const [pointsOn, setPointsOn] = useState(!!settings.pointsPct);
  const setPoints = (on: boolean) => {
    setPointsOn(on);
    updateSettings({ pointsPct: on ? 1 : 0 });
  };
  const [dark, setDarkOn] = useState(isDark);
  /** A second screen, turned to the customer, is something of a computer. */
  const isComputer = window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches;
  const showDisplay = () => {
    if (!openDisplay(settings.shopName, lang))
      toast({ type: "warning", title: isBn ? "Ma pop-up kwan" : "Allow pop-ups for this page" });
  };
  const setStaffLogin = (on: boolean) => {
    // The owner needs a PIN of their own before anybody is asked for one
    if (on && !settings.ownerPin) return setSheet("pin");
    setUser("owner");
    updateSettings({ staffLogin: on });
  };

  // Shop details form (filled when the sheet opens)
  const [shopName, setShopName] = useState(settings.shopName);
  const [shopNameBn, setShopNameBn] = useState(settings.shopNameBn);
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [businessType, setBusinessType] = useState(settings.businessType);
  const [pickingType, setPickingType] = useState(false);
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
    setPickingType(false);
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
      downloadBlob(new Blob([backupText(allRecords())], { type: "application/json" }), backupName(settings.shopName));
      toast({ type: "success", title: isBn ? "Wɔde backup akɔ" : "Backup downloaded" });
    } catch {
      toast({ type: "error", title: isBn ? "Antumi" : "Backup not saved", again: exportBackup });
    }
  };

  const businessTypeText = (() => {
    const found = BUSINESS_TYPES.find(x => x.label === settings.businessType);
    const short = (t: string) => t.replace(/\s*\(.*\)$/, "").replace(/\s*\/.*$/, "");
    return found ? (isBn ? found.labelBn : short(found.label)) : short(settings.businessType || "");
  })();
  const defaultFooter = "Thank you for shopping with us! Medaase!";

  /** The two buttons under a question that cannot be answered by accident. */
  const sure = (yes: string, onYes: () => void) => (
    <div className="flex gap-2">
      <button onClick={() => setSheet(null)} className={`${plain.side} flex-1`}>
        {isBn ? "Gyae" : "Cancel"}
      </button>
      <button onClick={onYes} className="flex-1 h-12 rounded-xl bg-ink hover:bg-ink/85 text-white text-[15px] font-medium cursor-pointer">
        {yes}
      </button>
    </div>
  );

  return (
    <PlainPage>
      {/* The shop */}
      <button onClick={openShop} className="w-full flex items-center justify-between gap-3 text-left cursor-pointer">
        <span className="flex items-center gap-3 min-w-0">
          <span className={plain.avatar}>{(settings.shopName || "?").trim().charAt(0).toUpperCase()}</span>
          <span className="min-w-0">
            <span className="block text-[15px] font-medium text-ink truncate">{isBn ? settings.shopNameBn || settings.shopName : settings.shopName}</span>
            <span className={`block truncate ${plain.sub}`}>{settings.ownerName}</span>
          </span>
        </span>
        <ChevronRight size={15} className="text-ink/30 flex-shrink-0" />
      </button>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:gap-x-10 lg:items-start">
        {/* What belongs to the shop: it prints on every receipt */}
        <Group title={isBn ? "Wo dukan" : "Your shop"}>
          <Row icon={Store} title={isBn ? "Dukan" : "Shop"} value={businessTypeText} onClick={openShop} />
          <Row
            icon={ReceiptText}
            title={isBn ? "Rasiid & takisi" : "Receipts & tax"}
            value={settings.vatRegistered ? (isBn ? "VAT wɔ so" : "VAT on") : isBn ? "VAT nni so" : "VAT off"}
            onClick={() => setSheet("tax")}
          />
          <Row
            icon={Gift}
            title="Points"
            value={settings.pointsPct ? (isBn ? "Ɛso" : "On") : isBn ? "Ɛnni so" : "Off"}
            onClick={() => {
              setPointsOn(!!settings.pointsPct);
              setSheet("points");
            }}
          />
          {isOwner && (
            <Row
              icon={UserCheck}
              title={isBn ? "Adwumayɛfoɔ PIN" : "Staff login"}
              value={settings.staffLogin ? (isBn ? "Ɛso" : "On") : isBn ? "Ɛnni so" : "Off"}
              onClick={() => setSheet("staff")}
            />
          )}
          {isOwner && <Row icon={MapPin} title={isBn ? "Dukan ahodoɔ" : "Shops"} value={tNum(shopsFor(getSession()).length)} onClick={() => setScreen("shops")} />}
          {isOwner && <Row icon={Cloud} title="Cloud" value={cloudWord} onClick={() => setSheet("cloud")} />}
        </Group>

        {/* What belongs to this phone: language, sounds, the backup file, the app itself */}
        <Group title={isBn ? "Saa fon yi" : "This phone"}>
          <Row icon={Globe} title="App" value={lang === "bn" ? "Twi" : "English"} onClick={() => setSheet("app")} />
          {isOwner && <Row icon={Database} title={isBn ? "Nsɛm" : "Data"} value="Backup" onClick={() => setSheet("data")} />}
          {installMode && (
            <Row
              icon={InstallIcon}
              title={isBn ? "Fa app no hyɛ so" : "Install app"}
              onClick={() => window.dispatchEvent(new Event(OPEN_INSTALL_EVENT))}
            />
          )}
        </Group>
      </div>

      {settings.staffLogin && (
        <button onClick={lock} className="self-start -my-2 h-11 pr-3 flex items-center gap-3 text-[15px] text-ink cursor-pointer">
          <LockKeyhole size={20} strokeWidth={1.8} className="flex-shrink-0" aria-hidden />
          {isBn ? "Sesa onipa" : "Switch user"}
        </button>
      )}
      {onLogout && isOwner && (
        <button onClick={onLogout} className="self-start -my-2 h-11 pr-3 flex items-center gap-3 text-[15px] text-ink/60 hover:text-ink cursor-pointer">
          <LogOut size={20} strokeWidth={1.8} className="flex-shrink-0" aria-hidden />
          {isBn ? "Pue" : "Sign out"}
        </button>
      )}

      {/* ---------------- App ---------------- */}
      {sheet === "app" ? (
        <PlainSheet isBn={isBn} onClose={() => setSheet(null)} title="App">
          <div className="flex items-end justify-between gap-4 border-b border-nv-100">
            <span className="py-3 text-[15px] text-ink">{isBn ? "Kasa" : "Language"}</span>
            <div className="-mb-px">
              <Words
                items={[
                  { id: "en", label: "English" },
                  { id: "bn", label: "Twi" },
                ]}
                value={lang}
                onChange={setLang}
              />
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
          {canGoDark() ? (
            <ToggleRow
              title={isBn ? "Sum ahosuo" : "Dark theme"}
              on={dark}
              onChange={on => {
                setDark(on);
                setDarkOn(on);
              }}
            />
          ) : null}
          {isComputer ? <Row title={isBn ? "Otɔfoɔ screen" : "Customer display"} onClick={showDisplay} /> : null}
        </PlainSheet>
      ) : null}

      {/* ---------------- Points ---------------- */}
      {sheet === "points" ? (
        <PlainSheet isBn={isBn} onClose={() => setSheet(null)} title="Points">
          <ToggleRow title={isBn ? "Ma atɔfoɔ points" : "Give points"} on={pointsOn} onChange={setPoints} />
          {pointsOn ? (
            <>
              <NumberLine
                label={isBn ? "Points wɔ ₵100 so" : "Points for each ₵100"}
                count
                value={settings.pointsPct || 0}
                onChange={n => updateSettings({ pointsPct: Math.min(100, n) })}
              />
              <Line label={isBn ? "Point 1 tua" : "1 point pays"}>₵1</Line>
            </>
          ) : null}
        </PlainSheet>
      ) : null}

      {/* ---------------- Receipts & tax ---------------- */}
      {sheet === "tax" ? (
        <PlainSheet isBn={isBn} onClose={() => setSheet(null)} title={isBn ? "Rasiid & takisi" : "Receipts & tax"}>
          <Row
            title={isBn ? "Rasiid ase asɛm" : "Receipt message"}
            value={settings.receiptFooter || defaultFooter}
            onClick={() => {
              setFooter(settings.receiptFooter || defaultFooter);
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
        </PlainSheet>
      ) : null}

      {/* ---------------- Staff login ---------------- */}
      {sheet === "staff" ? (
        <PlainSheet isBn={isBn} onClose={() => setSheet(null)} title={isBn ? "Adwumayɛfoɔ PIN" : "Staff login"}>
          <ToggleRow title={isBn ? "Bisa PIN" : "Ask for a PIN"} on={!!settings.staffLogin} onChange={setStaffLogin} />
          {settings.ownerPin && <Row title={isBn ? "Wo PIN" : "Your PIN"} value={isBn ? "Sesa" : "Change"} onClick={() => setSheet("pin")} />}
          <Row
            title={isBn ? "Adwumayɛfoɔ" : "Staff"}
            value={isBn ? `${withPin} wɔ PIN` : `${withPin} of ${employees.length} have a PIN`}
            onClick={() => setScreen("employees")}
          />
        </PlainSheet>
      ) : null}
      {sheet === "pin" && (
        <PinSheet
          isBn={isBn}
          title={isBn ? "Wo PIN" : "Your PIN"}
          onClose={() => setSheet(null)}
          onBack={() => setSheet("staff")}
          onDone={ownerPin => {
            setUser("owner");
            updateSettings({ ownerPin, staffLogin: true });
            setSheet("staff");
          }}
        />
      )}

      {/* ---------------- Data ---------------- */}
      {sheet === "data" ? (
        <PlainSheet isBn={isBn} onClose={() => setSheet(null)} title={isBn ? "Nsɛm" : "Data"}>
          <Row title={isBn ? "Twe backup" : "Download backup"} onClick={exportBackup} />
          <Row title={isBn ? "Fa backup san ba" : "Load backup"} onClick={() => setSheet("load")} />
          {!ownShop && <Row title={isBn ? "San hyɛ demo data aseɛ" : "Reset demo data"} onClick={() => setSheet("reset")} />}
          {!ownShop && <Row title={isBn ? "Fiti aseɛ foforɔ" : "Start with an empty shop"} onClick={() => setSheet("empty")} />}
        </PlainSheet>
      ) : null}
      {sheet === "load" && <LoadBackupSheet isBn={isBn} onClose={() => setSheet(null)} onBack={() => setSheet("data")} />}

      {/* ---------------- Cloud ---------------- */}
      {sheet === "cloud" && (
        <CloudSheet
          isBn={isBn}
          first={atRecovery ? "recovery" : "main"}
          onClose={() => {
            setAtRecovery(false);
            setSheet(null);
          }}
          onStaffLogin={() => setSheet("staff")}
        />
      )}

      {/* ---------------- Shop details ---------------- */}
      {sheet === "shop" ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setSheet(null)}
          title={isBn ? "Dukan ho nsɛm" : "Shop details"}
          footer={
            <MainButton
              isBn={isBn}
              onClick={saveShop}
              need={!shopName.trim() ? (isBn ? "Dukan din" : "Shop name") : !ownerName.trim() && (isBn ? "Wura din" : "Owner name")}
            >
              {isBn ? "Kora" : "Save"}
            </MainButton>
          }
          list={
            pickingType
              ? {
                  title: isBn ? "Adwuma ahosuo" : "Type of business",
                  value: businessType,
                  items: [...(businessType && !businessTypes.includes(businessType) ? [businessType] : []), ...businessTypes].map(b => ({ id: b, label: b })),
                  onPick: b => {
                    setBusinessType(b);
                    setPickingType(false);
                  },
                }
              : null
          }
          onPickClose={() => setPickingType(false)}
        >
          <Field label={isBn ? "Dukan din" : "Shop name"} value={shopName} onChange={setShopName} />
          <Field label={isBn ? "Dukan din (Twi)" : "Shop name in Twi"} value={shopNameBn} onChange={setShopNameBn} placeholder={isBn ? "sɛ ɛwɔ hɔ" : "optional"} />
          <Field label={isBn ? "Wura din" : "Owner name"} value={ownerName} onChange={setOwnerName} />
          <Line label={isBn ? "Adwuma ahosuo" : "Type of business"} onClick={() => setPickingType(true)}>
            {businessType}
          </Line>
          <Field label={isBn ? "Fon nɔma" : "Phone"} type="tel" value={phone} onChange={setPhone} />
          <Field label={isBn ? "Beaeɛ" : "Address"} value={address} onChange={setAddress} end />
        </PlainSheet>
      ) : null}

      {/* ---------------- Receipt message ---------------- */}
      {sheet === "footer" ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setSheet(null)}
          onBack={() => setSheet("tax")}
          title={isBn ? "Rasiid ase asɛm" : "Receipt message"}
          footer={
            <button
              onClick={() => {
                updateSettings({ receiptFooter: footer.trim() });
                setSheet("tax");
              }}
              className={mainButton}
            >
              {isBn ? "Kora" : "Save"}
            </button>
          }
        >
          <div className="pt-1 pb-2 border-b border-nv-200 focus-within:border-em-700">
            <LongField
              name={isBn ? "Rasiid ase asɛm" : "Receipt message"}
              value={footer}
              onChange={text => setFooter(text.slice(0, 120))}
              placeholder="Thank you for shopping with us! Medaase!"
              autoFocus
              className="text-[15px] leading-6"
            />
          </div>
          <div className="num text-right text-xs text-ink/55 mt-1.5">{footer.length}/120</div>
        </PlainSheet>
      ) : null}

      {/* ---------------- TIN ---------------- */}
      {sheet === "tin" ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setSheet(null)}
          onBack={() => setSheet("tax")}
          title="TIN"
          footer={
            <button
              onClick={() => {
                updateSettings({ tin: tin.trim() });
                setSheet("tax");
              }}
              className={mainButton}
            >
              {isBn ? "Kora" : "Save"}
            </button>
          }
        >
          <BigField name="TIN" value={tin} onChange={text => setTin(text.toUpperCase())} placeholder="C0001234567" autoFocus />
        </PlainSheet>
      ) : null}

      {/* ---------------- Reset ---------------- */}
      {sheet === "reset" ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setSheet(null)}
          onBack={() => setSheet("data")}
          title={isBn ? "San hyɛ demo data aseɛ?" : "Reset demo data?"}
          footer={sure(isBn ? "San hyɛ aseɛ" : "Reset", () => {
            resetToDefaultData();
            setSheet(null);
          })}
        >
          <p className="text-[15px] leading-relaxed text-ink/70">
            {isBn
              ? "Nnoɔma, tɔn, akawnt, atɔfoɔ ne ka nyinaa bɛsan akɔ demo mu. Wontumi nsan nnya deɛ wode kaa ho."
              : "All products, sales, accounts, customers and expenses go back to the demo data. Anything you added will be lost — download a backup first if you need it."}
          </p>
        </PlainSheet>
      ) : null}

      {/* ---------------- Start empty ---------------- */}
      {sheet === "empty" ? (
        <PlainSheet
          isBn={isBn}
          onClose={() => setSheet(null)}
          onBack={() => setSheet("data")}
          title={isBn ? "Fiti aseɛ foforɔ?" : "Start with an empty shop?"}
          footer={sure(isBn ? "Fiti aseɛ" : "Start empty", () => {
            const undo = startEmpty({ ...settings });
            toast({ type: "success", title: isBn ? "Dukan no da mpan" : "The shop is empty", undo, undone: "Demo data is back" });
            setSheet(null);
          })}
        >
          <p className="text-[15px] leading-relaxed text-ink/70">
            {isBn ? "Demo nneɛma, tɔn, atɔfoɔ ne sika nyinaa bɛfi hɔ. Wo dukan din ne wo nɔma bɛka hɔ." : "The demo items, sales, customers and money go. The shop's name and number stay."}
          </p>
        </PlainSheet>
      ) : null}
    </PlainPage>
  );
}
