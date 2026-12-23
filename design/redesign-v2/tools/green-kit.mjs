// Pieces the green-button boards are built from. Every number passed in comes from the demo shop.
import { readFileSync } from "node:fs";
const ICONS = new URL("../../../node_modules/lucide-react/dist/esm/icons/", import.meta.url);
const cache = {};
/** The app's own icon set (lucide), as inline SVG. */
export const icon = (name, size = 20, w = 1.6) => {
  cache[name] ??= Function(`return ${readFileSync(new URL(name + ".mjs", ICONS), "utf8").match(/const __iconNode = (\[[\s\S]*?\]);\n/)[1]}`)();
  const body = cache[name].map(([tag, { key, ...a }]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
};
export const draw = (paths, size = 26) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const chev = `<span class="chv">${icon("chevron-right", 16, 1.8)}</span>`.replace("<span", '<span style="display:grid"');
const caret = '<i class="caret"></i>';
export const cedi = n => "₵" + Number(n).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });

/** One line: name left, value right. go = opens a list, on = being typed, end = no hairline, sum = the total. */
export const ln = (k, v, o = {}) => `<div class="ln ${["on", "end", "sum", "item"].filter(c => o[c]).join(" ")}"><span class="k">${o.dot ? `<i class="dot ${o.dot === true ? "" : o.dot}"></i>` : ""}${k}</span><span class="v">${v}${o.on ? caret : ""}${o.go ? chev : ""}</span></div>`;
/** The two small headings over a list of taps, lined up with its columns. */
export const th = (a, b) => `<div class="tap th"><span class="n">${a}</span><span class="r">${b}</span><span class="ck"></span></div>`;
/** Two choices side by side, each with its own arrow. */
export const pair = (a, b, o = {}) => `<div class="ln item ${o.end ? "end" : ""}"><span class="v">${a}${chev}</span><span class="v">${b}${chev}</span></div>`;
export const none = '<span class="none">Add</span>';
export const step = v => `<span class="st"><b>${icon("minus", 18, 1.8)}</b><span>${v}</span><b>${icon("plus", 18, 1.8)}</b></span>`;
export const words = (list, on, fit) => `<div class="words ${fit ? "fit" : ""}">${list.map((w, i) => `<span class="${i === on ? "on" : ""}">${w}</span>`).join("")}</div>`;
/** A big row to tap. i = icon, m = small fact, r = value, on = the chosen one, tick = several may be chosen. */
export const tap = (n, o = {}) => `<div class="tap ${o.on ? "on" : ""} ${o.end ? "end" : ""}">${o.tick ? `<span class="tick">${o.on ? icon("check", 14, 3) : ""}</span>` : ""}${o.i ? `<span class="ic">${o.i.startsWith("<") ? o.i : icon(o.i, 21)}</span>` : ""}<span class="n">${n}</span>${o.m ? `<span class="m">${o.m}</span>` : ""}${o.r ? `<span class="r">${o.r}</span>` : ""}${o.go ? chev : o.tick || o.nock ? "" : `<span class="ck">${o.on ? icon("check", 18, 2) : ""}</span>`}</div>`;
export const btn = (t, i) => `<button class="btn">${i ? icon(i, 18, 1.8) : ""}${t}</button>`;
export const link = t => `<span class="link">${t}</span>`;
export const hero = (label, v) => `<div class="hero"><div class="label">${label}</div><div class="big">${v}</div></div>`;
export const amt = (v, cur = "₵") => `<div class="amt">${cur ? `<small>${cur}</small>` : ""}${v}${caret}</div>`;
export const under = t => `<div class="under">${t}</div>`;
export const pad = (left = ".") => `<div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<span>${n}</span>`).join("")}<span class="${left.length > 1 ? "w" : ""}">${left}</span><span>0</span><span>${icon("delete", 22)}</span></div>`;
export const typed = (v, pre) => `<div class="typed">${pre ? `<small>${pre}</small>` : ""}${v}${caret}</div>`;
export const steps = (n, of) => `<div class="steps">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</div>`;
export const q = t => `<div class="q">${t}</div>`;
export const lab = t => `<div class="lab">${t}</div>`;
/** Name | bar | value. parts = [[percent, "lt"?], …]; ck = this list is also how you choose. */
export const hb = (n, parts, r, o = {}) => `<div class="hb ${o.on ? "on" : ""} ${o.ck ? "ck" : ""}" ${o.cols ? `style="grid-template-columns:${o.cols}"` : ""}><span>${n}</span><span class="t">${parts.map(([w, c]) => `<i class="${c || ""}" style="width:${w}%"></i>`).join("")}</span><span class="r">${r}</span>${o.ck ? `<span class="c">${o.on ? icon("check", 16, 2.2) : ""}</span>` : ""}</div>`;
/** One bar cut into parts: [[amount, "lt" | "no" | ""], …] */
export const stack = (parts, h, knob) => `<div class="stack" ${h ? `style="height:${h}px"` : ""}>${parts.map(([v, c], i) => `<i class="${c || ""}" style="flex:${v} 1 0">${knob === i ? '<b class="knob"></b>' : ""}</i>`).join("")}</div>`;
export const ends = (...t) => `<div class="ends">${t.map(x => `<span>${x}</span>`).join("")}</div>`;
export const gap = big => `<div class="gap ${big ? "l" : ""}"></div>`;
export const sheet = (title, ...parts) => `<div class="sheet"><div class="grab"></div><div class="hd"><span>${title}</span>${icon("x", 22, 1.6)}</div>${parts.join("\n")}</div>`;
const cap = (letter, text, best) => `<div class="cap"><span><b>${letter}</b> · ${text}</span>${best ? '<span class="best">Suggested</span>' : ""}</div>`;

export const board = b => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${b.no} ${b.from} → ${b.to}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap">
<link rel="stylesheet" href="../base.css"><link rel="stylesheet" href="green.css"></head>
<body><div class="board"><h1><span class="no">${b.no}</span><span class="to">${b.from} →</span><span>${b.to}</span></h1><div class="grid">
<div>${`<div class="cap"><span>Now</span></div>`}<div class="phone now"><img src="now/${b.key}.jpg" alt="${b.to} today"></div></div>
${["A", "B", "C"].map(L => `<div>${cap(L, b[L][0], b.best === L)}<div class="phone"><img class="behind" src="now/behind-${b.key}.jpg" alt=""><div class="dim"></div>${b[L][1]}</div></div>`).join("\n")}
</div></div></body></html>
`;
