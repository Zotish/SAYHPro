// Generates 3 cowrie-shell logo concepts for HAID as SVG files + a preview page.
// Usage: node scripts/generate-brand-logos.mjs public/brand
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });
const f = (n) => +n.toFixed(2);

// ---------- Brand palette (from src/index.css + Login screen) ----------
const C = {
  green: '#16A34A',
  greenDeep: '#166534',
  forest: '#14532D',
  night: '#052E16',
  gold: '#FBBF24',
  amber: '#F59E0B',
  shell: '#F4E7CC',
  shellBase: '#FFFDF8',
  spot: '#A0703F',
  spotSoft: '#C79B6A',
};

// ---------- Cowrie (ventral view: toothed aperture) ----------
// Drawn in a normalized 66 x 100 space centred on 0,0, then scaled to w x h.
function cowrie({ w, h, margin, base, slit, lip = base, ridge = null, teeth = 11, spots = false, highlight = false, outline = null }) {
  const kx = w / 66, ky = h / 100;
  const P = (x, y) => `${f(x * kx)} ${f(y * ky)}`;
  const body = `M${P(-5, -48.5)}C${P(-4, -52.5)} ${P(3, -53.5)} ${P(5, -49.5)}C${P(23, -48)} ${P(33, -28)} ${P(33, -2)}C${P(33, 26)} ${P(22, 48.5)} ${P(5, 49.5)}C${P(3, 53.5)} ${P(-4, 53)} ${P(-5, 49.5)}C${P(-22, 48)} ${P(-33, 26)} ${P(-33, -2)}C${P(-33, -28)} ${P(-23, -47)} ${P(-5, -48.5)}Z`;
  // Flattened white base around the opening (the "lips").
  const baseP = `M${P(1, -47)}C${P(16, -42)} ${P(23, -12)} ${P(22, 4)}C${P(21, 26)} ${P(13, 44)} ${P(2, 48)}C${P(-11, 44)} ${P(-20, 26)} ${P(-20, 4)}C${P(-20, -14)} ${P(-14, -42)} ${P(1, -47)}Z`;
  // Aperture: a gently curved dark opening running end to end.
  const CL = -10, CR = 16;
  const edge = (c, y) => { const u = (y + 51) / 102; return -((1 - u) ** 2) + 2 * u * (1 - u) * c + u * u; };
  const slitP = `M${P(-1, -51)}Q${P(CR, 0)} ${P(1, 51)}Q${P(CL, 0)} ${P(-1, -51)}Z`;

  let s = `<path d="${body}" fill="${margin}"${outline ? ` stroke="${outline}" stroke-width="${f(1.6 * Math.min(kx, ky))}"` : ''}/>`;

  if (spots) {
    const list = [
      [-25.5, -26, 3], [-27.5, -6, 3.4], [-27, 13, 3], [-21.5, 30, 2.6], [-13.5, 42, 1.8], [-15, -40, 2],
      [25.5, -26, 3], [28, -6, 3.4], [27.5, 13, 3], [21.5, 30, 2.6], [14.5, 42, 1.8], [15, -40, 2],
    ];
    list.forEach(([x, y, r], i) => {
      s += `<ellipse cx="${f(x * kx)}" cy="${f(y * ky)}" rx="${f(r * kx)}" ry="${f(r * ky)}" fill="${i % 3 === 1 ? C.spotSoft : C.spot}"/>`;
    });
  }

  s += `<path d="${baseP}" fill="${base}"/>`;
  if (highlight) {
    s += `<ellipse cx="${f(-27 * kx)}" cy="${f(-14 * ky)}" rx="${f(2.6 * kx)}" ry="${f(9 * ky)}" fill="#fff" opacity=".6"/>`;
  }

  // Teeth: rounded ridges on both lips that bite into the opening, like a mouth.
  let ridges = '', bite = '';
  for (let i = 0; i < teeth; i++) {
    const y = -40 + (80 * i) / (teeth - 1);
    const xl = edge(CL, y), xr = edge(CR, y);
    const p = (xr - xl) * 0.22;
    const len = 6.5 - (3 * Math.abs(y)) / 40;
    bite += `M${P(xl - 1, y)}H${f((xl + p) * kx)}M${P(xr + 1, y)}H${f((xr - p) * kx)}`;
    ridges += `M${P(xl - 2, y)}H${f((xl - len) * kx)}M${P(xr + 2, y)}H${f((xr + len) * kx)}`;
  }
  if (ridge) s += `<path d="${ridges}" stroke="${ridge}" stroke-width="${f(1.5 * ky)}" stroke-linecap="round" fill="none"/>`;
  s += `<path d="${slitP}" fill="${slit}"/>`;
  s += `<path d="${bite}" stroke="${lip}" stroke-width="${f(2.8 * ky)}" stroke-linecap="round" fill="none"/>`;
  return s;
}

// ---------- Wordmarks ----------
// Uppercase geometric "HAID", cap height 40, width 124.
const upperW = 124, upperH = 40;
const wordUpper = (fill) => `<g fill="${fill}" fill-rule="evenodd">
<path d="M0 0h9v16h14V0h9v40h-9V24H9v16H0Z"/>
<path d="M50 0H60L73 40H63.5L60.74 31.5H49.26L46.5 40H37ZM51.86 23.5H58.14L55 13.85Z"/>
<path d="M78 0h9v40h-9Z"/>
<path d="M92 0h14c11 0 18 8 18 20s-7 20-18 20H92ZM101 8h5c6 0 9 5 9 12s-3 12-9 12h-5Z"/>
</g>`;

// Friendly lowercase "haid", rounded terminals, height 48, width 132.
const lowerW = 132, lowerH = 48;
const wordLower = (ink, dot) => `<g fill="none" stroke="${ink}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
<path d="M4 4V44M4 34C4 25 10 20 18 20S32 25 32 34V44"/>
<circle cx="60" cy="32" r="12"/><path d="M72 20V44"/>
<path d="M88 20V44"/>
<circle cx="116" cy="32" r="12"/><path d="M128 4V44"/>
</g><circle cx="88" cy="7" r="5" fill="${dot}"/>`;

// ---------- Icons (100 x 100) ----------
function icon1(id) {
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.green}"/><stop offset="1" stop-color="${C.greenDeep}"/></linearGradient></defs>
<rect width="100" height="100" rx="22" fill="url(#${id})"/>
<g transform="translate(50 50) rotate(-18)">${cowrie({ w: 46, h: 68, margin: C.shell, base: C.shellBase, slit: C.forest, ridge: '#E6D6B8', spots: true })}</g>`;
}

function icon2() {
  // Cedi sign: gold "C" passing in front of a cowrie "bar".
  const r = 27, a = (48 * Math.PI) / 180;
  const x = f(50 + r * Math.cos(a)), y1 = f(50 - r * Math.sin(a)), y2 = f(50 + r * Math.sin(a));
  const arc = `M${x} ${y1}A${r} ${r} 0 1 0 ${x} ${y2}`;
  return `<rect width="100" height="100" rx="22" fill="${C.night}"/>
<g transform="translate(50 50)">${cowrie({ w: 34, h: 88, margin: C.shell, base: C.shellBase, slit: C.night, ridge: '#E6D6B8', teeth: 10 })}</g>
<path d="${arc}" fill="none" stroke="${C.night}" stroke-width="15" stroke-linecap="round"/>
<path d="${arc}" fill="none" stroke="${C.gold}" stroke-width="10" stroke-linecap="round"/>`;
}

function trio(bg) {
  const cols = [[C.green, '#45B56E'], [C.amber, '#F7B13C'], bg === '#fff' ? [C.greenDeep, '#45845D'] : ['#4ADE80', '#6EE599']];
  return cols
    .map(([c, tint], i) => `<g transform="rotate(${i * 120} 50 50) translate(50 27)">${cowrie({ w: 30, h: 45, margin: c, base: tint, slit: bg, teeth: 7, highlight: false })}</g>`)
    .join('');
}
const icon3 = () => `<rect width="100" height="100" rx="22" fill="#fff"/><g transform="translate(9 17) scale(.82)">${trio('#fff')}</g>`;
const icon3Dark = () => `<rect width="100" height="100" rx="22" fill="${C.night}"/><g transform="translate(9 17) scale(.82)">${trio(C.night)}</g>`;

// ---------- Lockups ----------
const svg = (vb, body, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${label}">${body}</svg>`;

const lockUpper = (iconMarkup, ink) => {
  const s = 0.7;
  return svg(`0 0 ${f(80 + upperW * s)} 64`, `<g transform="scale(.64)">${iconMarkup}</g><g transform="translate(80 ${f((64 - upperH * s) / 2)}) scale(${s})">${wordUpper(ink)}</g>`, 'HAID');
};
const lockLower = (bg, ink) => {
  const s = 40 / lowerH;
  return svg(`0 0 ${f(76 + lowerW * s)} 64`, `<g transform="translate(0 7) scale(.64)">${trio(bg)}</g><g transform="translate(76 12) scale(${f(s)})">${wordLower(ink, C.amber)}</g>`, 'haid');
};

// ---------- Write files ----------
const files = {
  'haid-logo-1-tiger-cowrie-icon.svg': svg('0 0 100 100', icon1('c1g'), 'HAID'),
  'haid-logo-1-tiger-cowrie-lockup.svg': lockUpper(icon1('c1gl'), C.night),
  'haid-logo-2-cowrie-cedi-icon.svg': svg('0 0 100 100', icon2(), 'HAID'),
  'haid-logo-2-cowrie-cedi-lockup.svg': lockUpper(icon2(), C.night),
  'haid-logo-3-cowrie-trio-icon.svg': svg('0 0 100 100', icon3(), 'haid'),
  'haid-logo-3-cowrie-trio-lockup.svg': lockLower('#fff', C.night),
};
for (const [name, content] of Object.entries(files)) writeFileSync(join(OUT, name), content + '\n');

// ---------- Preview page ----------
const concepts = [
  {
    n: 1, name: 'Tiger Cowrie', tag: 'Recommended for the app icon',
    idea: 'The spotted cowrie from your photos, shown face-up so its toothed opening is the first thing people see, on HAID green.',
    why: ['Reads as a shell even at 16px', 'Warm and familiar for shop owners', 'Uses the app’s own green, so it fits the UI straight away'],
    icon: (id) => icon1(id), iconDark: (id) => icon1(id),
    lockLight: lockUpper(icon1('p1a'), C.night), lockDark: lockUpper(icon1('p1b'), '#fff'),
    files: ['haid-logo-1-tiger-cowrie-icon.svg', 'haid-logo-1-tiger-cowrie-lockup.svg'],
  },
  {
    n: 2, name: 'Cowrie Cedi', tag: 'Strongest money story',
    idea: 'A gold “C” crosses a cowrie, which becomes the bar of the cedi sign ₵. The cedi takes its name from the cowrie, which was once used as money.',
    why: ['Says “money” and “Ghana” in one shape', 'Gold on deep green looks premium and trustworthy', 'Simple enough for receipts and printed stamps'],
    icon: () => icon2(), iconDark: () => icon2(),
    lockLight: lockUpper(icon2(), C.night), lockDark: lockUpper(icon2(), '#fff'),
    files: ['haid-logo-2-cowrie-cedi-icon.svg', 'haid-logo-2-cowrie-cedi-lockup.svg'],
  },
  {
    n: 3, name: 'Cowrie Trio', tag: 'Most modern and friendly',
    idea: 'Three flat cowries turning around a centre, like the three shells in your beach photo. They stand for sales, stock and money working together.',
    why: ['Clean flat shapes that print in one colour', 'Rounded lowercase “haid” feels approachable', 'Distinctive outline, easy to remember'],
    icon: () => icon3(), iconDark: () => icon3Dark(),
    lockLight: lockLower('#fff', C.night), lockDark: lockLower(C.night, '#fff'),
    files: ['haid-logo-3-cowrie-trio-icon.svg', 'haid-logo-3-cowrie-trio-lockup.svg'],
  },
];

let uid = 0;
const ico = (c, px, dark = false) => {
  const id = `pv${uid++}`;
  return `<svg viewBox="0 0 100 100" width="${px}" height="${px}" aria-hidden="true">${dark ? c.iconDark(id) : c.icon(id)}</svg>`;
};

const cards = concepts.map((c) => `
<article class="card">
  <header><span class="num">0${c.n}</span><div><h2>${c.name}</h2><p class="tag">${c.tag}</p></div></header>
  <div class="hero">${ico(c, 148)}</div>
  <p class="idea">${c.idea}</p>
  <ul>${c.why.map((w) => `<li>${w}</li>`).join('')}</ul>
  <div class="row light">${c.lockLight}</div>
  <div class="row dark">${c.lockDark}</div>
  <div class="sizes"><span>${ico(c, 64)}<small>64</small></span><span>${ico(c, 32)}<small>32</small></span><span>${ico(c, 16)}<small>16</small></span>
    <span class="phone">${ico(c, 44, true)}<small>home screen</small></span></div>
  <p class="files">${c.files.map((x) => `<a href="./${x}" target="_blank">${x}</a>`).join('<br>')}</p>
</article>`).join('');

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HAID Logo Concepts</title>
<style>
:root{--bg:#F6F7F4;--card:#fff;--ink:#052E16;--muted:#5B6B60;--line:#E3E8E2}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 Inter,system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:1180px;margin:0 auto;padding:40px 16px 64px}
h1{font-size:28px;letter-spacing:-.02em;margin:0 0 6px}.lead{color:var(--muted);margin:0 0 28px;max-width:640px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:20px}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:14px}
.card header{display:flex;gap:12px;align-items:center}.num{font:600 13px/1 ui-monospace,monospace;color:#16A34A;background:#F0FDF4;border-radius:8px;padding:7px 8px}
h2{margin:0;font-size:19px;letter-spacing:-.01em}.tag{margin:0;color:var(--muted);font-size:13px}
.hero{display:grid;place-items:center;background:#F3F5F1;border-radius:16px;padding:26px}
.hero svg{filter:drop-shadow(0 10px 18px rgba(5,46,22,.18))}
.idea{margin:0}ul{margin:0;padding-left:18px;color:var(--muted);font-size:14px}
.row{border-radius:14px;padding:18px;display:flex;justify-content:center}.row svg{height:52px;width:auto}
.row.light{border:1px solid var(--line)}.row.dark{background:#052E16}
.sizes{display:flex;gap:18px;align-items:flex-end;flex-wrap:wrap}.sizes span{display:flex;flex-direction:column;align-items:center;gap:4px}
.sizes small{font-size:11px;color:var(--muted)}.phone{background:linear-gradient(160deg,#3B4A6B,#1E2740);padding:10px 14px 6px;border-radius:12px}.phone small{color:#C9D2E3}
.files{margin:0;font:12px/1.7 ui-monospace,monospace}.files a{color:#15803D}
</style></head><body><main>
<h1>HAID: cowrie logo concepts</h1>
<p class="lead">Three directions based on the cowrie shell, once used as money across Ghana and West Africa. Each one is shown as an app icon, a full logo on light and dark backgrounds, and at real sizes down to a 16px browser-tab icon.</p>
<div class="grid">${cards}</div>
</main></body></html>`;
writeFileSync(join(OUT, 'preview.html'), html);
console.log('wrote', Object.keys(files).length + 1, 'files to', OUT);
