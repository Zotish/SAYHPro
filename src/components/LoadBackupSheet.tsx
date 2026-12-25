import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { useApp } from "../context/AppContext";
import { readBackup, type Backup } from "../utils/backup";
import { useCloud } from "./CloudSheet";
import PlainSheet, { Hero, Row, greenLink, mainButton } from "./SheetKit";
import { toast } from "./Toast";

/** Puts the records of a backup file in place of what is in the shop: shows whose they are first. */
export default function LoadBackupSheet({ isBn, onClose, onBack }: { isBn: boolean; onClose: () => void; onBack: () => void }) {
  const { loadRecords, tNum } = useApp();
  const cloud = useCloud();
  const input = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [wrong, setWrong] = useState(false);

  const read = async (file: File) => {
    const found = readBackup(await file.text().catch(() => ""));
    setBackup(found);
    setWrong(!found);
  };
  const choose = () => input.current?.click();
  const count = (name: "products" | "sales" | "customers" | "suppliers") => tNum(((backup?.records[name] as unknown[] | undefined) || []).length);

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      onBack={onBack}
      title={isBn ? "Fa backup san ba" : "Load backup"}
      footer={
        <button
          type="button"
          className={mainButton}
          onClick={() => {
            if (!backup) return choose();
            const undo = loadRecords(backup.records);
            toast({ type: "success", title: isBn ? "Backup no aba" : "Backup loaded", undo, undone: "Put back as it was" });
            onClose();
          }}
        >
          {backup ? (isBn ? "Fa san ba" : "Load it") : isBn ? "Paw fael" : "Choose a file"}
        </button>
      }
    >
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label={isBn ? "Paw fael" : "Choose a file"}
        className="sr-only"
        onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void read(file);
        }}
      />
      {backup ? (
        <>
          <Hero
            label={backup.at ? new Date(backup.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Backup"}
            right={
              <button type="button" onClick={choose} className={greenLink}>
                {isBn ? "Sesa" : "Change"}
              </button>
            }
          >
            {backup.shopName}
          </Hero>
          <Row label={isBn ? "Nneɛma" : "Items"}>{count("products")}</Row>
          <Row label={isBn ? "Tɔn" : "Sales"}>{count("sales")}</Row>
          <Row label={isBn ? "Atɔfoɔ" : "Customers"}>{count("customers")}</Row>
          <Row label={isBn ? "Agorɔfoɔ" : "Suppliers"} end>
            {count("suppliers")}
          </Row>
          <p className="pt-3 text-[13px] text-ink/55">
            {cloud.status === "off"
              ? isBn ? "Ɛbɛsi deɛ ɛwɔ dukan yi mu seesei ananmu" : "Takes the place of everything in this shop now"
              : isBn ? "Ɛbɛsi deɛ ɛwɔ dukan yi mu seesei ananmu, wɔ fon nyinaa so" : "Takes the place of everything in this shop now, on all its phones"}
          </p>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 pt-6 pb-3 text-center">
          <FileUp size={40} strokeWidth={1.3} className="text-em-700" aria-hidden />
          <p className="text-[15px] text-ink" role={wrong ? "alert" : undefined}>
            {wrong ? (isBn ? "Eyi nyɛ HAID backup" : "This file is not a HAID backup") : isBn ? "HAID backup fael (.json)" : "HAID backup file (.json)"}
          </p>
        </div>
      )}
    </PlainSheet>
  );
}
