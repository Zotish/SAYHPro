import { useState } from "react";
import PlainSheet, { Tap, mainButton } from "./SheetKit";
import { RIGHTS, type Right } from "../utils/rights";

interface RightsSheetProps {
  isBn: boolean;
  title: string;
  value: readonly Right[];
  onClose: () => void;
  onBack?: () => void;
  onDone: (rights: Right[]) => void;
}

/** What one person may open. */
export default function RightsSheet({ isBn, title, value, onClose, onBack, onDone }: RightsSheetProps) {
  const [on, setOn] = useState<Right[]>([...value]);
  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={onBack}
      title={title}
      footer={
        <button type="button" onClick={() => onDone(RIGHTS.map(r => r.id).filter(id => on.includes(id)))} className={mainButton}>
          {isBn ? "Kora" : "Save"}
        </button>
      }
    >
      {RIGHTS.map((r, i) => (
        <Tap
          key={r.id}
          tick
          bare
          label={isBn ? r.labelBn : r.label}
          on={on.includes(r.id)}
          end={i === RIGHTS.length - 1}
          onClick={() => setOn(now => (now.includes(r.id) ? now.filter(x => x !== r.id) : [...now, r.id]))}
        />
      ))}
    </PlainSheet>
  );
}
