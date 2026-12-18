# HAID redesign boards v2 — spec

HAID is a mobile business app for small shops in Ghana (sales, stock, customer credit "dues", expenses, reports). Currency: Ghana cedi (₵).
Each board compares one screen as it is today ("Now") with three redesign directions (A, B, C).

The owner rejected the first round as too noisy: too much text where a graph should be, numbers too bold, and too much colour in backgrounds. This round must be QUIET.

## Folder
DIR = /Users/zotishchandra/Developer/SaaS Management Platform Design (1)/design/redesign-v2
- `DIR/base.css` — the shared kit. Use its classes. Do not edit it.
- `DIR/Home.html` — the exemplar. Copy its structure exactly (head, board, 4 columns, tab bar SVGs).
- `DIR/now/<shot>.jpg` — today's screenshots. Open each with the Read tool before designing; take real names, numbers and labels from it.
- Write each board to `DIR/<Name>.html`. Touch nothing else (not base.css, not Home.html, not other agents' files).

## Check your work (required)
Render your boards: `node /private/tmp/claude-501/s/927558427724/scratchpad/render.mjs "DIR" Name1 Name2 …`
It writes `DIR/png/<Name>.png` and prints `ok` or `OVERFLOW …` per board. Fix every OVERFLOW. Then open each PNG with Read and look at it: fix anything cramped, clipped, colliding or noisy. Repeat until clean.

## Quiet rules (the point of this round)
1. **Backgrounds are white.** No coloured or dark panels, hero cards, tinted boxes or banners. Only exceptions: `.seg` grey track, input fields, the dim overlay behind a sheet.
2. **Numbers are not bold.** Use `.big`, `.mid`, `.num` (weight 500). Never 600/700 on a number. Only one `.big` number per phone, at most.
3. **Graph instead of text.** Wherever the screen compares amounts, shows a trend, a share or progress, draw it: `.hbar` rows (amount lists, shares, limits, progress), `.bars` + `.axis` (over time), or an inline SVG line/donut in the same greens. Fewer words, more shape. Every graph uses only numbers visible in the screenshot. Never invent data. If no real numbers exist for a graph, don't draw one.
4. **One green accent per area.** Green (#15803D) for the single primary button, the active tab, chart fills and positive money. Everything else is #111827 / #374151 / #6B7280 on white, hairline borders #E5E7EB / #F1F2F4. No red, amber, blue or purple. No gradients, no shadows, no emoji, no left-border accents.
5. **Less text.** Labels of 1–3 words. No helper sentences, no subtitles under titles, no explanations. Label first, then value ("Owed ₵850").
6. **Breathing room.** If it doesn't fit calmly, show fewer rows and add a "See all" link in `.section`. Never squeeze.

## The three directions (same personality on every screen, all quiet)
- **A · Simple list** — large title, one key number (`.big`) or none, then plain `.list` rows. Underline tabs `.utabs` for filters. Primary action as a full-width `.btn` at the bottom of the content, or none if the screen has none.
- **B · Chart first** — the screen opens with ONE graph that answers its main question (e.g. who owes most, stock by category, spending vs limit, sales over time), then a short list. Filters as `.seg`.
- **C · Action first** — the main action first (`.btn`), then a compact 2–3 figure summary (`.label` over `.num`, no boxes), "Needs attention" rows if the screen has real ones, then outline `.tiles` with small green line icons for the other jobs.

## Structure
- Board: `<div class="board"><h1>Screen name</h1><div class="grid">` + 4 columns. Column 1: `.cap` "Now" + `<div class="phone now"><img src="now/<shot>.jpg" alt="… today"></div>`. Columns 2–4: `.cap` with `<b>A</b> · Simple list` / `<b>B</b> · Chart first` / `<b>C</b> · Action first` + `.phone` > `.body` (+ `.tabbar` when the screen has one).
- Header: tab screens (Home, Sell, Stock, Dues, More menu) use a big title; screens opened from Home/More use a back button (`.icon-btn` with `aria-label="Back"` and the chevron `<path d="M15 18l-6-6 6-6"/>`) + `.title`. Keep the bottom tab bar if the screenshot shows one; make the matching tab `.on`, or none if no tab matches (tools under More → More `.on`).
- Sheets/popups: draw the screen behind, then `<div class="dim"></div><div class="sheet"><div class="grab"></div>…</div>`.
- Inline SVG icons only, stroke 1.8, `aria-hidden="true"`, used sparingly. Icon-only buttons need `aria-label`.
- Plain HTML. Inline `style` only for one-off layout; prefer the kit's classes. `&amp;` for `&` in text. Keep every main action of today's screen reachable (button, row, chip or link).

When done, reply with the list of boards you wrote and, per board, one line on anything you left out or any graph you could not draw for lack of real numbers.
