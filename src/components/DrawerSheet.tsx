import { useState } from "react";
import { useApp } from "../context/AppContext";
import PlainSheet, { Field, HeroField, MainButton, Row, Stepper, canType, greenLink, mainButton } from "./SheetKit";

interface DrawerSheetProps {
  isBn: boolean;
  onClose: () => void;
}

/** Ghana's notes and coins, in cedis. */
export const MONEY = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1];
export const moneyName = (n: number) => (n >= 1 ? `₵${n}` : `${Math.round(n * 100)}p`);

/**
 * The cash in the drawer, counted by hand and set beside what the records say.
 * Someone who may not see the shop's money counts without being told the figure.
 */
export default function DrawerSheet({ isBn, onClose }: DrawerSheetProps) {
  const { accounts, drawerCounts, countDrawer, can, formatTaka } = useApp();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [onePage, setOnePage] = useState(true);

  const inNotes = Math.round(MONEY.reduce((sum, n) => sum + n * (Number(notes[n]) || 0), 0) * 100) / 100;
  const drawer = accounts.find(a => a.id === "cash");
  const expected = Math.round((drawer?.balance || 0) * 100) / 100;
  const counted = amount === "" ? null : Number(amount) || 0;
  const off = counted === null ? 0 : Math.round((counted - expected) * 100) / 100;
  const seesMoney = can("money");
  // What moved since the last count, when that adds up to what should be there now
  const last = drawerCounts[0];
  const cameIn = Math.round(((drawer?.in || 0) - (last?.in ?? NaN)) * 100) / 100;
  const wentOut = Math.round(((drawer?.out || 0) - (last?.out ?? NaN)) * 100) / 100;
  const explained = !!last && cameIn >= 0 && wentOut >= 0 && Math.abs(last.counted + cameIn - wentOut - expected) < 0.01;

  const save = () => {
    if (counted === null) return;
    const used = Object.fromEntries(MONEY.map(n => [String(n), Number(notes[n]) || 0] as const).filter(([, many]) => many > 0));
    countDrawer({ counted, notes: Object.keys(used).length && inNotes === counted ? used : undefined, note: note.trim() });
    onClose();
  };

  if (!onePage) {
    return (
      <PlainSheet
        isBn={isBn}
        onClose={onClose}
        onBack={() => setOnePage(true)}
        title={isBn ? "Sika nkrataa" : "Notes and coins"}
        footer={
          <button
            type="button"
            className={mainButton}
            onClick={() => {
              setAmount(inNotes ? String(inNotes) : "");
              setOnePage(true);
            }}
          >
            {isBn ? "Awie" : "Done"} · {formatTaka(inNotes)}
          </button>
        }
      >
        {MONEY.map((n, i) => (
          <div key={n} className={`flex items-center gap-3 min-h-[52px] ${i < MONEY.length - 1 ? "border-b border-nv-100" : ""}`}>
            <span className="num w-14 text-base sm:text-[15px] text-ink">{moneyName(n)}</span>
            <span className="num flex-1 text-right text-sm text-ink/55 pr-2">{Number(notes[n]) ? formatTaka(Math.round(n * Number(notes[n]) * 100) / 100) : ""}</span>
            <Stepper name={moneyName(n)} value={notes[n] || "0"} onChange={raw => setNotes(now => ({ ...now, [n]: raw }))} />
          </div>
        ))}
      </PlainSheet>
    );
  }

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Kan sika adaka no" : "Count drawer"}
      footer={
        <MainButton isBn={isBn} onClick={save} need={counted === null && (isBn ? "Sika a wokanee" : "Cash counted")}>
          {isBn ? "Kora" : "Save count"}
        </MainButton>
      }
    >
      <HeroField
        label={isBn ? "Sika a wokanee" : "Cash counted"}
        value={amount}
        onChange={setAmount}
        autoFocus={canType()}
        right={
          <button type="button" className={greenLink} onClick={() => setOnePage(false)}>
            {isBn ? "Sika nkrataa" : "Notes and coins"}
          </button>
        }
      />
      {seesMoney ? (
        <>
          {explained && (
            <>
              <Row label={isBn ? "Akan a etwa to" : "Last count"}>{formatTaka(last.counted)}</Row>
              <Row label={isBn ? "Aba mu" : "Cash in"}>{formatTaka(cameIn)}</Row>
              <Row label={isBn ? "Afiri mu" : "Cash out"}>{formatTaka(wentOut)}</Row>
            </>
          )}
          <Row label={isBn ? "Nwoma no kyerɛ" : "Should be"}>{formatTaka(expected)}</Row>
          <Row label={off < 0 ? (isBn ? "Asua" : "Short") : off > 0 ? (isBn ? "Aboro so" : "Over") : isBn ? "Nsonsonoeɛ" : "Difference"}>
            {counted === null ? "–" : formatTaka(Math.abs(off))}
          </Row>
        </>
      ) : null}
      <Field label={isBn ? "Nkyerɛkyerɛmu" : "Note"} value={note} onChange={setNote} placeholder={isBn ? "Fa ka ho" : "Add"} end />
    </PlainSheet>
  );
}
