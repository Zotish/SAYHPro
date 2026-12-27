import { useState } from "react";
import { useApp } from "../context/AppContext";
import { syncOthers } from "../sync/cloud";
import { getSession } from "../utils/auth";
import { startShop } from "../utils/shops";
import { stockStatus } from "../utils/stock";
import PlainSheet, { Field, MainButton, Tap, canType } from "./SheetKit";
import { toast } from "./Toast";

/** One more shop for this owner: empty, or with the items of the one now open (none of them in stock yet). */
export default function AddShopSheet({ isBn, onClose, onAdded }: { isBn: boolean; onClose: () => void; onAdded: () => void }) {
  const { settings, products, menuItems, tNum } = useApp();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [copy, setCopy] = useState(products.length > 0);

  const add = () => {
    if (!name.trim()) return;
    const { ownerName, phone, businessType, taxRate, vatRegistered, tin, receiptFooter, ownerPin, staffLogin } = settings;
    startShop({ shopName: name.trim(), ownerName, phone, address: address.trim(), businessType }, getSession() || "", false, {
      // The same owner, the same tax number, and the same PIN at the door
      settings: Object.fromEntries(Object.entries({ taxRate, vatRegistered, tin, receiptFooter, ownerPin, staffLogin }).filter(([, v]) => v !== undefined)),
      ...(copy ? { products: products.map(p => ({ ...p, stock: 0, status: stockStatus(0, p.min, p.type) })), menuItems } : {}),
    });
    void syncOthers();
    toast({ type: "success", lead: name.trim(), title: isBn ? "aka ho" : "added" });
    onAdded();
  };

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={isBn ? "Dukan foforɔ" : "Add a shop"}
      footer={
        <MainButton isBn={isBn} onClick={add} need={!name.trim() && (isBn ? "Dukan din" : "Shop name")}>
          {isBn ? "Fa ka ho" : "Add"}
        </MainButton>
      }
    >
      <Field label={isBn ? "Dukan din" : "Shop name"} value={name} onChange={setName} autoFocus={canType()} />
      <Field label={isBn ? "Beaeɛ" : "Address"} value={address} onChange={setAddress} placeholder={isBn ? "sɛ ɛwɔ hɔ" : "optional"} end={!products.length} />
      {products.length > 0 && (
        <Tap tick on={copy} label={isBn ? "Fa nneɛma no nyinaa ka ho" : "With the same items"} note={tNum(products.length)} end onClick={() => setCopy(c => !c)} />
      )}
    </PlainSheet>
  );
}
