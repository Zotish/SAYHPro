// Writes one board per green button into green/.   node tools/make-green.mjs && node tools/render-green.mjs
import { existsSync, writeFileSync } from "node:fs";
import { board } from "./green-kit.mjs";
const sets = [];
for (const f of ["green-1.mjs", "green-2.mjs"]) if (existsSync(new URL(f, import.meta.url))) sets.push(...(await import("./" + f)).default);
const names = sets.map(b => { const name = String(b.no).padStart(2, "0") + "-" + b.key; writeFileSync(new URL(`../green/${name}.html`, import.meta.url), board(b)); return name; });
console.log(names.join(" "));
