import { Fragment, useState } from "react";
import { X } from "lucide-react";
import { useApp, type AddOn, type AddOnSet } from "../context/AppContext";
import { addOnsText } from "../utils/addOns";
import { newId } from "../utils/ids";
import { ListRow, plain } from "./PlainPage";
import PlainSheet, { AmountInput, BareInput, Field, MainButton, Part, Tap, TickBox, greenLink, mainButton, rawAmount } from "./SheetKit";

/** The add-ons of an item to tick, on its way into a cart or an order. */
export function AddOnTaps({ sets, chosen, onChange }: { sets: AddOnSet[]; chosen: AddOn[]; onChange: (chosen: AddOn[]) => void }) {
  const { formatTaka } = useApp();
  return (
    <>
      {sets.map(set => (
        <Fragment key={set.id}>
          <Part>{set.name}</Part>
          {set.options.map(o => {
            const on = chosen.some(a => a.id === o.id);
            return (
              <Tap
                key={o.id}
                tick
                on={on}
                label={o.name}
                value={o.price ? `+${formatTaka(o.price)}` : undefined}
                onClick={() => onChange(on ? chosen.filter(a => a.id !== o.id) : [...chosen, o])}
              />
            );
          })}
        </Fragment>
      ))}
    </>
  );
}

/** What stands on an item's "Add-ons" line. */
export const addOnsLine = (ids: string[], sets: AddOnSet[]) => ids.flatMap(id => sets.find(s => s.id === id)?.name || []).join(", ");

interface AddOnPagesProps {
  isBn: boolean;
  /** How often "back" can be pressed on the first page. */
  depth: number;
  /** The sets on the item. */
  value: string[];
  onChange: (ids: string[]) => void;
  onBack: () => void;
  onClose: () => void;
}

interface Draft {
  id?: string;
  name: string;
  options: Array<{ id: string; name: string; price: string }>;
}

const emptyLine = () => ({ id: `AO-${newId()}`, name: "", price: "" });

/** Which add-ons go with an item, and the page to write a set of them. */
export default function AddOnPages({ isBn, depth, value, onChange, onBack, onClose }: AddOnPagesProps) {
  const { addOnSets, saveAddOnSet, deleteAddOnSet, formatTaka } = useApp();
  const [draft, setDraft] = useState<Draft | null>(null);

  if (draft) {
    const options = draft.options.filter(o => o.name.trim());
    const setOption = (id: string, change: Partial<Draft["options"][number]>) =>
      setDraft({ ...draft, options: draft.options.map(o => (o.id === id ? { ...o, ...change } : o)) });
    const save = () => {
      const id = saveAddOnSet({ id: draft.id, name: draft.name.trim(), options: options.map(o => ({ id: o.id, name: o.name.trim(), price: Number(o.price) || 0 })) });
      if (!draft.id) onChange([...value, id]);
      setDraft(null);
    };
    return (
      <PlainSheet
        isBn={isBn}
        page="add-on-set"
        onClose={onClose}
        onBack={() => setDraft(null)}
        depth={depth + 1}
        title={draft.id ? (isBn ? "Sesa add-ons" : "Edit add-ons") : isBn ? "Add-ons foforɔ" : "New add-ons"}
        footer={
          <MainButton
            isBn={isBn}
            onClick={save}
            // In Twi both lines are called "Din"
            need={!draft.name.trim() ? (isBn ? "Din" : "Name") : !options.length && { say: isBn ? "Kyerɛw add-on baako" : "Enter an add-on", at: isBn ? undefined : "Extra meat" }}
          >
            {isBn ? "Kora" : "Save"}
          </MainButton>
        }
      >
        <Field label={isBn ? "Din" : "Name"} value={draft.name} onChange={name => setDraft({ ...draft, name })} placeholder="Extras" />
        {draft.options.map(o => (
          <div key={o.id} className="flex items-center gap-3 min-h-[47px] border-b border-nv-100 text-base sm:text-[15px] text-ink focus-within:border-em-700">
            <BareInput value={o.name} onChange={name => setOption(o.id, { name })} name={isBn ? "Din" : "Extra meat"} className="flex-1 self-stretch" />
            <AmountInput value={o.price} onChange={price => setOption(o.id, { price })} name={`${isBn ? "Boɔ" : "Price"}: ${o.name}`} />
            <button
              type="button"
              onClick={() => setDraft({ ...draft, options: draft.options.filter(x => x.id !== o.id) })}
              aria-label={`${isBn ? "Yi fi hɔ" : "Remove"}: ${o.name}`}
              className="w-9 h-9 -mr-2.5 flex items-center justify-center text-ink/45 flex-shrink-0 cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        ))}
        <button type="button" onClick={() => setDraft({ ...draft, options: [...draft.options, emptyLine()] })} className={`${greenLink} block w-full text-left min-h-[47px]`}>
          + {isBn ? "Fa ka ho" : "Add one more"}
        </button>
        {draft.id ? (
          <button
            type="button"
            onClick={() => {
              deleteAddOnSet(draft.id!);
              onChange(value.filter(id => id !== draft.id));
              setDraft(null);
            }}
            className="block mt-1 py-1.5 text-sm text-ink/55 cursor-pointer"
          >
            {isBn ? "Pepa add-ons yi" : "Delete these add-ons"}
          </button>
        ) : null}
      </PlainSheet>
    );
  }

  return (
    <PlainSheet
      isBn={isBn}
      page="add-ons"
      onClose={onClose}
      onBack={onBack}
      depth={depth}
      title="Add-ons"
      footer={
        <button type="button" onClick={onBack} className={mainButton}>
          {isBn ? "Ɛyɛ" : "Done"}
        </button>
      }
    >
      {addOnSets.map(s => {
        const on = value.includes(s.id);
        return (
          <ListRow
            key={s.id}
            pic={<TickBox on={on} />}
            name={s.name}
            sub={s.options.map(o => (o.price ? `${o.name} +${formatTaka(o.price)}` : o.name)).join(", ") || addOnsText(s.options)}
            ticked={on}
            onClick={() => onChange(on ? value.filter(id => id !== s.id) : [...value, s.id])}
            action={
              <button
                type="button"
                onClick={() => setDraft({ id: s.id, name: s.name, options: s.options.map(o => ({ id: o.id, name: o.name, price: rawAmount(o.price) })) })}
                aria-label={`${isBn ? "Sesa" : "Edit"}: ${s.name}`}
                className={plain.act}
              >
                {isBn ? "Sesa" : "Edit"}
              </button>
            }
          />
        );
      })}
      <button type="button" onClick={() => setDraft({ name: "", options: [emptyLine(), emptyLine()] })} className={`${greenLink} block w-full text-left min-h-[47px]`}>
        + {isBn ? "Add-ons foforɔ" : "New add-ons"}
      </button>
    </PlainSheet>
  );
}
