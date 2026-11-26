import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Eye, EyeOff, Fingerprint } from "lucide-react";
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
  "w-full h-12 rounded-xl bg-em-700 hover:bg-em-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";
// The glow sits on the whole box, not the inner input (the global input focus style is turned off here)
const fieldBox =
  "flex items-center h-12 rounded-xl border bg-nv-50 focus-within:bg-white focus-within:ring-3 focus-within:ring-em-600/10 transition-colors";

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
  const showPhoneError = touched && p.length > 0 && !valid;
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

  const back = () => {
    if (step === "code" || step === "create") go(codeFor === "reset" ? "password" : "phone");
    else go("phone");
  };

  const switchMode = () => {
    setMode(mode === "signup" ? "login" : "signup");
    setNotice("");
  };

  const title = {
    phone: mode === "login" ? (isBn ? "Wura mu" : "Login") : isBn ? "Kyerɛw wo din" : "Sign up",
    code: isBn ? "Hyɛ koodu no" : "Enter code",
    password: isBn ? "Wura mu" : "Login",
    create: codeFor === "reset" ? (isBn ? "Password foforɔ" : "New password") : isBn ? "Yɛ password" : "Create password",
    passkey: isBn ? "Fa nsateaa wura mu?" : "Use fingerprint to log in?",
  }[step];

  const passwordField = (autoComplete: string, onEnter: () => void) => (
    <div className={`${fieldBox} ${pwError ? "border-ink" : "border-nv-200 focus-within:border-em-600"}`}>
      <input
        id="auth-password"
        type={showPw ? "text" : "password"}
        value={password}
        onChange={e => {
          setPassword(e.target.value);
          setPwError(false);
        }}
        onKeyDown={e => e.key === "Enter" && (e.preventDefault(), onEnter())}
        autoComplete={autoComplete}
        autoFocus
        placeholder={isBn ? "Password" : "Password"}
        className="flex-1 min-w-0 h-full px-3.5 bg-transparent focus:shadow-none! text-base text-ink focus:outline-hidden"
      />
      <button
        type="button"
        onClick={() => setShowPw(v => !v)}
        aria-label={showPw ? "Hide password" : "Show password"}
        className="h-full px-3.5 text-ink/45 hover:text-ink cursor-pointer"
      >
        {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );

  return (
    <div className="relative min-h-screen bg-white sm:bg-nv-50">
      {step !== "phone" && step !== "passkey" && (
        <button
          type="button"
          onClick={back}
          aria-label={isBn ? "San kɔ akyi" : "Back"}
          className="absolute top-3 left-2 sm:left-4 w-10 h-10 rounded-full flex items-center justify-center text-ink hover:bg-nv-100 cursor-pointer"
        >
          <ArrowLeft size={18} />
        </button>
      )}

      <div className="min-h-screen flex items-start justify-center px-6 pt-[16vh] sm:pt-[18vh] pb-12">
        <form
          noValidate
          onSubmit={e => e.preventDefault()}
          className="w-full max-w-sm sm:bg-white sm:rounded-3xl sm:border sm:border-nv-200 sm:shadow-sm sm:p-8"
        >
          <div className="font-display text-2xl font-extrabold tracking-tight text-em-700 text-center mb-10">HAID</div>

          {step === "passkey" && (
            <div className="flex justify-center mb-5">
              <span className="w-16 h-16 rounded-full bg-em-50 border border-em-200 flex items-center justify-center text-em-700">
                <Fingerprint size={30} />
              </span>
            </div>
          )}

          <h1 className="font-display font-bold text-xl text-ink text-center">{title}</h1>

          {/* 1. Phone */}
          {step === "phone" && (
            <>
              <label htmlFor="auth-phone" className="block text-xs font-semibold text-ink/70 mt-6 mb-1.5">
                {isBn ? "Fon nɔma" : "Phone number"}
              </label>
              <div className={`${fieldBox} ${showPhoneError ? "border-ink" : "border-nv-200 focus-within:border-em-600"}`}>
                <span className="flex items-center gap-1.5 pl-3.5 pr-3 h-full border-r border-nv-200 text-sm font-medium text-ink flex-shrink-0">
                  <span aria-hidden>🇬🇭</span> +233
                </span>
                <input
                  id="auth-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  autoFocus
                  value={formatGhPhone(phone)}
                  onChange={e => {
                    setPhone(e.target.value);
                    setNotice("");
                  }}
                  onBlur={() => setTouched(true)}
                  onKeyDown={e => e.key === "Enter" && (e.preventDefault(), submitPhone())}
                  placeholder="24 412 3456"
                  className="num flex-1 min-w-0 h-full px-3 bg-transparent focus:shadow-none! text-base text-ink tracking-wide focus:outline-hidden"
                />
              </div>
              {showPhoneError && <p className="text-xs font-medium text-ink mt-1.5">{isBn ? "Ghana fon nɔma a ɛyɛ" : "Enter a valid Ghana mobile number"}</p>}
              {notice && (
                <p className="text-xs font-medium text-ink mt-1.5">
                  {notice === "notFound"
                    ? isBn ? "Akawnt biara nni nɔma yi so. " : "No account with this number. "
                    : isBn ? "Nɔma yi wɔ akawnt dedaw. " : "This number already has an account. "}
                  <button type="button" onClick={switchMode} className="font-semibold text-em-700 hover:text-em-800 cursor-pointer">
                    {notice === "notFound" ? (isBn ? "Kyerɛw wo din" : "Sign up") : isBn ? "Wura mu" : "Log in"}
                  </button>
                </p>
              )}

              <button type="button" onClick={submitPhone} disabled={!valid || busy} className={`${btnPrimary} mt-5`}>
                {isBn ? "Toa so" : "Continue"}
              </button>

              <p className="text-sm text-ink/60 text-center mt-6">
                {mode === "signup" ? (isBn ? "Wowɔ akawnt dedaw? " : "Already have an account? ") : isBn ? "Woyɛ foforɔ? " : "New to HAID? "}
                <button type="button" onClick={switchMode} className="font-semibold text-em-700 hover:text-em-800 cursor-pointer">
                  {mode === "signup" ? (isBn ? "Wura mu" : "Log in") : isBn ? "Kyerɛw wo din" : "Sign up"}
                </button>
              </p>
            </>
          )}

          {/* 2. SMS code — verifies itself on the 6th digit */}
          {step === "code" && (
            <>
              <div className="relative mt-7" onClick={() => codeRef.current?.focus()}>
                <input
                  ref={codeRef}
                  value={code}
                  onChange={e => onCodeChange(e.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  aria-label={isBn ? "Koodu" : "Verification code"}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-text"
                />
                <div className="grid grid-cols-6 gap-2 pointer-events-none" aria-hidden>
                  {Array.from({ length: 6 }, (_, i) => (
                    <div
                      key={i}
                      className={`num h-12 rounded-xl border flex items-center justify-center text-lg font-semibold text-ink ${
                        codeError ? "border-ink" : i === Math.min(code.length, 5) ? "border-em-600 bg-white" : "border-nv-200 bg-nv-50"
                      }`}
                    >
                      {code[i] || ""}
                    </div>
                  ))}
                </div>
              </div>
              {codeError && <p className="text-xs font-medium text-ink text-center mt-2">{isBn ? "Koodu no nyɛ" : "Wrong code. Try again."}</p>}

              <p className="text-sm text-center mt-6">
                {wait > 0 ? (
                  <span className="text-ink/50">
                    {isBn ? "Soma bio wɔ" : "Resend code in"} <span className="num">0:{String(wait).padStart(2, "0")}</span>
                  </span>
                ) : (
                  <button type="button" onClick={resend} className="font-semibold text-em-700 hover:text-em-800 cursor-pointer">
                    {isBn ? "Soma koodu bio" : "Resend code"}
                  </button>
                )}
              </p>
            </>
          )}

          {/* 3a. Login with password, fingerprint beside it */}
          {step === "password" && (
            <>
              <div className="mt-6">{passwordField("current-password", submitPassword)}</div>
              {pwError && <p className="text-xs font-medium text-ink mt-1.5">{isBn ? "Password no nyɛ" : "Wrong password"}</p>}

              <div className="flex gap-2 mt-5">
                <button type="button" onClick={submitPassword} disabled={!password || busy} className={btnPrimary}>
                  {isBn ? "Wura mu" : "Log in"}
                </button>
                {canFingerprint && (
                  <button
                    type="button"
                    onClick={fingerprintLogin}
                    disabled={busy}
                    aria-label={isBn ? "Fa nsateaa wura mu" : "Log in with fingerprint"}
                    className="w-12 h-12 flex-shrink-0 rounded-xl bg-em-50 border border-em-200 text-em-700 hover:bg-em-100 flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    <Fingerprint size={22} />
                  </button>
                )}
              </div>

              <p className="text-sm text-center mt-6">
                <button type="button" onClick={() => startCode("reset")} className="font-semibold text-em-700 hover:text-em-800 cursor-pointer">
                  {isBn ? "Wo werɛ afi password?" : "Forgot password?"}
                </button>
              </p>

              <p className="text-sm text-ink/60 text-center mt-3">
                {isBn ? "Woyɛ foforɔ? " : "New to HAID? "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setPhone("");
                    setTouched(false);
                    setNotice("");
                    go("phone");
                  }}
                  className="font-semibold text-em-700 hover:text-em-800 cursor-pointer"
                >
                  {isBn ? "Kyerɛw wo din" : "Sign up"}
                </button>
              </p>
            </>
          )}

          {/* 3b. Create / reset password */}
          {step === "create" && (
            <>
              <div className="mt-6">{passwordField("new-password", createPassword)}</div>
              <p className="text-xs text-ink/50 mt-1.5">
                {isBn ? "Nkyerɛwde" : "At least"} <span className="num">{MIN_PASSWORD}</span> {isBn ? "anaa nea ɛboro saa" : "characters"}
              </p>
              <button type="button" onClick={createPassword} disabled={password.length < MIN_PASSWORD || busy} className={`${btnPrimary} mt-5`}>
                {isBn ? "Toa so" : "Continue"}
              </button>
            </>
          )}

          {/* 4. Offer fingerprint login */}
          {step === "passkey" && (
            <>
              <button type="button" onClick={turnOnFingerprint} disabled={busy} className={`${btnPrimary} mt-8`}>
                {isBn ? "Bue" : "Turn on"}
              </button>
              <button
                type="button"
                onClick={() => onVerified(p)}
                className="w-full h-11 mt-2 rounded-xl text-sm font-semibold text-ink/60 hover:text-ink cursor-pointer"
              >
                {isBn ? "Ɛnnɛ deɛ, daabi" : "Not now"}
              </button>
              {passkeyError && (
                <p className="text-xs text-ink/60 text-center mt-2">
                  {passkeyError === "cancelled"
                    ? isBn ? "Wogyaee. San hwɛ bio." : "Cancelled. Tap Turn on to try again."
                    : passkeyError === "insecure"
                      ? isBn ? "Bue app no wɔ https link anaa localhost so." : "Fingerprint needs a secure link. Open the app on its https link or localhost."
                      : passkeyError === "unavailable"
                        ? isBn ? "Fon yi nni nsateaa anaa screen lock." : "No fingerprint or screen lock set up on this device."
                        : isBn ? "Yɛantumi ammue. San hwɛ bio." : "Couldn't turn it on. Try again."}
                </p>
              )}
            </>
          )}
        </form>
      </div>
    </div>
  );
}
