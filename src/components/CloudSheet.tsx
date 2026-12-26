import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Cloud, Eye, EyeOff, Smartphone } from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  type CloudPhone, cloudState, cloudThere, hasRecovery, isPassword, leaveCloud, newPassword, newRecovery, phoneCode, phones, problemOf, putInCloud,
  removePhone, renamePhone, shopOnServer, signIn, signUp, syncNow, takeOutOfCloud, watchCloud,
} from "../sync/cloud";
import { MIN_PASSWORD, checkPassword, getSession, hasPasskey, hasPassword, localGhPhone, loginWithPasskey, normalizeGhPhone, savePassword } from "../utils/auth";
import { RECOVERY_NOTE, cloudWords } from "../utils/cloudWords";
import { openShopId, phoneShops, savePhoneShop } from "../utils/shopStore";
import { dayStart, shortDay } from "./DateRangeCalendar";
import QrCode from "./QrCode";
import PlainSheet, { Field, Hero, Row, Tap, greenLink, mainButton } from "./SheetKit";
import { toast } from "./Toast";

/** Whether the open shop is in the cloud and what is happening to it, kept up to date. */
export const useCloud = () => useSyncExternalStore(watchCloud, cloudState);

type Page = "main" | "start" | "password" | "phones" | "phone" | "add" | "change" | "recovery" | "off" | "delete";
/** The page each one goes back to. */
const FROM: Record<Page, Page | null> = {
  main: null, start: "main", password: "main", phones: "main", phone: "phones", add: "phones", change: "main", recovery: "main", off: "main", delete: "off",
};

/** "10:41 PM" today, "Yesterday", "Dec 20". */
const whenText = (t: number, isBn: boolean): string => {
  const days = Math.round((dayStart(Date.now()) - dayStart(t)) / 86_400_000);
  if (days <= 0) return new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return days === 1 ? (isBn ? "Ɛnnora" : "Yesterday") : shortDay(t);
};
const inFours = (code: string) => code.replace(/(.{4})(?=.)/g, "$1 ");

function PasswordLine({ label, value, onChange, onEnter, fresh, autoFocus }: { label: string; value: string; onChange: (v: string) => void; onEnter?: () => void; fresh?: boolean; autoFocus?: boolean }) {
  const [seen, setSeen] = useState(false);
  return (
    <label className="flex items-center gap-3 min-h-[52px] border-b border-nv-100 focus-within:border-em-700 cursor-text">
      <input
        type={seen ? "text" : "password"}
        autoComplete={fresh ? "new-password" : "current-password"}
        autoFocus={autoFocus}
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => e.key === "Enter" && onEnter?.()}
        className="flex-1 min-w-0 self-stretch bg-transparent text-base sm:text-[15px] text-ink placeholder:text-ink/40 focus:outline-hidden focus:shadow-none!"
      />
      <button type="button" onClick={() => setSeen(v => !v)} aria-label={seen ? "Hide password" : "Show password"} className="w-9 h-9 -mr-2 flex items-center justify-center text-ink/50 hover:text-ink cursor-pointer">
        {seen ? <EyeOff size={20} strokeWidth={1.8} /> : <Eye size={20} strokeWidth={1.8} />}
      </button>
    </label>
  );
}

const Note = ({ children, alert }: { children: ReactNode; alert?: boolean }) => (
  <p role={alert ? "alert" : undefined} className={`pt-3 text-[13px] ${alert ? "font-medium text-ink" : "text-ink/55"}`}>
    {children}
  </p>
);

interface CloudSheetProps {
  isBn: boolean;
  onClose: () => void;
  /** Opens the sheet where staff get their PINs. */
  onStaffLogin: () => void;
  /** The page it opens on. */
  first?: "main" | "recovery";
}

/** Settings > Cloud: the shop's records on the server too, and the phones that open them. */
export default function CloudSheet({ isBn, onClose, onStaffLogin, first = "main" }: CloudSheetProps) {
  const { settings, ownShop, makeOwn, startEmpty, addNotification, tNum } = useApp();
  const cloud = useCloud();
  const phone = cloud.phone || normalizeGhPhone(getSession() || "");
  const [page, setPage] = useState<Page>(cloudState().status === "off" ? "main" : first);
  const [there, setThere] = useState<"yes" | "none" | "offline" | "">("");
  const [empty, setEmpty] = useState(false);
  const [password, setPassword] = useState("");
  const [fresh, setFresh] = useState("");
  /** The phone's own lock was opened, so the old password is not needed. */
  const [unlocked, setUnlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [list, setList] = useState<CloudPhone[] | null>(null);
  const [one, setOne] = useState<CloudPhone | null>(null);
  const [name, setName] = useState("");
  const [sure, setSure] = useState(false);
  const [invite, setInvite] = useState<{ code: string; address: string; until: number } | null>(null);
  const [recovery, setRecovery] = useState<boolean | null>(null);
  const [code, setCode] = useState("");

  const on = cloud.status !== "off";
  const go = (next: Page) => {
    setPage(next);
    setPassword("");
    setFresh("");
    setUnlocked(false);
    setTrouble("");
    setSure(false);
  };
  const back = FROM[page] ? () => go(FROM[page]!) : undefined;
  const depth = page === "main" ? 1 : FROM[page] === "main" ? 2 : 3;

  /** Runs one step with the cloud, and says what went wrong. */
  const attempt = async (step: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setTrouble("");
    try {
      await step();
    } catch (e) {
      setTrouble(cloudWords(e, isBn));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!on) void cloudThere().then(setThere);
  }, [on]);
  const loadPhones = () => phones().then(setList);
  useEffect(() => {
    if (!on || !cloud.owner || cloud.status === "signin") return;
    void loadPhones().catch(() => {});
    void hasRecovery().then(setRecovery).catch(() => {});
  }, [on, cloud.owner, cloud.status === "signin"]);

  // While the code is on the screen: the new phone shows up on the list by itself
  useEffect(() => {
    if (page !== "add" || !invite) return;
    const known = new Set((list || []).map(p => p.id));
    const timer = window.setInterval(async () => {
      if (Date.now() > invite.until) return setInvite(null);
      const now = await phones().catch(() => null);
      const came = now?.find(p => !known.has(p.id));
      if (!now || !came) return;
      setList(now);
      go("phones");
      toast({ type: "success", lead: came.name, title: isBn ? "aba mu" : "joined" });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [page, invite]);

  const showCode = () =>
    attempt(async () => {
      const made = await phoneCode();
      const base = made.near ?? window.location.origin;
      setInvite({ code: made.code, address: base && `${base}${window.location.pathname}#link=${made.code}`, until: Date.now() + made.seconds * 1000 });
    });

  /** The account is opened, or made, with the password the app has here too. */
  const turnOn = () =>
    attempt(async () => {
      const known = hasPassword(phone);
      const here = !known || (await checkPassword(phone, password));
      let isNew = here;
      if (here) {
        await signUp(phone, password).catch(e => {
          if (problemOf(e) !== "taken") throw e;
          isNew = false;
          return signIn(phone, password, false);
        });
      } else await signIn(phone, password, false);
      if (!here || !known) await savePassword(phone, password);
      // Drawn and saved first: what goes up is what is saved
      if (empty) flushSync(() => void startEmpty({ ...settings }));
      else if (!ownShop) flushSync(makeOwn);
      if (isNew) flushSync(() => addNotification(RECOVERY_NOTE));
      savePhoneShop({ id: openShopId(), name: settings.shopName, owner: phone });
      putInCloud(openShopId(), phone);
      syncNow();
      go("main");
    });

  const signInAgain = () =>
    attempt(async () => {
      await signIn(phone, password, false);
      await savePassword(phone, password);
      syncNow();
      go("main");
    });

  const title = {
    main: "Cloud",
    start: isBn ? "Wo dukan" : "Your shop",
    password: "Password",
    phones: isBn ? "Fon" : "Phones",
    phone: one?.name || "",
    add: isBn ? "Fa fon ka ho" : "Add a phone",
    change: "Password",
    recovery: isBn ? "Recovery koodu" : "Recovery code",
    off: isBn ? "Dum cloud" : "Turn off",
    delete: isBn ? "Dum cloud" : "Turn off",
  }[page];
  const sheet = (children: ReactNode, footer?: ReactNode) => (
    <PlainSheet isBn={isBn} onClose={onClose} onBack={back} depth={depth} title={title} footer={footer}>
      {children}
    </PlainSheet>
  );
  const button = (label: string, onClick: () => void, off = false) => (
    <button type="button" onClick={onClick} disabled={busy || off} className={mainButton}>
      {label}
    </button>
  );
  const problem = trouble ? <Note alert>{trouble}</Note> : null;

  // ---------- Turning it on ----------
  if (page === "start") {
    return sheet(
      <>
        <Tap label={isBn ? "Fiti aseɛ foforɔ" : "Start with an empty shop"} go onClick={() => (setEmpty(true), go("password"))} />
        <Tap label={isBn ? "Fa demo data no ka ho" : "Keep the demo data"} go end onClick={() => (setEmpty(false), go("password"))} />
      </>
    );
  }
  if (page === "password") {
    const done = on ? signInAgain : turnOn;
    const short = !hasPassword(phone) && password.length < MIN_PASSWORD;
    return sheet(
      <>
        <Row label={isBn ? "Nɔma" : "Number"}>{localGhPhone(phone)}</Row>
        <PasswordLine label="Password" value={password} onChange={setPassword} onEnter={() => password && !short && done()} autoFocus />
        {problem}
      </>,
      button(on ? (isBn ? "Wura mu" : "Sign in") : isBn ? "Sɔ cloud" : "Turn on", done, !password || short)
    );
  }
  if (!on) {
    return sheet(
      <div className="flex flex-col items-center gap-3 pt-6 pb-3 text-center">
        <Cloud size={40} strokeWidth={1.3} className="text-em-700" aria-hidden />
        <p className="text-[15px] text-ink max-w-[290px]">
          {there === "none"
            ? isBn ? "Cloud nni ha seesei" : "Not set up at this address yet"
            : there === "offline"
            ? cloudWords(null, isBn)
            : isBn ? "Wo nsɛm wɔ hɔ dwoodwoo, na fon foforɔ nso bue" : "Your records stay safe, and open on your other phones too"}
        </p>
      </div>,
      button(isBn ? "Sɔ cloud" : "Turn on", () => go(ownShop ? "password" : "start"), there !== "yes")
    );
  }

  // ---------- The phones ----------
  if (page === "phones") {
    return sheet(
      <>
        {list?.map((p, i) => (
          <Tap
            key={p.id}
            icon={Smartphone}
            label={p.name || "Phone"}
            note={p.me ? (isBn ? "Eyi" : "This phone") : whenText(Date.parse(p.seen), isBn)}
            go
            end={i === list.length - 1}
            onClick={() => {
              setOne(p);
              setName(p.name);
              go("phone");
            }}
          />
        ))}
        {list ? null : <Note>{trouble || "…"}</Note>}
      </>,
      button(isBn ? "Fa fon ka ho" : "Add a phone", () => {
        setInvite(null);
        go("add");
        void showCode();
      })
    );
  }
  if (page === "add") {
    return sheet(
      <>
        <div className="flex flex-col items-center gap-4 pt-3 pb-4">
          {invite ? (
            <>
              {invite.address && <QrCode text={invite.address} label={isBn ? "Fa fon foforɔ no kamera kyerɛ so" : "Scan with the new phone's camera"} />}
              <div className="num text-[26px] leading-8 font-medium tracking-[2px] text-ink">{inFours(invite.code)}</div>
              <p className="text-[13px] text-ink/55 text-center max-w-[290px]">
                {!invite.address
                  ? isBn
                    ? "Kɔmputa yi nko ara na ɛtumi bue HAID wɔ ha"
                    : "This address opens on this computer only"
                  : isBn
                    ? "Fa fon foforɔ no kamera kyerɛ so, anaa kyerɛw koodu no wɔ Login"
                    : "Scan it with the new phone, or type the code there under Login"}
              </p>
            </>
          ) : busy ? (
            <div className="h-[208px]" />
          ) : (
            <button type="button" onClick={showCode} className={`${greenLink} py-6`}>
              {isBn ? "Gye koodu foforɔ" : "Get a new code"}
            </button>
          )}
        </div>
        <Row label={isBn ? "Adwumayɛfoɔ PIN" : "Staff login"} onClick={onStaffLogin} end>
          {settings.staffLogin ? (isBn ? "Ɛso" : "On") : isBn ? "Ɛnni so" : "Off"}
        </Row>
        {problem}
      </>
    );
  }
  if (page === "phone" && one) {
    const opens = one.owner ? null : one.shops?.map(id => phoneShops().find(s => shopOnServer(s.id) === id)?.name).filter(Boolean).join(", ");
    const save = () =>
      attempt(async () => {
        if (name.trim() && name.trim() !== one.name) await renamePhone(one.id, name.trim());
        await loadPhones();
        go("phones");
      });
    const remove = () =>
      attempt(async () => {
        await removePhone(one.id);
        await loadPhones();
        go("phones");
        toast({ type: "info", lead: one.name, title: isBn ? "nni mu bio" : "removed" });
      });
    return sheet(
      <>
        <Field label={isBn ? "Din" : "Name"} value={name} onChange={setName} />
        <Row label={isBn ? "Ɛbue" : "Opens"}>{opens || (one.owner ? (isBn ? "Dukan nyinaa" : "All shops") : isBn ? "Dukan baako" : "One shop")}</Row>
        <Row label={isBn ? "Ɛbaa mu" : "Added"} end={one.me}>
          {whenText(Date.parse(one.added), isBn)}
        </Row>
        {one.me ? null : (
          <Row label={isBn ? "Wɔde dii dwuma" : "Last used"} end>
            {whenText(Date.parse(one.seen), isBn)}
          </Row>
        )}
        {one.me ? null : (
          <button type="button" onClick={() => (sure ? remove() : setSure(true))} disabled={busy} className={`${sure ? "text-sm font-medium text-ink" : greenLink} block mt-3 py-1.5 cursor-pointer`}>
            {sure ? (isBn ? "Mia bio na yi fi mu" : "Tap again to remove it. The shop goes off that phone") : isBn ? "Yi fon yi fi mu" : "Remove this phone"}
          </button>
        )}
        {problem}
      </>,
      button(isBn ? "Ɛyɛ" : "Done", save)
    );
  }

  // ---------- Password and recovery code ----------
  if (page === "change") {
    const save = () =>
      attempt(async () => {
        if (!unlocked && !(await checkPassword(phone, password)) && !(await isPassword(password))) return setTrouble(isBn ? "Dada no nyɛ" : "The old one is wrong");
        await newPassword(fresh);
        await savePassword(phone, fresh);
        go("main");
        toast({ type: "success", title: isBn ? "Password foforɔ" : "Password changed" });
      });
    return sheet(
      <>
        {unlocked ? null : <PasswordLine label={isBn ? "Dada" : "Old password"} value={password} onChange={setPassword} autoFocus />}
        <PasswordLine label={isBn ? "Foforɔ" : "New password"} value={fresh} onChange={setFresh} fresh />
        {!unlocked && hasPasskey(phone) ? (
          <button type="button" onClick={async () => (await loginWithPasskey(phone)) && setUnlocked(true)} className={`${greenLink} block mt-3 py-1.5`}>
            {isBn ? "Me werɛ afi dada no" : "I forgot the old one"}
          </button>
        ) : null}
        {problem}
      </>,
      button(isBn ? "Kora" : "Save", save, fresh.length < MIN_PASSWORD || (!unlocked && !password))
    );
  }
  if (page === "recovery") {
    const make = () =>
      attempt(async () => {
        setCode(await newRecovery());
        setRecovery(true);
      });
    const copy = () => void navigator.clipboard?.writeText(code).then(() => toast({ type: "success", title: isBn ? "Wɔakɔpe" : "Copied" }));
    return sheet(
      <>
        {code ? (
          <div className="flex flex-col items-center gap-3 pt-5 pb-2 text-center">
            <div className="num text-2xl font-medium tracking-[2px] text-ink select-all">{inFours(code)}</div>
            {navigator.clipboard ? (
              <button type="button" onClick={copy} className={greenLink}>
                {isBn ? "Kɔpe" : "Copy"}
              </button>
            ) : null}
          </div>
        ) : null}
        <Note>
          {code
            ? isBn ? "Kyerɛw to baabi. Yɛrenkyerɛ bio." : "Write it down. It is shown only now."
            : isBn ? "Ɛbue wo akawnt sɛ wo werɛ fi password no a" : "It opens your account when the password is forgotten"}
        </Note>
        {problem}
      </>,
      code ? button(isBn ? "Makyerɛw" : "I have it", () => (setCode(""), go("main"))) : button(recovery ? (isBn ? "Yɛ foforɔ" : "Make a new one") : isBn ? "Yɛ bi" : "Make one", make)
    );
  }

  // ---------- Turning it off ----------
  if (page === "delete") {
    const drop = () =>
      attempt(async () => {
        await takeOutOfCloud(password);
        onClose();
        toast({ type: "info", title: isBn ? "Cloud adum" : "Cloud turned off" });
      });
    return sheet(
      <>
        <PasswordLine label="Password" value={password} onChange={setPassword} onEnter={drop} autoFocus />
        <Note>{isBn ? "Nsɛm no bɛka fon yi so nko ara" : "The records stay on this phone only"}</Note>
        {problem}
      </>,
      button(isBn ? "Dum" : "Turn off", drop, !password)
    );
  }
  if (page === "off") {
    const leave = () => attempt(leaveCloud);
    return sheet(
      <>
        {cloud.owner ? <Tap label={isBn ? "Fa sie fon yi so nko ara" : "Keep it on this phone only"} go onClick={() => go("delete")} /> : null}
        <Tap label={isBn ? "Yi fi fon yi so" : "Take it off this phone"} note={isBn ? "Cloud kora" : "Stays in the cloud"} bare end onClick={() => (sure ? leave() : setSure(true))} />
        {sure ? (
          <button type="button" onClick={leave} disabled={busy} className="block mt-3 py-1.5 text-sm font-medium text-ink cursor-pointer">
            {isBn ? "Mia bio na yi fi hɔ" : "Tap again to take it off"}
          </button>
        ) : null}
        {problem}
      </>
    );
  }

  // ---------- How it stands ----------
  const status = { saved: isBn ? "Akora" : "Saved", busy: isBn ? "Ɛrekora…" : "Saving…", offline: isBn ? "Network nni hɔ" : "No connection", signin: isBn ? "Wura mu bio" : "Sign in again", off: "" }[cloud.status];
  return sheet(
    <>
      <Hero label={status} right={cloud.waiting > 0 && cloud.status !== "busy" ? <span className="num text-sm text-ink/55">{isBn ? `${tNum(cloud.waiting)} retwɛn` : `${tNum(cloud.waiting)} waiting`}</span> : undefined}>
        {cloud.at ? whenText(cloud.at, isBn) : "–"}
      </Hero>
      {cloud.owner ? (
        <>
          <Row label={isBn ? "Fon" : "Phones"} onClick={() => go("phones")}>
            {list ? tNum(list.length) : null}
          </Row>
          <Row label="Password" onClick={() => go("change")}>
            {isBn ? "Sesa" : "Change"}
          </Row>
          <Row label={isBn ? "Recovery koodu" : "Recovery code"} onClick={() => (setCode(""), go("recovery"))}>
            {recovery === null ? null : recovery ? (isBn ? "Ɛwɔ hɔ" : "Made") : isBn ? "Ɛnni hɔ" : "None yet"}
          </Row>
        </>
      ) : (
        <Row label={isBn ? "Dukan wura nɔma" : "Owner's number"}>{localGhPhone(phone)}</Row>
      )}
      <Row label={isBn ? "Dum" : "Turn off"} onClick={() => go("off")} end />
      {cloud.status === "signin" && !cloud.owner ? <Note alert>{isBn ? "Gye koodu foforɔ fi dukan wura no hɔ" : "Ask the owner for a new code"}</Note> : null}
    </>,
    cloud.status === "signin" && cloud.owner ? button(isBn ? "Wura mu" : "Sign in", () => go("password")) : cloud.status === "offline" ? button(isBn ? "San hwɛ" : "Try again", syncNow) : undefined
  );
}
