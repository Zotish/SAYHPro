import { useRef, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { useApp } from "../context/AppContext";
import { newId } from "../utils/ids";
import { COLUMNS, SAMPLE_CSV, guessColumns, hasHeading, planImport, readTable, type Column, type FileProblem, type Mapping, type RowProblem, type Table } from "../utils/itemImport";
import { downloadBlob } from "../utils/pdf";
import PlainSheet, { Hero, MainButton, Row, greenLink, mainButton } from "./SheetKit";

const FILE_PROBLEM: Record<FileProblem, { en: string; bn: string }> = {
  "old-excel": { en: "This is an old Excel file. Save it as .xlsx or CSV first.", bn: "Eyi yɛ Excel dada. Di kan kora no sɛ .xlsx anaa CSV." },
  unreadable: { en: "This file cannot be read. Use an Excel (.xlsx) or CSV file.", bn: "Yɛntumi nkenkan fael yi. Fa Excel (.xlsx) anaa CSV." },
  empty: { en: "There is nothing in this file.", bn: "Biribiara nni fael yi mu." },
};
const ROW_PROBLEM: Record<RowProblem, { en: string; bn: string }> = {
  "no-name": { en: "no name", bn: "din nni hɔ" },
  "no-price": { en: "no selling price", bn: "tɔn boɔ nni hɔ" },
  twice: { en: "twice in the file", bn: "ɛwɔ hɔ mprenu" },
};
const NOT_IN_FILE = "-1";

/** Reads a list of items from an Excel or CSV file: shows what will happen, then does it in one tap. */
export default function ImportItemsSheet({ isBn, onClose }: { isBn: boolean; onClose: () => void }) {
  const { products, addProducts, tNum } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState("");
  const [problem, setProblem] = useState<FileProblem | null>(null);
  const [table, setTable] = useState<Table | null>(null);
  const [map, setMap] = useState<Mapping>({});
  const [page, setPage] = useState<"plan" | "columns" | "new" | "changes" | "problems">("plan");
  const [picking, setPicking] = useState<Column | null>(null);

  const read = async (picked: File) => {
    const found = await readTable(picked);
    setFile(picked.name);
    if (typeof found === "string") {
      setTable(null);
      return setProblem(found);
    }
    const guess = guessColumns(found[0]);
    setProblem(null);
    setTable(found);
    setMap(guess);
    setPage(guess.name === undefined || guess.sellPrice === undefined ? "columns" : "plan");
  };

  const chooser = (
    <input
      ref={input}
      type="file"
      accept=".csv,.tsv,.txt,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      aria-label={isBn ? "Paw fael" : "Choose a file"}
      className="sr-only"
      onChange={e => {
        const picked = e.target.files?.[0];
        e.target.value = "";
        if (picked) read(picked);
      }}
    />
  );
  const title = isBn ? "Fa nneɛma firi fael mu" : "Import items";

  if (!table) {
    return (
      <PlainSheet
        isBn={isBn}
        onClose={onClose}
        title={title}
        footer={
          <button type="button" onClick={() => input.current?.click()} className={mainButton}>
            {isBn ? "Paw fael" : "Choose a file"}
          </button>
        }
      >
        {chooser}
        <div className="flex flex-col items-center gap-3 pt-6 pb-3 text-center">
          <FileSpreadsheet size={40} strokeWidth={1.3} className="text-em-700" aria-hidden />
          <p className="text-[15px] text-ink" role={problem ? "alert" : undefined}>
            {problem ? FILE_PROBLEM[problem][isBn ? "bn" : "en"] : isBn ? "Excel (.xlsx) anaa CSV" : "Excel (.xlsx) or CSV"}
          </p>
          <button type="button" onClick={() => downloadBlob(new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8" }), "items-example.csv")} className={greenLink}>
            {isBn ? "Gye nhwɛsoɔ fael" : "Get an example file"}
          </button>
        </div>
      </PlainSheet>
    );
  }

  const heading = hasHeading(table);
  const width = Math.max(...table.map(r => r.length));
  /** What a column is called: its heading, or its letter and first value when the file has none. */
  const columnName = (at: number) => (heading && table[0][at]) || `${String.fromCharCode(65 + (at % 26))}${table[0][at] ? ` (${table[0][at]})` : ""}`;
  const plan = planImport(table, map, products, () => `G-${newId()}`);
  const ready = map.name !== undefined && plan.fresh.length + plan.changes.length > 0;
  const words = [
    plan.fresh.length ? `${isBn ? "Fa ka ho" : "Add"} ${tNum(plan.fresh.length)}` : "",
    plan.changes.length ? `${isBn ? "sesa" : "update"} ${tNum(plan.changes.length)}` : "",
  ].filter(Boolean).join(", ");

  if (page === "columns") {
    return (
      <PlainSheet
        isBn={isBn}
        onClose={onClose}
        onBack={() => setPage("plan")}
        title={isBn ? "Emu nkyekyɛmu" : "Columns"}
        footer={
          <MainButton isBn={isBn} onClick={() => setPage("plan")} need={map.name === undefined && COLUMNS.find(c => c.id === "name")![isBn ? "labelBn" : "label"]}>
            {isBn ? "Ɛyɛ" : "Done"}
          </MainButton>
        }
        list={
          picking
            ? {
                title: COLUMNS.find(c => c.id === picking)![isBn ? "labelBn" : "label"],
                value: String(map[picking] ?? NOT_IN_FILE),
                items: [
                  ...Array.from({ length: width }, (_, at) => ({ id: String(at), label: columnName(at), note: heading ? table.slice(1).map(r => r[at]).find(Boolean) : undefined })),
                  { id: NOT_IN_FILE, label: isBn ? "Ɛnni fael no mu" : "Not in the file" },
                ],
                onPick: id => {
                  setMap(m => {
                    // A column of the file means one thing only
                    const next = Object.fromEntries(Object.entries(m).filter(([c, at]) => c !== picking && String(at) !== id)) as Mapping;
                    return id === NOT_IN_FILE ? next : { ...next, [picking]: Number(id) };
                  });
                  setPicking(null);
                },
              }
            : null
        }
        onPickClose={() => setPicking(null)}
      >
        {COLUMNS.map((c, i) => (
          <Row key={c.id} label={isBn ? c.labelBn : c.label} onClick={() => setPicking(c.id)} end={i === COLUMNS.length - 1}>
            {map[c.id] === undefined ? <span className="text-ink/35">{c.id === "name" || c.id === "sellPrice" ? (isBn ? "Paw" : "Choose") : "–"}</span> : columnName(map[c.id]!)}
          </Row>
        ))}
      </PlainSheet>
    );
  }

  if (page !== "plan") {
    const rows =
      page === "problems"
        ? plan.problems.map(p => ({ left: `${tNum(p.row)}. ${p.name || "–"}`, right: ROW_PROBLEM[p.why][isBn ? "bn" : "en"] }))
        : page === "new"
        ? plan.fresh.map(p => ({ left: p.name, right: `₵${tNum(p.sellPrice)} · ${tNum(p.stock)}` }))
        : plan.changes.map(c => ({ left: c.name, right: Object.keys(c.change).filter(k => k !== "nameBn").map(k => COLUMNS.find(x => x.id === k)?.[isBn ? "labelBn" : "label"] || k).join(", ") }));
    return (
      <PlainSheet isBn={isBn} onClose={onClose} onBack={() => setPage("plan")} title={page === "problems" ? (isBn ? "Yɛagya" : "Left out") : page === "new" ? (isBn ? "Foforɔ" : "New") : isBn ? "Nsesaeɛ" : "Changes"}>
        {rows.slice(0, 200).map((r, i) => (
          <Row key={i} item label={r.left}>
            <span className="text-sm text-ink/55">{r.right}</span>
          </Row>
        ))}
        {rows.length > 200 ? <p className="num py-3 text-[13px] text-ink/55">{isBn ? `ne afoforɔ ${tNum(rows.length - 200)}` : `and ${tNum(rows.length - 200)} more`}</p> : null}
      </PlainSheet>
    );
  }

  return (
    <PlainSheet
      isBn={isBn}
      onClose={onClose}
      title={title}
      footer={
        <button
          type="button"
          disabled={!ready}
          onClick={() => {
            addProducts(plan.fresh, plan.changes);
            onClose();
          }}
          className={mainButton}
        >
          {ready ? words : isBn ? "Biribiara nni hɔ a wode bɛka ho" : "Nothing to add"}
        </button>
      }
    >
      {chooser}
      <Hero
        label={file}
        right={
          <button type="button" onClick={() => input.current?.click()} className={greenLink}>
            {isBn ? "Sesa" : "Change"}
          </button>
        }
      >
        {tNum(table.length - (heading ? 1 : 0))} {isBn ? "nneɛma" : table.length - (heading ? 1 : 0) === 1 ? "item" : "items"}
      </Hero>
      <Row label={isBn ? "Foforɔ" : "New"} onClick={plan.fresh.length ? () => setPage("new") : undefined}>
        {tNum(plan.fresh.length)}
      </Row>
      <Row label={isBn ? "Nsesaeɛ" : "Changes"} onClick={plan.changes.length ? () => setPage("changes") : undefined}>
        {tNum(plan.changes.length)}
      </Row>
      {plan.same ? <Row label={isBn ? "Ɛte sɛ dada" : "Already the same"}>{tNum(plan.same)}</Row> : null}
      {plan.problems.length ? (
        <Row label={isBn ? "Yɛagya" : "Left out"} onClick={() => setPage("problems")}>
          {tNum(plan.problems.length)}
        </Row>
      ) : null}
      <Row label={isBn ? "Emu nkyekyɛmu" : "Columns"} onClick={() => setPage("columns")} end>
        {tNum(Object.keys(map).length)}
      </Row>
    </PlainSheet>
  );
}
