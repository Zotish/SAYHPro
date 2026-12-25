import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Eye, EyeOff, Fingerprint } from "lucide-react";
import { useApp, type UserId } from "../context/AppContext";
import { useBack } from "../context/Trail";
import PinPad from "../components/PinPad";
import { plain } from "../components/PlainPage";
import { mainButton } from "../components/SheetKit";
import { initialsOf } from "../utils/avatar";
import { checkPassword, getSession, hasPasskey, hasPassword, loginWithPasskey } from "../utils/auth";
import { PIN_LENGTH, pinFits, waitAfter } from "../utils/rights";
import { openShopId } from "../utils/shopStore";
import { inCloud, isPassword } from "../sync/cloud";

interface StaffLoginProps {
  lang: "en" | "bn";
  /** The owner forgot the password too: back to the sign-in with the phone number. */
  onForgot: () => void;
}

// ---------- Wrong PINs, kept so that closing the app does not clear them ----------

interface Tries {
  wrong: number;
  until: number;
}
const triesKey = () => `haid-pin-tries:${openShopId()}`;
const readTries = (): Record<string, Tries> => {
  try {
    return JSON.parse(localStorage.getItem(triesKey()) || "{}") || {};
  } catch {
    return {};
  }
};
const saveTries = (who: UserId, tries: Tries | null) => {
  const all = readTries();
  if (tries) all[String(who)] = tries;
  else delete all[String(who)];
  try {
    localStorage.setItem(triesKey(), JSON.stringify(all));
  } catch {
    /* counted again from here */
  }
};

/** Who is using the app: a name, then a PIN. The owner's password and fingerprint work too. */
export default function StaffLogin({ lang, onForgot }: StaffLoginProps) {
  const { settings, employees, setUser } = useApp();
  const isBn = lang === "bn";
  const [who, setWho] = useState<UserId | null>(null);
  const [withPassword, setWithPassword] = useState(false);
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState(false);
  /** The password is checked by the server, and it cannot be reached. */
  const [noServer, setNoServer] = useState(false);
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(Date.now());

  const account = getSession() || "";
  /** On a phone that was let in with a code the password is only known to the server. */
  const byServer = !hasPassword(account) && inCloud(account);
  const people = [
    { id: "owner" as UserId, name: settings.ownerName || (isBn ? "Wura" : "Owner"), role: isBn ? "Wura" : "Owner", photo: undefined as string | undefined },
    ...employees.filter(e => e.pin && e.status === "active").map(e => ({ id: e.id as UserId, name: isBn ? e.nameBn : e.name, role: isBn ? e.roleBn : e.role, photo: e.photo })),
  ];
  const person = people.find(x => x.id === who);
  const wait = Math.max(0, Math.ceil((until - now) / 1000));

  useEffect(() => {
    if (until <= Date.now()) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [until]);

  const pick = (id: UserId | null) => {
    setWho(id);
    setPin("");
    setPassword("");
    setWrong(false);
    setNoServer(false);
    setNow(Date.now());
    setUntil(id === null ? 0 : readTries()[String(id)]?.until || 0);
    setWithPassword(id === "owner" && !settings.ownerPin);
  };
  useBack(person ? 1 : 0, () => pick(null));

  const enter = () => {
    if (who === null) return;
    saveTries(who, null);
    setUser(who);
  };
  const miss = () => {
    if (who === null) return;
    const tries = (readTries()[String(who)]?.wrong || 0) + 1;
    const next = waitAfter(tries) ? Date.now() + waitAfter(tries) * 1000 : 0;
    saveTries(who, { wrong: tries, until: next });
    setWrong(true);
    setNow(Date.now());
    setUntil(next);
  };
  const typePin = (value: string) => {
    setPin(value);
    setWrong(false);
    if (value.length < PIN_LENGTH || !person) return;
    // The last dot is seen filled before anything happens
    window.setTimeout(() => {
      setPin("");
      if (pinFits(value, who === "owner" ? settings.ownerPin : employees.find(e => e.id === who)?.pin)) enter();
      else miss();
    }, 140);
  };
  const typePassword = async () => {
    if (!password || wait) return;
    setNoServer(false);
    const right = byServer ? await isPassword(password).catch(() => null) : await checkPassword(account, password);
    if (right) enter();
    else if (right === null) setNoServer(true);
    else {
      setPassword("");
      miss();
      field.current?.focus();
    }
  };
  const useFinger = async () => {
    if (await loginWithPasskey(account)) enter();
  };

  const face = (p: (typeof people)[number], size: string) =>
    p.photo ? (
      <img src={p.photo} alt="" className={`${size} rounded-full object-cover border border-nv-200 flex-shrink-0`} />
    ) : (
      <span className={`${size} rounded-full bg-white border border-nv-200 flex items-center justify-center font-medium text-ink/70 flex-shrink-0`}>{initialsOf(p.name)}</span>
    );
  const link = "text-[13px] font-medium text-em-700 hover:text-em-800 cursor-pointer py-1.5";
  const note = wait > 0 ? (isBn ? `Twɛn ${wait}s` : `Wait ${wait} s`) : noServer ? (isBn ? "Network nni hɔ" : "No connection") : wrong ? (withPassword ? (isBn ? "Password no nyɛ" : "Wrong password") : isBn ? "PIN no nyɛ" : "Wrong PIN") : "";

  return (
    <main className="min-h-screen bg-white flex flex-col">
      <div className="w-full max-w-sm mx-auto flex-1 flex flex-col px-5 pt-[calc(env(safe-area-inset-top)+14px)] pb-6 lg:justify-center lg:flex-none lg:my-auto">
        {!person ? (
          <>
            <h1 className="font-display text-xl font-semibold text-ink pt-8 pb-5 truncate">{isBn ? settings.shopNameBn || settings.shopName : settings.shopName}</h1>
            <div className={plain.list}>
              {people.map(p => (
                <button key={String(p.id)} type="button" onClick={() => pick(p.id)} className="w-full min-h-[60px] flex items-center gap-3 border-b border-nv-100 text-left cursor-pointer">
                  {face(p, "w-10 h-10 text-sm")}
                  <span className="flex-1 min-w-0">
                    <span className="block text-base sm:text-[15px] text-ink truncate">{p.name}</span>
                    <span className="block text-[13px] text-ink/55 truncate">{p.role}</span>
                  </span>
                  <ChevronRight size={16} className="text-ink/30 flex-shrink-0" aria-hidden />
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <button type="button" onClick={() => pick(null)} aria-label={isBn ? "San Kɔ Akyi" : "Go back"} className="-ml-2 w-10 h-10 rounded-full flex items-center justify-center text-ink active:bg-nv-100 cursor-pointer">
              <ArrowLeft size={20} />
            </button>
            <div className="flex flex-col items-center gap-3 pt-6 pb-8">
              {face(person, "w-16 h-16 text-xl")}
              <h1 className="font-display text-lg font-semibold text-ink text-center">{person.name}</h1>
            </div>
            {withPassword ? (
              <>
                <div className="flex items-center h-[46px] rounded-xl border border-nv-200 focus-within:border-ink bg-white pl-3.5">
                  <input
                    ref={field}
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={e => {
                      setPassword(e.target.value);
                      setWrong(false);
                    }}
                    onKeyDown={e => e.key === "Enter" && typePassword()}
                    autoComplete="current-password"
                    autoFocus
                    aria-label="Password"
                    placeholder="Password"
                    className="flex-1 min-w-0 h-full text-[15px] bg-transparent text-ink placeholder:text-ink/40 focus:outline-hidden focus:shadow-none! rounded-none"
                  />
                  <button type="button" onClick={() => setShowPw(v => !v)} aria-label={showPw ? "Hide password" : "Show password"} className="h-full px-3.5 text-ink/50 hover:text-ink cursor-pointer">
                    {showPw ? <EyeOff size={20} strokeWidth={1.8} /> : <Eye size={20} strokeWidth={1.8} />}
                  </button>
                </div>
                <div className="h-10 flex items-center text-[13px] text-ink/70 num" aria-live="polite">
                  {note}
                </div>
                <button type="button" onClick={typePassword} disabled={!password || wait > 0} className={mainButton}>
                  {isBn ? "Wura mu" : "Log in"}
                </button>
                <div className="flex items-center justify-between mt-4">
                  <button type="button" onClick={onForgot} className={link}>
                    {isBn ? "Wo werɛ afi password?" : "Forgot password?"}
                  </button>
                  {settings.ownerPin ? (
                    <button type="button" onClick={() => setWithPassword(false)} className={link}>
                      PIN
                    </button>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <PinPad
                  isBn={isBn}
                  value={pin}
                  onChange={typePin}
                  disabled={wait > 0}
                  note={note}
                  corner={
                    who === "owner" && hasPasskey(account) ? (
                      <button type="button" onClick={useFinger} aria-label={isBn ? "Fa nsateaa wura mu" : "Log in with fingerprint"} className="h-[54px] flex items-center justify-center text-em-700 cursor-pointer">
                        <Fingerprint size={26} strokeWidth={1.6} />
                      </button>
                    ) : undefined
                  }
                />
                {who === "owner" ? (
                  hasPassword(account) || byServer ? (
                    <button type="button" onClick={() => setWithPassword(true)} className={`${link} mx-auto mt-4`}>
                      {isBn ? "Fa password" : "Use password"}
                    </button>
                  ) : (
                    <button type="button" onClick={onForgot} className={`${link} mx-auto mt-4`}>
                      {isBn ? "Wo werɛ afi PIN no?" : "Forgot PIN?"}
                    </button>
                  )
                ) : null}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
