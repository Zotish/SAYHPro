import { useEffect, useState } from "react";
import { useApp, type Employee, type TimeEntry } from "../context/AppContext";
import { dayStart, shortDay } from "./DateRangeCalendar";
import { lastDaysRange, monthRange } from "../utils/erpCalculations";
import { atWork, clockText, hoursText, lengthOf, timeOn, workedIn } from "../utils/timeClock";
import { dayText } from "../utils/when";
import { ListRow } from "./PlainPage";
import PlainSheet, { Field, Hero, MainButton, Part, Row, greenLink, mainButton, type Need } from "./SheetKit";

/** Shifts listed before "See all". */
const LATEST = 20;

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

interface Draft {
  id?: string;
  day: number;
  in: string;
  out: string;
}

/** The hours of one member of staff: each shift, and what they come to. */
export default function HoursPages({ employee, isBn, depth, onBack, onClose }: { employee: Employee; isBn: boolean; depth: number; onBack: () => void; onClose: () => void }) {
  const { timeEntries, clock, saveTime, deleteTime } = useApp();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picking, setPicking] = useState(false);
  const [all, setAll] = useState(false);
  const [now, setNow] = useState(Date.now());
  const working = atWork(timeEntries, employee.id);

  // While someone is at work, their hours go on
  useEffect(() => {
    setNow(Date.now());
    if (!working) return;
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, [working, timeEntries]);

  const mine = timeEntries.filter(e => e.employeeId === employee.id);
  const total = (range: { start: number; end: number }) => hoursText(workedIn(timeEntries, employee.id, range, now));

  if (draft) {
    const from = timeOn(draft.day, draft.in);
    const to = draft.out ? timeOn(draft.day, draft.out, from) : NaN;
    // Still at work: only one shift can be open
    const open = !draft.out && (!working || working.id === draft.id);
    const ahead = from > now || to > now;
    const need: Need =
      isNaN(from) ? { say: isBn ? "Kyerɛw bere a ɔbaeɛ" : "Enter time in", at: isBn ? "Baeɛ" : "In" }
      : ahead ? { say: isBn ? "Bere no nsoeɛ" : "Not that late yet" }
      : !open && isNaN(to) && { say: isBn ? "Kyerɛw bere a ɔkɔeɛ" : "Enter time out", at: isBn ? "Kɔeɛ" : "Out" };
    const back = () => setDraft(null);
    return (
      <PlainSheet
        isBn={isBn}
        page="shift"
        onClose={onClose}
        onBack={back}
        depth={depth + 1}
        title={draft.id ? (isBn ? "Sesa bere" : "Edit hours") : isBn ? "Fa bere ka ho" : "Add hours"}
        footer={
          <MainButton
            isBn={isBn}
            need={need}
            onClick={() => {
              saveTime({ id: draft.id, employeeId: employee.id, in: new Date(from).toISOString(), out: draft.out ? new Date(to).toISOString() : undefined });
              back();
            }}
          >
            {isBn ? "Kora" : "Save"}
          </MainButton>
        }
        calendar={
          picking
            ? {
                title: isBn ? "Da" : "Date",
                day: draft.day,
                max: Date.now(),
                onPick: day => {
                  setDraft({ ...draft, day });
                  setPicking(false);
                },
              }
            : null
        }
        onPickClose={() => setPicking(false)}
      >
        <Row label={isBn ? "Da" : "Date"} onClick={() => setPicking(true)}>
          {shortDay(draft.day)}
        </Row>
        <Field label={isBn ? "Baeɛ" : "In"} type="time" value={draft.in} onChange={v => setDraft({ ...draft, in: v })} />
        <Field label={isBn ? "Kɔeɛ" : "Out"} type="time" value={draft.out} onChange={v => setDraft({ ...draft, out: v })} />
        <Row label={isBn ? "Ne nyinaa" : "Total"} sum end>
          {ahead ? (isBn ? "Bere no nsoeɛ" : "Not that late yet") : !isNaN(to) ? hoursText(to - from) : open && !isNaN(from) ? hoursText(Math.max(0, now - from)) : "—"}
        </Row>
        {draft.id ? (
          <button
            type="button"
            onClick={() => {
              deleteTime(draft.id!);
              back();
            }}
            className="block mt-1 py-1.5 text-sm text-ink/55 cursor-pointer"
          >
            {isBn ? "Pepa bere yi" : "Delete these hours"}
          </button>
        ) : null}
      </PlainSheet>
    );
  }

  const change = (e: TimeEntry) => setDraft({ id: e.id, day: dayStart(Date.parse(e.in)), in: clockText(e.in), out: clockText(e.out) });
  return (
    <PlainSheet
      isBn={isBn}
      page="hours"
      onClose={onClose}
      onBack={onBack}
      depth={depth}
      title={isBn ? "Bere a wɔyɛɛ adwuma" : "Hours"}
      footer={
        <button type="button" onClick={() => clock(employee.id)} className={mainButton}>
          {working ? (isBn ? "Kɔ fie" : "Clock out") : isBn ? "Ba adwuma" : "Clock in"}
        </button>
      }
    >
      <Hero label={new Date().toLocaleDateString("en-US", { month: "long" })} right={working ? `${isBn ? "Ɔwɔ adwuma mu efi" : "At work since"} ${timeOf(working.in)}` : null}>
        {total(monthRange())}
      </Hero>
      <Row label={isBn ? "Nnanson a atwam" : "Last 7 days"}>{total(lastDaysRange(7))}</Row>
      <Row label={isBn ? "Ɛnnɛ" : "Today"}>{total(lastDaysRange(1))}</Row>
      {mine.length ? <Part>{isBn ? "Nna" : "Shifts"}</Part> : null}
      {(all ? mine : mine.slice(0, LATEST)).map(e => (
        <ListRow
          key={e.id}
          tight
          leads
          name={dayText(Date.parse(e.in), isBn)}
          sub={`${timeOf(e.in)} – ${e.out ? timeOf(e.out) : isBn ? "seesei" : "now"}`}
          value={hoursText(lengthOf(e, now))}
          onClick={() => change(e)}
        />
      ))}
      {!all && mine.length > LATEST ? (
        <button type="button" onClick={() => setAll(true)} className={`${greenLink} h-11 pr-6`}>
          {isBn ? "Hwɛ nyinaa" : "See all"} <span className="num">{mine.length}</span>
        </button>
      ) : null}
      <button type="button" onClick={() => setDraft({ day: dayStart(Date.now()), in: "", out: "" })} className={`${greenLink} block w-full text-left min-h-[47px]`}>
        + {isBn ? "Fa bere ka ho" : "Add hours"}
      </button>
    </PlainSheet>
  );
}
