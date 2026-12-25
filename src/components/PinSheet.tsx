import { useState } from "react";
import BottomSheet from "./BottomSheet";
import PinPad from "./PinPad";
import { greenLink } from "./SheetKit";
import { PIN_LENGTH, makePin, type Pin } from "../utils/rights";

interface PinSheetProps {
  isBn: boolean;
  /** Whose PIN this is. */
  title: string;
  onClose: () => void;
  onBack?: () => void;
  onDone: (pin: Pin) => void;
  /** There is one already, and it may go. */
  onRemove?: () => void;
}

/** Chooses a PIN: typed once, then once more. */
export default function PinSheet({ isBn, title, onClose, onBack, onDone, onRemove }: PinSheetProps) {
  const [first, setFirst] = useState("");
  const [value, setValue] = useState("");
  const [differs, setDiffers] = useState(false);

  const change = (pin: string) => {
    setValue(pin);
    setDiffers(false);
    if (pin.length < PIN_LENGTH) return;
    // The last dot is seen filled before the page moves on
    window.setTimeout(() => {
      if (!first) setFirst(pin);
      else if (first === pin) return onDone(makePin(pin));
      else {
        setFirst("");
        setDiffers(true);
      }
      setValue("");
    }, 140);
  };

  return (
    <BottomSheet plain open onClose={onClose} onBack={onBack} depth={onBack ? 2 : 1} title={title}>
      <div className="pt-5 pb-2">
        <PinPad
          isBn={isBn}
          value={value}
          onChange={change}
          note={differs ? (isBn ? "Ɛnyɛ pɛ. San yɛ bio" : "Not the same, start again") : first ? (isBn ? "Bio" : "Once more") : isBn ? "Nɔma 4" : "4 digits"}
        />
        {onRemove ? (
          <button type="button" onClick={onRemove} className={`${greenLink} block mx-auto mt-3 py-1.5`}>
            {isBn ? "Yi PIN no" : "Remove PIN"}
          </button>
        ) : null}
      </div>
    </BottomSheet>
  );
}
