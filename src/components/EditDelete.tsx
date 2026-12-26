import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";

interface Props {
  isBn: boolean;
  /** What is deleted, in both languages: "customer", "otɔfoɔ". */
  what: string;
  whatBn: string;
  /** Left out when there is nothing to put right. */
  onEdit?: () => void;
  /** Another word for the first button, for a record that is closed and not edited. */
  edit?: string;
  onDelete: () => void;
}

/** The last line of a record's popup: put it right, or take it out (which takes a second tap). */
export default function EditDelete({ isBn, what, whatBn, onEdit, edit, onDelete }: Props) {
  const [sure, setSure] = useState(false);
  const button = "flex-1 h-10 rounded-xl text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer";
  return (
    <div className="flex gap-2">
      {sure || !onEdit ? null : (
        <button type="button" onClick={onEdit} className={`${button} text-em-700 hover:text-em-800`}>
          {edit ?? (
            <>
              <Pencil size={15} strokeWidth={1.8} /> {isBn ? "Sesa" : "Edit"}
            </>
          )}
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setSure(!sure);
          if (sure) onDelete();
        }}
        className={`${button} ${sure ? "bg-ink text-white" : "text-em-700 hover:text-em-800"}`}
      >
        <Trash2 size={15} strokeWidth={1.8} /> {sure ? (isBn ? "Tap bio na pepa" : `Tap again to delete this ${what}`) : isBn ? `Pepa ${whatBn} yi` : `Delete ${what}`}
      </button>
    </div>
  );
}
