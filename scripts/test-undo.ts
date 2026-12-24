/**
 * Tests for taking one action back (src/utils/undo.ts). Undo has to leave every
 * record exactly as it was before that action, and must not touch anything that
 * has happened since.
 */

import { undoFields, undoRows } from "../src/utils/undo.ts";

let passed = 0;
let failed = 0;
function assert(condition: boolean, testName: string, details?: unknown) {
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${testName}`, details ?? "");
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

interface Account { id: string; balance: number; in: number; out: number }
interface Customer { id: number; name: string; due: number; status: string; lastPayment?: string }

console.log("\n1. Nothing else happened");
{
  const before: Customer[] = [
    { id: 1, name: "Abena Osei", due: 1200, status: "due" },
    { id: 2, name: "Yaw Addo", due: 150, status: "due" },
  ];
  const after = before.map(c => (c.id === 1 ? { ...c, due: 0, status: "regular", lastPayment: "Today" } : c));
  assert(undoRows(after, before, after) === before, "The list is the very one from before");
  assert(undoRows(after, before, before) === after, "A list the action did not touch is left as it is");
  const copy = [...after];
  assert(same(undoRows(copy, before, after), before), "Field by field it comes to the same, and a field the action added is gone", undoRows(copy, before, after));
}

console.log("\n2. Something else happened since");
{
  // ₵200 collected into Cash, then a ₵45.50 sale into Cash and a ₵30 one into MoMo, then Undo
  const before: Account[] = [
    { id: "cash", balance: 4850.1, in: 9000, out: 4149.9 },
    { id: "momo", balance: 2310, in: 2310, out: 0 },
  ];
  const add = (list: Account[], id: string, n: number) => list.map(a => (a.id === id ? { ...a, balance: a.balance + n, in: a.in + n } : a));
  const after = add(before, "cash", 200);
  const now = add(add(after, "cash", 45.5), "momo", 30);
  const back = undoRows(now, before, after);
  assert(same(back[0], { id: "cash", balance: 4895.6, in: 9045.5, out: 4149.9 }), "Only the ₵200 comes off the account, the sale stays", back[0]);
  assert(back[1] === now[1], "The other account is not touched");
}
{
  // Paid ₵400 out, then Undo
  const before: Account[] = [{ id: "cash", balance: 500, in: 500, out: 0 }];
  const after = [{ id: "cash", balance: 100, in: 500, out: 400 }];
  const now = [{ id: "cash", balance: 130, in: 530, out: 400 }];
  assert(same(undoRows(now, before, after), [{ id: "cash", balance: 530, in: 530, out: 0 }]), "Money paid out comes back on top of what came in since");
}
{
  const before: Customer[] = [{ id: 1, name: "Abena", due: 100, status: "due" }];
  const after = [{ ...before[0], due: 0, status: "regular" }];
  const now = [{ ...after[0], name: "Abena Osei" }];
  assert(same(undoRows(now, before, after), [{ id: 1, name: "Abena Osei", due: 100, status: "due" }]), "A name corrected since is kept");
  const vip = [{ ...after[0], status: "vip" }];
  assert(same(undoRows(vip, before, after), [{ id: 1, name: "Abena", due: 100, status: "vip" }]), "A word changed since is kept, the money still goes back");
}

console.log("\n3. Added and removed records");
{
  const list = (...ids: number[]) => ids.map(id => ({ id, name: `N${id}` }));
  assert(same(undoRows(list(9, 3, 1, 2), list(1, 2), list(3, 1, 2)), list(9, 1, 2)), "What the action added goes, what was added since stays");
  assert(same(undoRows(list(9, 1, 4), list(1, 2, 3, 4), list(1, 4)), list(9, 1, 2, 3, 4)), "What it removed returns to its place, in order");
  assert(same(undoRows(list(9), list(1, 2), []), list(9, 1, 2)), "A cleared list comes back whole, under what arrived since");
  assert(same(undoRows(list(2, 3), list(1, 2, 3), list(2, 3)), list(1, 2, 3)), "The first of the list returns to the top");
  assert(same(undoRows(list(9, 2, 3), list(1, 2, 3), list(2, 3)), list(9, 1, 2, 3)), "…but under one added since");
  assert(same(undoRows(list(3), list(1, 2, 3), list(1, 3)), list(2, 3)), "It still returns when the one before it has gone since");
  // Two notices of one purchase can carry the same number
  assert(same(undoRows(list(7, 7, 1), list(1), list(7, 7, 1).slice()), list(1)), "Two records with one id both go");
}

console.log("\n4. Maps kept by id");
{
  const before = { oct: { ref: "A" } } as Record<string, { ref: string }>;
  const after = { ...before, nov: { ref: "B" } };
  assert(undoFields(after, before, after) === before, "A paid month is unpaid again");
  const now = { ...after, dec: { ref: "C" } };
  const back = undoFields(now, before, after);
  assert(same(back, { oct: { ref: "A" }, dec: { ref: "C" } }) && !("nov" in back), "Another month paid since stays paid", back);
}

console.log(`\nResults: ${passed} passed, ${failed} failed.\n`);
if (failed > 0) process.exit(1);
