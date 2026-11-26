import { useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { BUSINESS_TYPES, useApp } from "../context/AppContext";

interface OnboardingProps {
  lang: "en" | "bn";
  setLang: (l: "en" | "bn") => void;
  onComplete: () => void;
  /** Verified sign-up number. When set, language and phone are already known: setup is just the shop details. */
  phone?: string;
}

const field =
  "w-full h-11 px-3 bg-nv-50 border border-nv-200 rounded-xl text-sm text-ink focus:bg-white focus:border-em-600 focus:outline-hidden";
const label = "block text-xs font-semibold text-ink/70 mb-1.5";
type StepKey = "welcome" | "shop" | "business" | "done";

/**
 * First-run setup: language → shop details → business type → done.
 * Language comes first so every later step is already in the right language.
 * After phone sign-up it is only the shop details screen.
 */
export default function Onboarding({ lang, setLang, onComplete, phone: verifiedPhone }: OnboardingProps) {
  const { updateSettings } = useApp();
  const isBn = lang === "bn";

  // After phone sign-up it's one screen; business type defaults to Provisions (change it later in Settings)
  const steps: StepKey[] = verifiedPhone ? ["shop"] : ["welcome", "shop", "business", "done"];
  const TOTAL = steps.length;
  const [step, setStep] = useState(1);
  const key = steps[step - 1];
  const [shopName, setShopName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState(verifiedPhone || "");
  const [address, setAddress] = useState("");
  const [type, setType] = useState<string>(BUSINESS_TYPES[0].label);

  const typeInfo = BUSINESS_TYPES.find(b => b.label === type);
  const canContinue =
    key !== "shop" || (shopName.trim().length > 0 && (verifiedPhone ? ownerName.trim().length > 0 : phone.trim().length > 0));

  const finish = () => {
    updateSettings({
      shopName: shopName.trim(),
      phone: phone.trim(),
      address: address.trim(),
      businessType: type,
      ...(verifiedPhone ? { ownerName: ownerName.trim() } : {}),
    });
    onComplete();
  };

  const titles: Record<StepKey, { en: string; bn: string }> = {
    welcome: { en: "Welcome to HAID", bn: "Akwaaba kɔ HAID" },
    shop: { en: "Your shop", bn: "Wo dukan" },
    business: { en: "Your business", bn: "Wo adwuma" },
    done: { en: "You're all set", bn: "Woawie" },
  };

  return (
    <div className="min-h-screen bg-nv-50 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl border border-nv-200 shadow-sm overflow-hidden flex flex-col max-h-[calc(100vh-2rem)]">
        {/* Progress */}
        <div className="px-5 sm:px-6 pt-5 space-y-3">
          {TOTAL > 1 && (
          <div className="flex items-center gap-2">
            {step > 1 && key !== "done" ? (
              <button
                onClick={() => setStep(s => s - 1)}
                aria-label={isBn ? "San kɔ akyi" : "Back"}
                className="w-9 h-9 -ml-1.5 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 cursor-pointer flex-shrink-0"
              >
                <ArrowLeft size={18} />
              </button>
            ) : null}
            <div className="flex-1 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${TOTAL}, minmax(0, 1fr))` }}>
              {Array.from({ length: TOTAL }, (_, i) => (
                <div key={i} className={`h-1.5 rounded-full ${i < step ? "bg-em-600" : "bg-nv-200"}`} />
              ))}
            </div>
            <span className="text-xs text-ink/55 whitespace-nowrap ml-1">
              {isBn ? "Anammɔn" : "Step"} <span className="num font-bold text-ink">{step}/{TOTAL}</span>
            </span>
          </div>
          )}
          <h1 className="font-display font-bold text-xl text-ink">{isBn ? titles[key].bn : titles[key].en}</h1>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4">
          {/* 1. Welcome + language */}
          {key === "welcome" && (
            <div className="space-y-4">
              <p className="text-sm text-ink/70">
                {isBn ? "Tɔn, aka, sika ne akorae wɔ app baako mu." : "Sales, dues, money and stock in one app."}
              </p>
              <div>
                <div className={label}>{isBn ? "Kasa" : "Language"}</div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: "en", name: "English" },
                    { id: "bn", name: "Twi (Akan)" },
                  ] as const).map(l => (
                    <button
                      key={l.id}
                      onClick={() => setLang(l.id)}
                      className={`h-12 rounded-xl border text-sm font-semibold cursor-pointer flex items-center justify-center gap-2 ${
                        lang === l.id ? "border-em-600 bg-em-50 text-ink" : "border-nv-200 text-ink hover:bg-nv-50"
                      }`}
                    >
                      {lang === l.id && <Check size={15} className="text-em-700" />}
                      {l.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-nv-200 px-3.5 py-3 text-sm">
                <span className="text-ink/60">{isBn ? "Sika" : "Currency"}</span>
                <span className="font-semibold text-ink">₵ Ghana Cedi</span>
              </div>
            </div>
          )}

          {/* 2. Shop */}
          {key === "shop" && (
            <div className="space-y-3.5">
              <div>
                <label className={label}>{isBn ? "Dukan din" : "Shop name"}</label>
                <input value={shopName} onChange={e => setShopName(e.target.value)} className={field} placeholder="Kofi Provisions" autoFocus />
              </div>
              {verifiedPhone ? (
                <div>
                  <label className={label}>{isBn ? "Wo din" : "Your name"}</label>
                  <input value={ownerName} onChange={e => setOwnerName(e.target.value)} className={field} placeholder="Kofi Boateng" autoComplete="name" />
                </div>
              ) : (
                <div>
                  <label className={label}>{isBn ? "Fon" : "Phone"}</label>
                  <input type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} className={field} placeholder="024 412 3456" />
                </div>
              )}
              <div>
                <label className={label}>{isBn ? "Beaeɛ (sɛ wopɛ)" : "Address (optional)"}</label>
                <input value={address} onChange={e => setAddress(e.target.value)} className={field} placeholder="Oxford Street, Osu, Accra" />
              </div>
            </div>
          )}

          {/* 3. Business type */}
          {key === "business" && (
            <div className="grid grid-cols-2 gap-2">
              {BUSINESS_TYPES.map(b => {
                const on = type === b.label;
                return (
                  <button
                    key={b.id}
                    onClick={() => setType(b.label)}
                    className={`min-h-14 px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer ${
                      on ? "border-em-600 bg-em-50" : "border-nv-200 hover:bg-nv-50"
                    }`}
                  >
                    <span className="text-xl flex-shrink-0" aria-hidden>
                      {b.emoji}
                    </span>
                    <span className="text-xs font-semibold text-ink leading-snug">{isBn ? b.labelBn : b.label.replace(/\s*\(.*\)$/, "")}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 4. Done */}
          {key === "done" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-nv-200 divide-y divide-nv-100">
                {[
                  { l: isBn ? "Dukan" : "Shop", v: shopName },
                  { l: isBn ? "Fon" : "Phone", v: phone },
                  { l: isBn ? "Adwuma" : "Business", v: typeInfo ? (isBn ? typeInfo.labelBn : typeInfo.label.replace(/\s*\(.*\)$/, "")) : type },
                  { l: isBn ? "Kasa" : "Language", v: isBn ? "Twi (Akan)" : "English" },
                ].map(r => (
                  <div key={r.l} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm">
                    <span className="text-ink/60">{r.l}</span>
                    <span className="font-semibold text-ink text-right truncate">{r.v}</span>
                  </div>
                ))}
              </div>
              <button onClick={() => setStep(2)} className="text-xs font-semibold text-ink/60 hover:text-ink cursor-pointer">
                {isBn ? "Sesa" : "Change details"}
              </button>
            </div>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-nv-100">
          <button
            onClick={() => (step < TOTAL ? setStep(s => s + 1) : finish())}
            disabled={!canContinue}
            className="w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {key === "welcome" ? (isBn ? "Fi ase" : "Get started") : step < TOTAL ? (isBn ? "Toa so" : "Continue") : isBn ? "Bue me dukan" : "Open my shop"}
          </button>
        </div>
      </div>
    </div>
  );
}
