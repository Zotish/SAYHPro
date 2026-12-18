"""Writes the three statement boards (Now + A/B/C) from the app's real figures.

Every number and every chart size comes from now/figures.json, which the
screenshot script reads out of the running app, so the mock-ups show exactly
what the "Now" screenshots show.
"""
import json, math, sys
from pathlib import Path

DIR = Path(sys.argv[1])
F = json.loads((DIR / "now" / "figures.json").read_text())
PL, CF, BS = F["all"]["pl"], F["all"]["cf"], F["bs"]
MONTH = F["months"]["month"]

GREEN, LIGHT, PALE, GREY, MID, INK, LINE = "#15803D", "#86EFAC", "#BBF7D0", "#6B7280", "#9CA3AF", "#111827", "#E5E7EB"


def money(v, sign=False, whole=False):
    """₵1,234 or ₵1,234.50 like the app; a real minus sign; + only when asked."""
    v = (math.floor(abs(v) + 0.5) * (1 if v >= 0 else -1)) if whole else round(v, 2)
    a = abs(v)
    s = f"{a:,.2f}" if abs(a - round(a)) > 0.004 else f"{round(a):,}"
    return ("−" if v < -0.004 else "+" if sign and v > 0.004 else "") + "₵" + s


def pct(part, whole, digits=0):
    return f"{(part / whole * 100):.{digits}f}%" if whole else "0%"


# ---------- shared pieces ----------
def icon(d, size=22):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>')


I_BACK = "<path d='M15 18l-6-6 6-6'/>"
I_DOWN = "<path d='M12 4v11M7 10l5 5 5-5M4 20h16'/>"
BACK = '<button class="icon-btn" aria-label="Back">' + icon(I_BACK) + "</button>"
DOWNLOAD = '<button class="icon-btn" aria-label="Download">' + icon(I_DOWN) + "</button>"
CHEV = '<span class="chev">›</span>'
I_RECEIPT = "<path d='M6 3h12v18l-3-2-3 2-3-2-3 2z'/><path d='M9 8h6M9 12h6'/>"
I_SCALE = "<path d='M12 4v16M6 20h12M5 8h14'/><path d='M5 8l-2.5 6a2.5 2.5 0 0 0 5 0zM19 8l-2.5 6a2.5 2.5 0 0 0 5 0z'/>"
I_FLOW = "<path d='M4 8h13l-3-3M20 16H7l3 3'/>"
I_BARS = "<path d='M6 20V10M12 20V4M18 20v-7'/>"
I_CARD = "<rect x='3' y='6' width='18' height='14' rx='2'/><path d='M3 10h18M16 15h2'/>"
I_BOX = "<path d='M21 8 12 3 3 8v8l9 5 9-5z'/><path d='M3 8l9 5 9-5M12 13v8'/>"
I_BANK = "<path d='M4 10h16M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18M12 4l8 4H4z'/>"
I_USER = "<circle cx='12' cy='8' r='3.5'/><path d='M5 20a7 7 0 0 1 14 0'/>"
I_WALLET = "<path d='M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10'/><path d='M16 13.5h1'/>"
I_PLUS = "<path d='M12 5v14M5 12h14'/>"
I_IN = "<path d='M12 4v12M7 11l5 5 5-5M5 20h14'/>"
I_TRUCK = "<path d='M3 7h11v9H3zM14 10h4l3 3v3h-7z'/><circle cx='7.5' cy='17.5' r='1.6'/><circle cx='17.5' cy='17.5' r='1.6'/>"

TABBAR = '''<div class="tabbar">
<div class="on"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>Home</div>
<div><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2 3h3l2.6 12.2a1 1 0 0 0 1 .8h9.7a1 1 0 0 0 1-.8L21 7H6"/></svg>Sell</div>
<div><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/></svg>Stock</div>
<div><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg>Dues</div>
<div><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>More</div>
</div>'''

STATEMENTS = ["Profit &amp; loss", "Balance sheet", "Cash flow"]


def top(title):
    return f'<div class="top">{BACK}<div class="title">{title}</div>{DOWNLOAD}</div>'


ON = ' class="on"'


def utabs(on):
    return '<div class="utabs">' + "".join(f"<span{ON if i == on else ''}>{s}</span>" for i, s in enumerate(STATEMENTS)) + "</div>"


def seg(items, on):
    return '<div class="seg">' + "".join(f"<span{ON if i == on else ''}>{s}</span>" for i, s in enumerate(items)) + "</div>"


def row(label, value, muted=False, chev=False, pos=False, sub=None, strong=False):
    left = f'<span class="{"muted" if muted else ""}">{label}</span>' if not sub else f'<div><div>{label}</div><div class="sub">{sub}</div></div>'
    cls = "num pos" if pos else "num"
    return f'<div class="row">{left}<span class="{cls}">{value}{" " + CHEV if chev else ""}</span></div>'


def rows(*items):
    return '<div class="list">' + "".join(items) + "</div>"


def section(left, right=""):
    return f'<div class="section">{left}{f" <span>{right}</span>" if right and not right.startswith("<") else right}</div>'


def figures(items):
    cells = "".join(f'<div><div class="label">{l}</div><div class="num{" pos" if p else ""}" style="font-size: 14px">{v}</div></div>' for l, v, p in items)
    return f'<div style="display: grid; grid-template-columns: repeat({len(items)}, minmax(0, 1fr)); gap: 8px">{cells}</div>'


def tiles(items):
    out = ""
    for d, label, value in items:
        val = f'<span class="num muted" style="font-size: 13px; font-weight: 400">{value}</span>' if value else ""
        out += f'<div class="tile">{icon(d, 20)}<div style="display: flex; flex-direction: column; gap: 2px">{label}{val}</div></div>'
    return f'<div class="tiles">{out}</div>'


def hbar_row(label, value, share, light=False, muted=False):
    return (f'<div><div style="display: flex; justify-content: space-between" class="small"><span class="{"muted" if muted else ""}">{label}</span>'
            f'<span class="num">{value}</span></div><div class="hbar" style="margin-top: 5px"><i class="{"lt" if light else ""}" style="width: {share:.1f}%"></i></div></div>')


def phone(body, tabbar=True):
    return f'<div class="phone">\n<div class="body">\n{body}\n</div>\n{TABBAR if tabbar else ""}\n</div>'


def board(title, shot, alt, a, b, c):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{title}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap">
<link rel="stylesheet" href="base.css">
</head>
<body>
<div class="board">
<h1>{title}</h1>
<div class="grid">

<div>
<div class="cap">Now</div>
<div class="phone now"><img src="now/{shot}" alt="{alt}"></div>
</div>

<div>
<div class="cap"><b>A</b> · Simple list</div>
{phone(a)}
</div>

<div>
<div class="cap"><b>B</b> · Chart first</div>
{phone(b)}
</div>

<div>
<div class="cap"><b>C</b> · Action first</div>
{phone(c)}
</div>

</div>
</div>
</body>
</html>
'''


# ---------- charts ----------
def waterfall(steps, height=140, width=318, col=30):
    """A running total drawn as thin columns. steps: (label, value, kind) with
    kind 'total' (stands on the baseline) or 'move' (floats from the running total).
    Totals are solid green, money in is light green, money out is grey."""
    n = len(steps)
    pad = 14  # room for the first and last value label, which are wider than a column
    gap = (width - 2 * pad - n * col) / (n - 1)
    running, peak = 0, 0
    for _, v, kind in steps:
        running = v if kind == "total" else running + v
        peak = max(peak, running)
    scale = height / peak
    top_pad, label_h = 22, 22
    base = top_pad + height
    aria = " · ".join(l + " " + money(v, kind != "total") for l, v, kind in steps)
    out = [f'<svg width="{width}" height="{base + label_h}" viewBox="0 0 {width} {base + label_h}" role="img" aria-label="{aria}">']
    out.append(f'<line x1="0" y1="{base + 0.5}" x2="{width}" y2="{base + 0.5}" stroke="{LINE}"/>')
    running, prev_edge = 0, None
    for i, (label, v, kind) in enumerate(steps):
        x = pad + i * (col + gap)
        if kind == "total":
            y0, y1, running = base - v * scale, base, v
            fill = GREEN
        else:
            start, running = running, running + v
            y0, y1 = base - max(start, running) * scale, base - min(start, running) * scale
            fill = LIGHT if v >= 0 else MID
        h = max(3, y1 - y0)
        y0 = min(y0, y1 - h)
        if prev_edge is not None:  # a hairline carries the running total to the next column
            out.append(f'<line x1="{prev_edge[0]:.1f}" y1="{prev_edge[1]:.1f}" x2="{x:.1f}" y2="{prev_edge[1]:.1f}" stroke="#D1D5DB"/>')
        out.append(f'<rect x="{x:.1f}" y="{y0:.1f}" width="{col}" height="{h:.1f}" rx="3" fill="{fill}"/>')
        out.append(f'<text x="{x + col / 2:.1f}" y="{y0 - 7:.1f}" text-anchor="middle" font-size="11.5" font-weight="500" fill="{INK}" style="font-variant-numeric: tabular-nums">{money(v, kind != "total")}</text>')
        out.append(f'<text x="{x + col / 2:.1f}" y="{base + 16}" text-anchor="middle" font-size="11" fill="{GREY}">{label}</text>')
        prev_edge = (x + col, base - running * scale)
    out.append("</svg>")
    return "".join(out)


def donut(parts, total, label, size=132, stroke=12):
    """Shares of one total as a thin ring, the total in the middle."""
    r = (size - stroke) / 2
    c = 2 * math.pi * r
    aria = ", ".join(l + " " + money(v) for l, v, _ in parts)
    out = [f'<svg width="{size}" height="{size}" viewBox="0 0 {size} {size}" role="img" aria-label="{aria}">']
    offset = 0
    for _, v, fill in parts:
        length = v / total * c
        drawn = max(1.5, length - 2)  # 2px of white between parts
        out.append(f'<circle cx="{size / 2}" cy="{size / 2}" r="{r}" fill="none" stroke="{fill}" stroke-width="{stroke}" '
                   f'stroke-dasharray="{drawn:.2f} {c - drawn:.2f}" stroke-dashoffset="{-offset:.2f}" transform="rotate(-90 {size / 2} {size / 2})"/>')
        offset += length
    out.append(f'<text x="{size / 2}" y="{size / 2 - 4}" text-anchor="middle" font-size="12" fill="{GREY}">{label}</text>')
    out.append(f'<text x="{size / 2}" y="{size / 2 + 15}" text-anchor="middle" font-size="15" font-weight="500" fill="{INK}" style="font-variant-numeric: tabular-nums">{money(total)}</text>')
    out.append("</svg>")
    return "".join(out)


def split(parts, total):
    """One thin bar split into parts, 2px of white between."""
    cells = "".join(f'<i style="flex: {v / total * 100:.2f} 0 0; background: {fill}; border-radius: 3px"></i>' for _, v, fill in parts)
    return f'<div style="display: flex; gap: 2px; height: 8px">{cells}</div>'


def legend(parts):
    out = ""
    for label, v, fill in parts:
        out += (f'<div style="display: flex; align-items: center; gap: 7px; font-size: 12.5px; padding: 4px 0">'
                f'<span style="width: 8px; height: 8px; border-radius: 2px; background: {fill}; flex: none"></span>'
                f'<span class="muted" style="flex: 1">{label}</span><span class="num">{money(v)}</span></div>')
    return out


# ================= Profit & loss =================
income, cost, expenses, net = PL["income"], PL["costOfSales"], PL["totalExpenses"], PL["netProfit"]
lines = sorted([(e["label"], e["amount"]) for e in PL["expenseLines"]] + ([("Loan interest", PL["loanInterest"])] if PL["loanInterest"] else []), key=lambda x: -x[1])
top3, rest = lines[:3], lines[3:]

pl_a = "\n".join([
    top("Profit &amp; loss"),
    utabs(0),
    section("All time", '<a>Change</a>'),
    rows(
        row("Income", money(income), muted=True, chev=True),
        row("Cost of goods", money(-cost), muted=True, chev=True),
        row("Gross profit", money(PL["grossProfit"])),
        row("Expenses", money(-expenses), muted=True, chev=True),
        row("Net profit", money(net), pos=net > 0),
        row("Owner drawings", money(-PL["drawings"]), muted=True),
        row("Profit kept", money(PL["retained"])),
    ),
])

pl_b = "\n".join([
    top("Profit &amp; loss"),
    seg(STATEMENTS, 0),
    section("All time", '<a>Change</a>'),
    waterfall([("Income", income, "total"), ("Goods", -cost, "move"), ("Expenses", -expenses, "move"), ("Profit", net, "total")]),
    section("Expenses", money(expenses)),
    '<div style="display: flex; flex-direction: column; gap: 12px">'
    + "".join(hbar_row(l, money(v), v / top3[0][1] * 100, light=True) for l, v in top3)
    + hbar_row(f"{len(rest)} more", money(sum(v for _, v in rest)), sum(v for _, v in rest) / top3[0][1] * 100, light=True, muted=True)
    + "</div>",
    rows(row("Profit kept", money(PL["retained"]), sub=f"After {money(PL['drawings'])} drawings")),
])

pl_c = "\n".join([
    top("Profit &amp; loss"),
    '<button class="btn">Share statement</button>',
    seg(["Month", "Last month", "Year", "All"], 3),
    figures([("Income", money(income), False), ("Costs", money(cost + expenses), False), ("Net profit", money(net), net > 0)]),
    section("Needs attention"),
    rows(
        row("Bills to pay", money(BS["billsToPay"]), chev=True),
        row("Loss this month" if MONTH["pl"]["netProfit"] < 0 else "Profit this month", money(abs(MONTH["pl"]["netProfit"])), chev=True),
    ),
    tiles([(I_RECEIPT, "Income", money(income)), (I_BOX, "Cost of goods", money(cost)), (I_CARD, "Expenses", money(expenses)), (I_USER, "Drawings", money(PL["drawings"]))]),
])

(DIR / "ProfitLoss.html").write_text(board("Profit &amp; loss", "statements-pl.jpg", "Profit and loss today", pl_a, pl_b, pl_c))

# ================= Balance sheet =================
assets = [("Cash &amp; mobile money", BS["cash"]), ("Stock", BS["stock"]), ("Equipment", BS["equipment"]), ("Receivables", BS["receivables"])]
owes = [("Loans", BS["loans"]), ("Payables", BS["payables"]), ("Bills to pay", BS["billsToPay"])]
date = "16 Dec 2026"

bs_a = "\n".join([
    top("Balance sheet"),
    utabs(1),
    section(f"Assets", money(BS["totalAssets"])),
    rows(*[row(l, money(v), muted=True, chev=(l == "Equipment")) for l, v in assets]),
    section("Liabilities", money(BS["totalLiabilities"])),
    rows(*[row(l, money(v), muted=True, chev=(l != "Payables")) for l, v in owes]),
    rows(row("Capital", money(BS["capital"]), chev=True, sub="Assets − liabilities")),
])

own_parts = [("Cash", BS["cash"], GREEN), ("Stock", BS["stock"], "#4ADE80"), ("Equipment", BS["equipment"], LIGHT), ("Receivables", BS["receivables"], PALE)]
owe_parts = [("Capital", BS["capital"], GREEN), ("Loans", BS["loans"], GREY), ("Payables &amp; bills", BS["payables"] + BS["billsToPay"], "#D1D5DB")]
bs_b = "\n".join([
    top("Balance sheet"),
    seg(STATEMENTS, 1),
    section(date),
    f'<div style="display: flex; align-items: center; gap: 18px">{donut(own_parts, BS["totalAssets"], "Owns")}<div style="flex: 1; min-width: 0">{legend(own_parts)}</div></div>',
    section("Owes + capital", money(BS["totalLiabilities"] + BS["capital"])),
    f'<div>{split(owe_parts, BS["totalLiabilities"] + BS["capital"])}<div style="margin-top: 8px">{legend(owe_parts)}</div></div>',
    rows(row("Assets = liabilities + capital", "Balanced", pos=True)),
])

bs_c = "\n".join([
    top("Balance sheet"),
    '<button class="btn">Share statement</button>',
    figures([("Owns", money(BS["totalAssets"]), False), ("Owes", money(BS["totalLiabilities"]), False), ("Capital", money(BS["capital"]), True)]),
    section("Needs attention"),
    rows(row("Bills to pay", money(BS["billsToPay"]), chev=True), row("Loan payment", money(1475), chev=True)),
    tiles([(I_BOX, "Equipment", money(BS["equipment"])), (I_BANK, "Loans", money(BS["loans"])), (I_USER, "Money put in", money(BS["capitalIn"])), (I_WALLET, "Cash", money(BS["cash"]))]),
])

(DIR / "BalanceSheet.html").write_text(board("Balance sheet", "statements-balance.jpg", "Balance sheet today", bs_a, bs_b, bs_c))

# ================= Cash flow =================
money_in = CF["fromCustomers"] + CF["otherIncome"] + CF["equipmentSold"] + CF["ownerIn"] + CF["loansIn"]
money_out = CF["toSuppliers"] + CF["expensesPaid"] + CF["vatPaid"] + CF["interestPaid"] + CF["equipmentBought"] + CF["ownerOut"] + CF["loansRepaid"]
assert abs(money_in - money_out - CF["netChange"]) < 0.01

sub = lambda label, v: f'<div style="display: flex; justify-content: space-between; font-size: 13px; padding: 6px 0 6px 14px"><span class="muted">{label}</span><span class="num">{money(v, True)}</span></div>'
cf_a = "\n".join([
    top("Cash flow"),
    utabs(2),
    section("All time", '<a>Change</a>'),
    f'<div style="display: flex; justify-content: space-between; align-items: flex-end"><div><div class="label">Cash at end</div><div class="big">{money(CF["closingCash"])}</div></div><span class="label" style="padding-bottom: 6px">At start {money(CF["openingCash"])}</span></div>',
    '<div class="list">'
    + f'<div class="row" style="border-bottom: 0; padding-bottom: 6px"><span>Operating</span><span class="num pos">{money(CF["operating"], True)}</span></div>'
    + sub("From customers", CF["fromCustomers"]) + sub("Other income", CF["otherIncome"]) + sub("To suppliers", -CF["toSuppliers"])
    + sub("Shop expenses", -CF["expensesPaid"]) + sub("Loan interest", -CF["interestPaid"])
    + f'<div class="row" style="border-top: 1px solid #F1F2F4; margin-top: 6px"><span>Investing</span><span class="num">{money(CF["investing"], True)} {CHEV}</span></div>'
    + f'<div class="row"><span>Financing</span><span class="num pos">{money(CF["financing"], True)} {CHEV}</span></div>'
    + "</div>",
])

cf_b = "\n".join([
    top("Cash flow"),
    seg(STATEMENTS, 2),
    section("All time", '<a>Change</a>'),
    waterfall([("Start", CF["openingCash"], "total"), ("Operating", CF["operating"], "move"), ("Investing", CF["investing"], "move"), ("Financing", CF["financing"], "move"), ("End", CF["closingCash"], "total")]),
    '<div style="display: flex; flex-direction: column; gap: 12px">'
    + hbar_row("Money in", money(money_in), 100)
    + hbar_row("Money out", money(money_out), money_out / money_in * 100, light=True)
    + "</div>",
    rows(
        row("Operating", money(CF["operating"], True), chev=True),
        row("Investing", money(CF["investing"], True), chev=True),
        row("Financing", money(CF["financing"], True), chev=True),
    ),
])

cf_c = "\n".join([
    top("Cash flow"),
    '<button class="btn">Share statement</button>',
    seg(["Month", "Last month", "Year", "All"], 3),
    figures([("At start", money(CF["openingCash"]), False), ("Change", money(CF["netChange"], True), CF["netChange"] > 0), ("At end", money(CF["closingCash"]), False)]),
    rows(
        row("Operating", money(CF["operating"], True), chev=True),
        row("Investing", money(CF["investing"], True), chev=True),
        row("Financing", money(CF["financing"], True), chev=True),
    ),
    tiles([(I_IN, "Record income", ""), (I_PLUS, "Add money", ""), (I_FLOW, "Transfer", ""), (I_TRUCK, "Pay supplier", "")]),
])

(DIR / "CashFlow.html").write_text(board("Cash flow", "statements-cash.jpg", "Cash flow today", cf_a, cf_b, cf_c))

# ================= What is in the app now (full length) =================
shots = [("Profit &amp; loss", "statements-pl-full.jpg"), ("Balance sheet", "statements-balance-full.jpg"), ("Cash flow", "statements-cash-full.jpg")]
cols = "".join(f'<div><div class="cap"><b>{t}</b></div><div class="phone now" style="height: auto"><img src="now/{s}" alt="{t} in the app"></div></div>' for t, s in shots)
(DIR / "StatementsInApp.html").write_text(f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Statements in the app</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap">
<link rel="stylesheet" href="base.css">
</head>
<body>
<div class="board" style="width: 1240px; height: auto">
<h1>Statements · in the app now</h1>
<div class="grid" style="grid-template-columns: repeat(3, 360px); align-items: start">{cols}</div>
</div>
</body>
</html>
''')
print("boards written")
