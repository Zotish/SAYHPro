import { useState } from "react";
import { useApp } from "../context/AppContext";
import { Row, type PickList } from "./SheetKit";

/** The line of a sheet that says from or into which account, and the list it opens. */
export default function useAccountPick(label: string, first?: string) {
  const { accounts, user, formatTaka } = useApp();
  const [id, setId] = useState(first);
  const [picking, setPicking] = useState(false);
  const account = accounts.find(a => a.id === id) ?? accounts[0];
  // How much is in each is for those who may see the shop's money
  const amounts = !user || user.rights.includes("money");
  const list: PickList | null = picking
    ? {
        title: label,
        value: account?.id,
        items: accounts.map(a => ({ id: a.id, label: a.name, value: amounts ? formatTaka(a.balance) : undefined })),
        onPick: next => {
          setId(next);
          setPicking(false);
        },
      }
    : null;
  return {
    accountId: account?.id ?? "cash",
    accountLine: (end?: boolean) => (
      <Row label={label} onClick={() => setPicking(true)} end={end}>
        {account?.name}
      </Row>
    ),
    list,
    close: () => setPicking(false),
  };
}
