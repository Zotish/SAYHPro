import { useState } from "react";
import { useApp, type Product } from "../context/AppContext";
import { inSellingOrder } from "../utils/stock";
import BatchFields, { NO_BATCH, batchNeed, batchOf, batchText } from "./BatchFields";
import { ListRow, Thumb } from "./PlainPage";
import PlainSheet, { Field, MainButton, Row, Words, canType } from "./SheetKit";

/** Puts the count of one item right: goods that came in, or goods that were damaged or lost. */
export default function AdjustSheet({ item, isBn, onClose }: { item: Product; isBn: boolean; onClose: () => void }) {
  const { batches, adjustStock, tNum } = useApp();
  const [way, setWay] = useState<"in" | "out">("in");
  // Empty until a number is typed: nothing is ever saved by a tap alone
  const [count, setCount] = useState("");
  const [reason, setReason] = useState("");
  // More goods may come in with a batch number and date; those that go out come from one
  const [batch, setBatch] = useState(NO_BATCH);
  const [fromBatch, setFromBatch] = useState("");
  const [picking, setPicking] = useState(false);

  const n = Number(count) || 0;
  const own = inSellingOrder(batches.filter(b => b.productId === item.id && b.qty > 0), Date.now());
  const chosen = own.find(b => b.id === fromBatch);
  const any = isBn ? "Biara" : "Any";

  const save = () => {
    const { batchNo, expiry } = batchOf(batch);
    if (way === "in") adjustStock(item.id, n, reason.trim() || "Manual Stock Addition", { no: batchNo, expiry });
    else adjustStock(item.id, -n, reason.trim() || "Damage / Wastage Write-off", { id: fromBatch || undefined });
    onClose();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Siesie akorae" : "Adjust stock"}
      footer={
        <MainButton isBn={isBn} onClick={save} need={n <= 0 ? (isBn ? "Dodoɔ" : "Quantity") : way === "in" && batchNeed(batch, isBn)}>
          {isBn ? "Kora" : "Save"}
        </MainButton>
      }
      list={
        picking
          ? {
              title: "Batch",
              value: fromBatch,
              items: [{ id: "", label: any }, ...own.map(b => ({ id: b.id, label: batchText(b), value: tNum(b.qty) }))],
              onPick: id => {
                setFromBatch(id);
                setPicking(false);
              },
            }
          : null
      }
      onPickClose={() => setPicking(false)}
    >
      <ListRow
        tight
        className="border-transparent"
        pic={<Thumb src={item.image} />}
        name={isBn ? item.nameBn : item.name}
        sub={`${isBn ? "Akorae seesei" : "In stock"} ${tNum(item.stock)}`}
      />
      <Words
        fit
        value={way}
        onChange={setWay}
        items={[
          { id: "in", label: isBn ? "Fa ka ho" : "Add stock" },
          { id: "out", label: isBn ? "Sɛee / Afiri mu" : "Damage / Out" },
        ]}
      />
      <Field label={isBn ? "Dodoɔ" : "Quantity"} count value={count} onChange={setCount} autoFocus={canType()} />
      {way === "in" ? (
        <BatchFields value={batch} onChange={setBatch} isBn={isBn} open />
      ) : own.length > 0 ? (
        <Row label="Batch" onClick={() => setPicking(true)}>
          {chosen ? batchText(chosen) : any}
        </Row>
      ) : null}
      <Field label={isBn ? "Nteaseɛ" : "Reason"} value={reason} onChange={setReason} placeholder={isBn ? "Fa ka ho" : "Add"} end />
    </PlainSheet>
  );
}
