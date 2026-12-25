import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";

interface Props {
  isBn: boolean;
  /** What is deleted, in both languages: "customer", "otɔfoɔ". */
  what: string;
  whatBn: string;
  onEdit: () => void;
  onDelete: () => void;
}

/** The last line of a record's popup: put it right, or take it out (which takes a second tap). */
export default function EditDelete({ isBn, what, whatBn, onEdit, onDelete }: Props) {
  const [sure, setSure] = useState(false);
  const button = "flex-1 h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer";
  return (
    <div className="flex gap-2">
      {sure ? null : (
        <button type="button" onClick={onEdit} className={`${button} text-ink hover:bg-nv-100`}>
          <Pencil size={14} /> {isBn ? "Sesa" : "Edit"}
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setSure(!sure);
          if (sure) onDelete();
        }}
        className={`${button} ${sure ? "bg-ink text-white" : "text-ink hover:bg-nv-100"}`}
      >
        <Trash2 size={14} /> {sure ? (isBn ? "Tap bio na pepa" : `Tap again to delete this ${what}`) : isBn ? `Pepa ${whatBn} yi` : `Delete ${what}`}
      </button>
    </div>
  );
}
