import { useState } from "react";
import { daysToExpiry, expiryText, readExpiry, typeExpiry } from "../utils/stock";
import { Field, Row, type Need } from "./SheetKit";

/** As it is typed: the number on the pack, and its date ("06/27"). */
export interface BatchText {
  no: string;
  expiry: string;
}
export const NO_BATCH: BatchText = { no: "", expiry: "" };

/** Nothing typed, or a date that exists. */
const batchFits = (b: BatchText) => !b.expiry.trim() || !!readExpiry(b.expiry);
/** For the button under them, while the date typed is not one. */
export const batchNeed = (b: BatchText, isBn: boolean): Need => !batchFits(b) && { say: isBn ? "Hwɛ da a ɛbɛsɛe" : "Check the expiry date", at: isBn ? "Ɛbɛsɛe" : "Expires" };
/** As the records keep it. */
export const batchOf = (b: BatchText) => ({ batchNo: b.no.trim() || undefined, expiry: readExpiry(b.expiry) || undefined });
/** "A12 · Jun 2027" */
export const batchText = (b: { no?: string; batchNo?: string; expiry?: string }) =>
  [b.no || b.batchNo, b.expiry && expiryText(b.expiry)].filter(Boolean).join(" · ");

interface Props {
  value: BatchText;
  onChange: (b: BatchText) => void;
  isBn: boolean;
  /** Both lines at once, for a page of their own. */
  open?: boolean;
  end?: boolean;
}

/** For goods with a date on them: one line that opens into two. */
export default function BatchFields({ value, onChange, isBn, open = false, end }: Props) {
  const [opened, setOpened] = useState(open || !!value.no || !!value.expiry);
  if (!opened) return <Row label={isBn ? "Batch, da a ɛbɛsɛe" : "Batch, expiry"} onClick={() => setOpened(true)} end={end} />;
  const date = readExpiry(value.expiry);
  const gone = !!date && daysToExpiry(date, Date.now()) < 0;
  return (
    <>
      <Field label={isBn ? "Batch nɔma" : "Batch no."} value={value.no} onChange={no => onChange({ ...value, no })} placeholder="A12" />
      <Field
        label={isBn ? "Ɛbɛsɛe" : "Expires"}
        type="tel"
        value={value.expiry}
        onChange={text => onChange({ ...value, expiry: typeExpiry(text) })}
        placeholder="06/27"
        after={
          date ? (
            <span className={`text-sm flex-shrink-0 ${gone ? "text-ink font-medium" : "text-ink/55"}`}>{gone ? (isBn ? "Asɛe" : "Expired") : expiryText(date)}</span>
          ) : null
        }
        end={end}
      />
    </>
  );
}
