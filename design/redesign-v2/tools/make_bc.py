# Writes the "B simpler, and C" board. Reuses the real figures and the icon
# artwork already captured in HomeSix.html, so nothing is invented.
import json, sys, re, html

DIR = sys.argv[1]
F = json.load(open("/private/tmp/claude-501/s/620756457665/scratchpad/bc-figures.json"))
SRC = open(DIR + "/HomeSix.html").read()

def div_block(s, i):
    """The balanced <div> … </div> that starts at index i."""
    depth, j = 0, i
    while True:
        a, b = s.find("<div", j), s.find("</div>", j)
        if b == -1: raise ValueError("unbalanced")
        if a != -1 and a < b: depth, j = depth + 1, a + 4
        else:
            depth, j = depth - 1, b + 6
            if depth == 0: return s[i:j]

HEADER = div_block(SRC, SRC.index('<div class="hdr">'))
GRID6 = div_block(SRC, SRC.index('<div class="g6">'))
B_NOW = div_block(SRC, SRC.index('<div><div class="cap"><b>B</b>'))
B_NOW = B_NOW.replace('<b>B</b> · Shop by the hour', 'B · now, two charts')

# ---- figures straight off the app's own Home ----
def figs(line):
    p = line.split(" | ")
    return p[p.index("Income") + 1], p[p.index("Expense") + 1], p[p.index("Profit") + 1]
TODAY, WEEK = figs(F["todayLine"]), figs(F["weekLine"])

rows = F["rows"].split(" | ")
cash, momo, bank = rows[1], rows[3], rows[5]

# The trading day in three-hour blocks, starting 6 AM (anything earlier joins the first block)
STARTS = [6, 9, 12, 15, 18, 21]
HOUR_LABELS = ["6 AM", "9", "12", "3", "6", "9 PM"]
blocks = [sum(F["byHour"][0 if i == 0 else s: s + 3]) for i, s in enumerate(STARTS)]
assert abs(sum(blocks) - F["today"]["income"]) < 0.01, (sum(blocks), F["today"]["income"])
now_hour = int(F["clock"].split(" ")[4].split(":")[0])
now_block = max(i for i, s in enumerate(STARTS) if s <= now_hour)
week = F["week"]

def chart(bars, labels, hot, height):
    top = max(bars) or 1
    cols = "grid-template-columns: repeat(%d, minmax(0, 1fr))" % len(bars)
    if hot is None:
        b = "".join('<i class="on" style="height: %.1f%%"></i>' % (100.0 * v / top) if v else "<b></b>" for v in bars)
        a = "".join("<span>%s</span>" % l for l in labels)
    else:
        b = "".join('<i%s style="height: %.1f%%"></i>' % (' class="on"' if i == hot else "", 100.0 * v / top) for i, v in enumerate(bars))
        a = "".join('<span%s>%s</span>' % (' class="on"' if i == hot else "", l) for i, l in enumerate(labels))
    return ('<div><div class="wk" style="height: %dpx; %s">%s</div><div class="wkax" style="%s">%s</div></div>'
            % (height, cols, b, cols, a))

HOUR_CHART = lambda h: chart(blocks, HOUR_LABELS, None, h)
WEEK_CHART = lambda h: chart([w["total"] for w in week], [w["day"] for w in week[:-1]] + ["Today"], 6, h)

def top_block(on, three, chart_html):
    seg = "".join('<span%s>%s</span>' % (' class="on"' if t == on else "", t) for t in ["Today", "Week", "Month", "Custom"])
    return ('<div class="blk" style="gap: 10px"><div class="seg">%s</div>'
            '<div class="f3"><div><div class="label"><i class="key"></i>Income</div><div class="v">%s</div></div>'
            '<div><div class="label">Expense</div><div class="v">%s</div></div>'
            '<div><div class="label">Profit</div><div class="v pos">%s</div></div></div>%s</div>'
            % (seg, three[0], three[1], three[2], chart_html))

CASH = ('<div class="f3"><div><div class="label">Cash drawer</div><div class="v">%s</div></div>'
        '<div><div class="label">MoMo</div><div class="v">%s</div></div>'
        '<div><div class="label">Bank</div><div class="v">%s</div></div></div>') % (cash, momo, bank)

def trow(verb, name, detail):
    return '<div class="trow"><span class="vb">%s</span><span class="who2">%s</span><span class="dt2">%s</span></div>' % (verb, html.escape(name), detail)
def amt(a, when):
    return '<span class="num">%s</span> · %s' % (a, when)

ROWS_B = (trow("Collect", "Akosua Frimpong", amt("₵480", "33 days")) + trow("Buy", "Key Soap Bar", "0 left")
          + trow("Pay", "Cocoa Processing Co.", amt("₵1,200", "today"))
          + trow("Shop", "%d sales" % F["today"]["count"], "last %s" % F["today"]["last"]))
ROWS_C = (trow("Collect", "Akosua Frimpong", amt("₵480", "33 days")) + trow("", "Abena Osei", amt("₵1,200", "20 days"))
          + trow("Buy", "Key Soap Bar", "0 left")
          + trow("Pay", "Cocoa Processing Co.", amt("₵1,200", "today")) + trow("", "Wilmar Africa Ltd", amt("₵2,140", "Dec 20")))

def phone(cap, top, rows, row_h):
    return ('<div><div class="cap">%s</div><div class="phone hp">%s<div class="main">%s'
            '<div class="wdg">%s<div class="tlist" style="--row: %dpx">%s</div></div>%s</div>'
            '<img class="nav" src="now/home-nav.jpg" alt=""></div></div>') % (cap, HEADER, top, CASH, row_h, rows, GRID6)

STYLE = '''
.hp .hdr { flex: none; height: 56px; padding: 0 12px 0 16px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #F1F2F4; }
.hp .ini { width: 38px; height: 38px; flex: none; border-radius: 50%; border: 1px solid #E5E7EB; display: grid; place-items: center; font-size: 13px; font-weight: 500; color: #374151; }
.hp .who { flex: 1; min-width: 0; }
.hp .nm { display: flex; align-items: center; gap: 6px; font-size: 16px; font-weight: 600; white-space: nowrap; }
.hp .ib { position: relative; width: 38px; height: 38px; flex: none; display: grid; place-items: center; color: #111827; }
.hp .ib .n { position: absolute; top: 3px; right: 2px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: #15803D; color: #FFFFFF; font-size: 10px; font-weight: 600; line-height: 16px; text-align: center; }
.hp .main { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: space-between; padding: 12px 0 8px; overflow: hidden; }
.hp .blk, .hp .wdg { padding: 0 16px; display: flex; flex-direction: column; flex: none; }
.hp .wdg { gap: 10px; }
.phone .nav { width: 360px; display: block; flex: none; }

.f3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.f3 > div + div { border-left: 1px solid #F1F2F4; padding-left: 14px; }
.v { font-size: 16px; font-weight: 500; font-variant-numeric: tabular-nums; margin-top: 3px; white-space: nowrap; }
.wk, .wkax { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.wk { align-items: end; border-bottom: 1px solid #E5E7EB; }
.wk i { width: 18px; justify-self: center; background: #BBF7D0; border-radius: 4px 4px 0 0; min-height: 3px; }
.wk i.on { background: #15803D; }
.wkax { font-size: 11px; color: #6B7280; margin-top: 5px; text-align: center; }
.wkax .on { color: #111827; font-weight: 500; }
.key { display: inline-block; width: 8px; height: 8px; border-radius: 2px; background: #15803D; margin-right: 6px; vertical-align: 1px; }

.tlist { border-top: 1px solid #F1F2F4; }
.trow { display: flex; align-items: center; gap: 6px; height: var(--row); border-bottom: 1px solid #F1F2F4; font-size: 14px; white-space: nowrap; }
.trow .vb { width: 46px; flex: none; font-size: 13px; color: #6B7280; }
.trow .who2 { flex: 1; min-width: 0; }
.dt2 { font-size: 13px; color: #6B7280; flex: none; white-space: nowrap; }
.dt2 .num { color: #111827; }

/* only for the "now" column */
.hours { margin-top: -8px; }
.hr { display: grid; grid-template-columns: repeat(18, minmax(0, 1fr)); height: 30px; align-items: end; border-bottom: 1px solid #E5E7EB; }
.hr i { width: 8px; justify-self: center; background: #15803D; border-radius: 3px 3px 0 0; min-height: 3px; }
.hrax { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); font-size: 11px; color: #6B7280; margin-top: 4px; }
.trow.nb { border-bottom: 0; }

.g6 { flex: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 2px 16px; }
.g6 .it { position: relative; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 4px; font-size: 12px; font-weight: 500; line-height: 1.25; text-align: center; color: #111827; }
.ic { position: relative; width: 40px; height: 40px; display: grid; place-items: center; color: #111827; }
.bd { position: absolute; top: -4px; right: -4px; width: 16px; height: 16px; border-radius: 50%; background: #16A34A; color: #FFFFFF; font-size: 9px; font-weight: 600; line-height: 16px; text-align: center; }
'''

HB, HC = int(sys.argv[2]) if len(sys.argv) > 2 else 76, int(sys.argv[3]) if len(sys.argv) > 3 else 60
RB, RC = int(sys.argv[4]) if len(sys.argv) > 4 else 37, int(sys.argv[5]) if len(sys.argv) > 5 else 35

page = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Home B and C</title>\n'
        '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap">\n'
        '<link rel="stylesheet" href="base.css">\n<style>%s</style>\n</head>\n<body>\n<div class="board">\n'
        '<h1>Home · B with one chart instead of two, and C</h1>\n<div class="grid">\n%s\n%s\n%s\n%s\n'
        '</div>\n</div>\n</body>\n</html>\n') % (
    STYLE, B_NOW,
    phone("<b>B</b> · one chart: today by the hour", top_block("Today", TODAY, HOUR_CHART(HB)), ROWS_B, RB),
    phone("<b>B</b> · the Week tab, same screen", top_block("Week", WEEK, WEEK_CHART(HB)), ROWS_B, RB),
    phone("<b>C</b> · two names, no Shop line", top_block("Today", TODAY, HOUR_CHART(HC)), ROWS_C, RC))
open(DIR + "/HomeBC.html", "w").write(page)
print("blocks", blocks, "now block", now_block, "| today", TODAY, "| week", WEEK, "| cash", cash, momo, bank)
