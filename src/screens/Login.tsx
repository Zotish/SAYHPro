import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Delete, Eye, EyeOff, Fingerprint } from "lucide-react";
import {
  type PasskeyResult,
  MIN_PASSWORD,
  checkPassword,
  formatGhPhone,
  hasPasskey,
  hasPassword,
  isValidGhMobile,
  loginWithPasskey,
  normalizeGhPhone,
  registerPasskey,
  savePassword,
  sendCode,
  verifyCode,
} from "../utils/auth";
import { useBack } from "../context/Trail";

interface LoginProps {
  lang: "en" | "bn";
  /** Is this number already registered? */
  isKnown: (phone: string) => boolean;
  /** Number last used on this device: opens straight on its login. */
  initialPhone?: string | null;
  /** Called once the user has proved who they are. */
  onVerified: (phone: string) => void;
}

type Step = "phone" | "code" | "password" | "create" | "passkey";
type CodeFor = "signup" | "reset" | "setup";

const RESEND_SECONDS = 30;
const btnPrimary =
  "w-full h-12 flex-shrink-0 rounded-xl bg-em-700 hover:bg-em-800 text-white text-[15px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";
const link = "text-[13px] font-medium text-em-700 hover:text-em-800 cursor-pointer";
// Bare fields sit on a line, not in a box (the global input focus glow is turned off here)
const bare = "bg-transparent text-ink focus:outline-hidden focus:shadow-none! rounded-none";

/** Height of the part of the screen the keyboard does not cover, so bottom buttons stay in view. */
function useVisibleHeight(): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setHeight(Math.round(vv.height));
    update();
    vv.addEventListener("resize", update);
    return () => vv.removeEventListener("resize", update);
  }, []);
  return height;
}

/** The app's own number pad: the phone keyboard never covers the screen while a number is typed. */
function Keypad({ onDigit, onDelete, deleteLabel }: { onDigit: (d: string) => void; onDelete: () => void; deleteLabel: string }) {
  const key = "h-[54px] rounded-xl text-2xl font-normal text-ink hover:bg-nv-50 active:bg-nv-100 cursor-pointer touch-manipulation select-none";
  return (
    <div className="grid grid-cols-3 gap-y-1 flex-shrink-0">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(d => (
        <button key={d} type="button" onClick={() => onDigit(d)} className={`num ${key}`}>
          {d}
        </button>
      ))}
      <span />
      <button type="button" onClick={() => onDigit("0")} className={`num ${key}`}>
        0
      </button>
      <button type="button" onClick={onDelete} aria-label={deleteLabel} className={`${key} flex items-center justify-center text-ink/70`}>
        <Delete size={22} strokeWidth={1.8} />
      </button>
    </div>
  );
}

/**
 * Sign up: phone → SMS code → password → fingerprint (optional) → shop setup.
 * Log in:  phone → password, or fingerprint. Forgot password goes through an SMS code.
 */
export default function Login({ lang, isKnown, initialPhone, onVerified }: LoginProps) {
  const isBn = lang === "bn";
  const returning = !!initialPhone && isKnown(initialPhone) && hasPassword(initialPhone);

  const [mode, setMode] = useState<"login" | "signup">(returning ? "login" : "signup");
  const [step, setStep] = useState<Step>(returning ? "password" : "phone");
  const [codeFor, setCodeFor] = useState<CodeFor>("signup");
  const [phone, setPhone] = useState(returning ? initialPhone! : "");
  const [touched, setTouched] = useState(false);
  const [notice, setNotice] = useState<"" | "notFound" | "exists">("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState(false);
  const [wait, setWait] = useState(0);
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [pwError, setPwError] = useState(false);
  const [passkeyError, setPasskeyError] = useState<"" | Exclude<PasskeyResult, "ok">>("");
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const autoTried = useRef("");

  const p = normalizeGhPhone(phone);
  const valid = isValidGhMobile(phone);
  // The number pad has no "leave the field" moment, so a full number that is not a Ghana mobile is flagged at once
  const showPhoneError = !valid && ((touched && p.length > 0) || p.length === 9);
  const visibleHeight = useVisibleHeight();
  const canFingerprint = step === "password" && hasPasskey(p);

  useEffect(() => {
    if (wait <= 0) return;
    const t = window.setTimeout(() => setWait(w => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [wait]);

  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  // Returning user with fingerprint on: ask for it straight away (once per number)
  useEffect(() => {
    if (step !== "password" || !hasPasskey(p) || autoTried.current === p) return;
    autoTried.current = p;
    fingerprintLogin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, p]);

  const go = (next: Step) => {
    setPassword("");
    setShowPw(false);
    setPwError(false);
    setStep(next);
  };

  const startCode = async (purpose: CodeFor) => {
    setBusy(true);
    await sendCode(p);
    setBusy(false);
    setCodeFor(purpose);
    setCode("");
    setCodeError(false);
    setWait(RESEND_SECONDS);
    go("code");
  };

  const submitPhone = async () => {
    setTouched(true);
    if (!valid || busy) return;
    const known = isKnown(p);
    if (mode === "login") {
      if (!known) return setNotice("notFound");
      return hasPassword(p) ? go("password") : startCode("setup");
    }
    if (known && hasPassword(p)) return setNotice("exists");
    startCode(known ? "setup" : "signup");
  };

  const submitCode = async (value = code) => {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    const ok = await verifyCode(p, value);
    setBusy(false);
    if (ok) go("create");
    else setCodeError(true);
  };

  const onCodeChange = (v: string) => {
    const digits = v.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    setCodeError(false);
    if (digits.length === 6) submitCode(digits);
  };

  const resend = async () => {
    if (wait > 0) return;
    await sendCode(p);
    setCode("");
    setWait(RESEND_SECONDS);
    codeRef.current?.focus();
  };

  const submitPassword = async () => {
    if (!password || busy) return;
    setBusy(true);
    const ok = await checkPassword(p, password);
    setBusy(false);
    if (ok) onVerified(p);
    else setPwError(true);
  };

  const fingerprintLogin = async () => {
    setBusy(true);
    const ok = await loginWithPasskey(p);
    setBusy(false);
    if (ok) onVerified(p);
  };

  const createPassword = async () => {
    if (password.length < MIN_PASSWORD || busy) return;
    setBusy(true);
    await savePassword(p, password);
    setBusy(false);
    // Always offer it; if this device or link can't do it, "Turn on" says why
    if (!hasPasskey(p)) {
      setPasskeyError("");
      go("passkey");
    } else onVerified(p);
  };

  const turnOnFingerprint = async () => {
    setBusy(true);
    const result = await registerPasskey(p, "");
    setBusy(false);
    if (result === "ok") onVerified(p);
    else setPasskeyError(result);
  };

  // Number pad
  const typeDigit = (d: string) => {
    if (step === "code") return onCodeChange(code + d);
    setPhone(normalizeGhPhone(p + d));
    setNotice("");
  };
  const deleteDigit = () => {
    if (step === "code") return onCodeChange(code.slice(0, -1));
    setPhone(p.slice(0, -1));
    setNotice("");
  };

  // A real keyboard still works when no field has the cursor
  useEffect(() => {
    if (step !== "phone" && step !== "code") return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        typeDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        deleteDigit();
      } else if (e.key === "Enter" && step === "phone") {
        e.preventDefault();
        submitPhone();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const back = () => {
    if (step === "code" || step === "create") go(codeFor === "reset" ? "password" : "phone");
    else go("phone");
  };
  // Steps back to the number. A forgotten password goes back through Login; on the fingerprint
  // question back is "Not now", on to the shop's page, which takes a step itself
  const viaLogin = codeFor === "reset" ? 2 : 1;
  useBack({ phone: 0, password: 1, code: viaLogin, create: viaLogin, passkey: 2 }[step], step === "passkey" ? () => onVerified(p) : back);

  const switchMode = () => {
    setMode(mode === "signup" ? "login" : "signup");
    setNotice("");
  };

  const toSignup = () => {
    setMode("signup");
    setPhone("");
    setTouched(false);
    setNotice("");
    go("phone");
  };

  const title = {
    phone: mode === "login" ? (isBn ? "Wura mu" : "Login") : isBn ? "Kyerɛw wo din" : "Sign up",
    code: isBn ? "Hyɛ koodu no" : "Enter code",
    password: isBn ? "Wura mu" : "Login",
    create: codeFor === "reset" ? (isBn ? "Password foforɔ" : "New password") : isBn ? "Yɛ password" : "Create password",
    passkey: isBn ? "Fa nsateaa wura mu?" : "Use fingerprint to log in?",
  }[step];

  const backButton = (
    <button
      type="button"
      onClick={back}
      aria-label={isBn ? "San kɔ akyi" : "Back"}
      className="w-9 h-9 -ml-2 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 cursor-pointer flex-shrink-0"
    >
      <ChevronLeft size={22} strokeWidth={1.8} />
    </button>
  );
  const fingerprintCircle = (size: string, icon: number, onClick: () => void, name: string) => (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={name}
      className={`${size} rounded-full border border-nv-200 bg-white text-em-700 hover:bg-nv-50 flex items-center justify-center cursor-pointer disabled:opacity-60 flex-shrink-0`}
    >
      <Fingerprint size={icon} strokeWidth={1.5} />
    </button>
  );
  const pad = <Keypad onDigit={typeDigit} onDelete={deleteDigit} deleteLabel={isBn ? "Pepa" : "Delete"} />;
  // Phones: exactly the visible height, so the pad and buttons sit at the bottom and stay above the keyboard
  const narrow = typeof window !== "undefined" && window.innerWidth < 640;

  return (
    <div
      className="min-h-[100dvh] bg-white sm:bg-nv-50 sm:flex sm:items-center sm:justify-center sm:p-6"
      style={narrow && visibleHeight ? { minHeight: visibleHeight, height: visibleHeight } : undefined}
    >
      <form
        noValidate
        onSubmit={e => e.preventDefault()}
        className="w-full h-full min-h-[inherit] sm:h-[660px] sm:min-h-0 sm:max-w-[380px] flex flex-col px-5 pt-[18px] pb-7 overflow-y-auto no-scrollbar sm:bg-white sm:rounded-3xl sm:border sm:border-nv-200 sm:shadow-sm sm:px-7 sm:pt-6"
        style={narrow && visibleHeight ? { minHeight: visibleHeight } : undefined}
      >
        {/* Top bar */}
        <div className="flex items-center gap-2 min-h-10 flex-shrink-0">
          {step === "phone" ? (
            <>
              <div className="flex-1 font-display text-[17px] font-semibold tracking-[0.02em] text-ink">HAID</div>
              <button type="button" onClick={switchMode} className={link}>
                {mode === "signup" ? (isBn ? "Wura mu" : "Log in") : isBn ? "Kyerɛw wo din" : "Sign up"}
              </button>
            </>
          ) : step === "passkey" ? (
            <>
              <div className="flex-1" />
              <button type="button" onClick={() => onVerified(p)} className="text-[13px] font-medium text-ink/70 hover:text-ink cursor-pointer">
                {isBn ? "Ɛnnɛ deɛ, daabi" : "Not now"}
              </button>
            </>
          ) : (
            <>
              {backButton}
              <h1 className="flex-1 font-display text-lg font-semibold text-ink">{title}</h1>
            </>
          )}
        </div>

        {/* 1. Phone */}
        {step === "phone" && (
          <>
            <h1 className="font-display text-[22px] font-semibold text-ink mt-5">{title}</h1>
            <label htmlFor="auth-phone" className="sr-only">
              {isBn ? "Fon nɔma" : "Phone number"}
            </label>
            <div className={`flex items-baseline gap-3 mt-5 pt-[18px] pb-3 border-ink ${showPhoneError ? "border-b-2" : "border-b"}`}>
              <span className="num text-2xl font-medium text-ink/45 flex-shrink-0">+233</span>
              <input
                id="auth-phone"
                type="tel"
                inputMode="none"
                autoComplete="tel-national"
                value={formatGhPhone(phone)}
                onChange={e => {
                  setPhone(e.target.value);
                  setNotice("");
                }}
                onKeyDown={e => e.key === "Enter" && (e.preventDefault(), submitPhone())}
                placeholder="24 412 3456"
                className={`num flex-1 min-w-0 w-full text-[30px]! leading-9 font-normal tracking-tight placeholder:text-ink/20 ${bare}`}
              />
            </div>
            {showPhoneError && <p className="text-[13px] font-medium text-ink mt-2">{isBn ? "Ghana fon nɔma a ɛyɛ" : "Enter a valid Ghana mobile number"}</p>}
            {notice && (
              <p className="text-[13px] font-medium text-ink mt-2">
                {notice === "notFound"
                  ? isBn ? "Akawnt biara nni nɔma yi so. " : "No account with this number. "
                  : isBn ? "Nɔma yi wɔ akawnt dedaw. " : "This number already has an account. "}
                <button type="button" onClick={switchMode} className="font-semibold text-em-700 hover:text-em-800 cursor-pointer">
                  {notice === "notFound" ? (isBn ? "Kyerɛw wo din" : "Sign up") : isBn ? "Wura mu" : "Log in"}
                </button>
              </p>
            )}
            <div className="flex-1 min-h-5" />
            {pad}
            <button type="button" onClick={submitPhone} disabled={!valid || busy} className={`${btnPrimary} mt-5`}>
              {isBn ? "Toa so" : "Continue"}
            </button>
          </>
        )}

        {/* 2. SMS code — verifies itself on the 6th digit */}
        {step === "code" && (
          <>
            <div className="relative mt-12" onClick={() => codeRef.current?.focus()}>
              <input
                ref={codeRef}
                value={code}
                onChange={e => onCodeChange(e.target.value)}
                inputMode="none"
                autoComplete="one-time-code"
                maxLength={6}
                aria-label={isBn ? "Koodu" : "Verification code"}
                className="absolute inset-0 w-full h-full opacity-0 cursor-text"
              />
              <div className="grid grid-cols-6 gap-2.5 pointer-events-none" aria-hidden>
                {Array.from({ length: 6 }, (_, i) => (
                  <div
                    key={i}
                    className={`num h-14 flex items-end justify-center pb-2 text-[30px] leading-9 font-normal text-ink ${
                      codeError ? "border-b-2 border-ink" : i === Math.min(code.length, 5) ? "border-b-2 border-ink" : "border-b border-nv-300"
                    }`}
                  >
                    {code[i] || ""}
                  </div>
                ))}
              </div>
            </div>
            {codeError && <p className="text-[13px] font-medium text-ink text-center mt-3">{isBn ? "Koodu no nyɛ" : "Wrong code. Try again."}</p>}

            <p className="text-[13px] text-center mt-5">
              {wait > 0 ? (
                <span className="text-ink/55">
                  {isBn ? "Soma bio wɔ" : "Resend code in"} <span className="num font-medium">0:{String(wait).padStart(2, "0")}</span>
                </span>
              ) : (
                <button type="button" onClick={resend} className={link}>
                  {isBn ? "Soma koodu bio" : "Resend code"}
                </button>
              )}
            </p>
            <div className="flex-1 min-h-5" />
            {pad}
          </>
        )}

        {/* 3a. Login: fingerprint in the middle, password below */}
        {step === "password" && (
          <>
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col items-center pt-12">
              {canFingerprint ? (
                fingerprintCircle("w-[148px] h-[148px]", 56, fingerprintLogin, isBn ? "Fa nsateaa wura mu" : "Log in with fingerprint")
              ) : (
                <div className="font-display text-2xl font-semibold tracking-[0.02em] text-ink mt-12">HAID</div>
              )}
            </div>
            <label htmlFor="auth-password" className="sr-only">
              Password
            </label>
            <div
              className={`flex items-center h-[46px] flex-shrink-0 rounded-xl border bg-white pl-3.5 ${
                pwError ? "border-ink" : "border-nv-200 focus-within:border-ink"
              }`}
            >
              <input
                id="auth-password"
                type={showPw ? "text" : "password"}
                value={password}
                onChange={e => {
                  setPassword(e.target.value);
                  setPwError(false);
                }}
                onKeyDown={e => e.key === "Enter" && (e.preventDefault(), submitPassword())}
                autoComplete="current-password"
                autoFocus={!canFingerprint}
                placeholder="Password"
                className={`flex-1 min-w-0 h-full text-[15px] placeholder:text-ink/40 ${bare}`}
              />
              <button
                type="button"
                onClick={() => setShowPw(v => !v)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="h-full px-3.5 text-ink/50 hover:text-ink cursor-pointer"
              >
                {showPw ? <EyeOff size={20} strokeWidth={1.8} /> : <Eye size={20} strokeWidth={1.8} />}
              </button>
            </div>
            {pwError && <p className="text-[13px] font-medium text-ink mt-2">{isBn ? "Password no nyɛ" : "Wrong password"}</p>}
            <button type="button" onClick={submitPassword} disabled={!password || busy} className={`${btnPrimary} mt-5`}>
              {isBn ? "Wura mu" : "Log in"}
            </button>
            <div className="flex items-center justify-between mt-5 flex-shrink-0">
              <button type="button" onClick={() => startCode("reset")} className={link}>
                {isBn ? "Wo werɛ afi password?" : "Forgot password?"}
              </button>
              <button type="button" onClick={toSignup} className={link}>
                {isBn ? "Kyerɛw wo din" : "Sign up"}
              </button>
            </div>
          </>
        )}

        {/* 3b. Create / reset password */}
        {step === "create" && (
          <>
            <label htmlFor="auth-password" className="sr-only">
              Password
            </label>
            <div className="flex items-center gap-3 mt-[60px] pb-3.5 border-b-2 border-ink">
              <input
                id="auth-password"
                type={showPw ? "text" : "password"}
                value={password}
                onChange={e => {
                  setPassword(e.target.value);
                  setPwError(false);
                }}
                onKeyDown={e => e.key === "Enter" && (e.preventDefault(), createPassword())}
                autoComplete="new-password"
                autoFocus
                placeholder="Password"
                className={`flex-1 min-w-0 w-full h-9 placeholder:text-ink/20 placeholder:tracking-normal ${
                  showPw || !password ? "text-2xl!" : "text-[28px]! tracking-[6px]"
                } ${bare}`}
              />
              <button type="button" onClick={() => setShowPw(v => !v)} className={`${link} flex-shrink-0`}>
                {showPw ? (isBn ? "Fa sie" : "Hide") : isBn ? "Kyerɛ" : "Show"}
              </button>
            </div>
            <p className="text-[13px] text-ink/55 mt-5">
              {isBn ? "Nkyerɛwde" : "At least"} <span className="num">{MIN_PASSWORD}</span> {isBn ? "anaa nea ɛboro saa" : "characters"}
            </p>
            <div className="flex-1 min-h-5" />
            <button type="button" onClick={createPassword} disabled={password.length < MIN_PASSWORD || busy} className={btnPrimary}>
              {isBn ? "Toa so" : "Continue"}
            </button>
          </>
        )}

        {/* 4. Offer fingerprint login */}
        {step === "passkey" && (
          <>
            <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-6">
              {fingerprintCircle("w-[168px] h-[168px]", 64, turnOnFingerprint, isBn ? "Bue nsateaa" : "Turn on fingerprint")}
              <h1 className="font-display text-xl font-semibold text-ink text-center">{title}</h1>
              {passkeyError && (
                <p className="text-[13px] text-ink/60 text-center -mt-3">
                  {passkeyError === "cancelled"
                    ? isBn ? "Wogyaee. San hwɛ bio." : "Cancelled. Tap Turn on to try again."
                    : passkeyError === "insecure"
                      ? isBn ? "Bue app no wɔ https link anaa localhost so." : "Fingerprint needs a secure link. Open the app on its https link or localhost."
                      : passkeyError === "unavailable"
                        ? isBn ? "Fon yi nni nsateaa anaa screen lock." : "No fingerprint or screen lock set up on this device."
                        : isBn ? "Yɛantumi ammue. San hwɛ bio." : "Couldn't turn it on. Try again."}
                </p>
              )}
            </div>
            <button type="button" onClick={turnOnFingerprint} disabled={busy} className={btnPrimary}>
              {isBn ? "Bue" : "Turn on"}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
