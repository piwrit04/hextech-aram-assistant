#!/usr/bin/env python3
"""从 101 样本生成设计稿 HTML（数据全部来自 design/data 下的真实样本）。"""
import json, os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
def res(f):
    d = json.load(open('data/' + f)); return json.loads(d['data']['result'])
HL = {h['heroId']: h for h in json.load(open('data/hero_list.js'))['hero']}
KA = {str(x['augmentID']): x for x in json.load(open('data/kiwi_augments.json'))}
ITEMS = {str(x['itemId']): x['name'] for x in json.load(open('data/items.js'))['items']}
RAR = {'3': ('p', '棱彩'), '2': ('g', '黄金'), '1': ('s', '白银'), '-1': ('x', '特殊')}
KRAR = {'kPrismatic': ('p', '棱彩'), 'kGold': ('g', '黄金'), 'kSilver': ('s', '白银')}
SPELL = {'4': ('SummonerFlash', '闪现'), '32': ('SummonerSnowball', '标记'), '14': ('SummonerDot', '引燃'),
         '6': ('SummonerHaste', '幽灵疾步'), '7': ('SummonerHeal', '治疗术'), '1': ('SummonerBoost', '净化'),
         '21': ('SummonerBarrier', '屏障'), '3': ('SummonerExhaust', '虚弱')}
ROLE = {'fighter': '战士', 'assassin': '刺客', 'mage': '法师', 'marksman': '射手', 'tank': '坦克', 'support': '辅助'}
DATE = '2026-12-22'; VER = '16.24'

def ic(name, cls='icon'):
    return f'<svg class="{cls}" aria-hidden="true"><use href="icons.svg#ic-tabler-{name}-outline"></use></svg>'

def titlebar():
    return f'''<header class="titlebar">
  <div class="brand"><span class="brand-mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 4v10l-7 4-7-4V7z"/><path d="M12 8l3.5 4-3.5 4-3.5-4z"/></svg></span>海克斯大乱斗助手</div>
  <div class="spacer"></div>
</header>'''

def meta():
    return f'''<div class="meta"><span>国服 · 版本 {VER} · 统计日期 {DATE}</span><span class="dot"></span><a href="https://101.qq.com/">数据来源：101数据站{ic('link')}</a></div>'''

HEAD = '''<!doctype html>
<html lang="zh-CN" data-theme="{theme}"{extra}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="dsh-design" content="desktop windows 1440x900">
<title>{title} · 海克斯大乱斗助手</title>
<link rel="stylesheet" href="tokens.css">
<link rel="stylesheet" href="app.css">
</head>
<body>
<div class="wallpaper" style="background-image:url(assets/splash-114.jpg)"></div>
<div class="wallpaper-dim"></div>
'''

def page(fname, title, body, theme='pink', extra=''):
    html = HEAD.format(theme=theme, title=title, extra=extra) + '<div class="app">\n' + titlebar() + body + '\n</div>\n</body>\n</html>\n'
    open(fname, 'w').write(html)

# ---------------- 排行页 ----------------
def rank_top(tab):
    h = 'aria-selected="true"' if tab == 'hero' else 'aria-selected="false"'
    a = 'aria-selected="true"' if tab == 'aug' else 'aria-selected="false"'
    ph = '搜索英雄' if tab == 'hero' else '搜索海克斯'
    return f'''<div class="topbar">
  <nav class="tabs" role="tablist" aria-label="排行类型">
    <a class="tab" role="tab" {h} href="index.html">英雄排行</a>
    <a class="tab" role="tab" {a} href="augment-ranking.html">海克斯排行</a>
  </nav>
  <div class="spacer"></div>
  <label class="search">{ic('search')}<span>{ph}</span></label>
  <a class="iconbtn" href="appearance.html" title="外观设置" aria-label="外观设置">{ic('palette')}</a>
</div>'''

def hero_rows(n=30):
    hr = res('hero_rank.json')['datadetails'].split('#')
    rows = []
    for x in hr[:n]:
        rank, cid, tier, wr, wins, pr, rec = x.split('_')
        h = HL[cid]
        if rec != '0' and rec in KA:
            r = f'<a class="rec" href="augment-detail.html"><img src="assets/aug/{rec}.png" alt=""><span>{KA[rec]["name_cn"]}</span></a>'
        else:
            r = '<span class="rec none">—</span>'
        w = max(0, min(100, (float(wr) - 42) / (60 - 42) * 100))
        top = ' top' if int(rank) <= 3 else ''
        rows.append(f'''<tr onclick="location.href='hero-detail.html'">
  <td class="rank{top}">{rank}</td>
  <td><a class="who" href="hero-detail.html"><img class="avatar" src="assets/champ/{cid}.png" alt="{h['title']}"><span class="txt"><span class="name">{h['title']}</span><span class="sub">{h['name']}</span></span></a></td>
  <td><span class="tier {tier}">{tier}</span></td>
  <td class="r"><span class="wr"><span class="bar"><i style="width:{w:.0f}%"></i></span>{float(wr):.2f}%</span></td>
  <td class="r pct">{float(pr):.2f}%</td>
  <td>{r}</td>
</tr>''')
    return '\n'.join(rows)

def aug_rows(n=30):
    ar = [x for x in res('augment_rank.json')['datadetails'].split('#') if x.split('_')[1] != '0']
    rows = []
    for x in ar[:n]:
        rank, aid, rar, rel, wr, lift, pr, sample, cov = x.split('_')
        a = KA[aid]
        rc, rn = KRAR.get(a['level'], RAR[rar])
        top = ' top' if int(rank) <= 3 else ''
        rows.append(f'''<tr onclick="location.href='augment-detail.html'">
  <td class="rank{top}">{rank}</td>
  <td><a class="who" href="augment-detail.html"><img class="augicon" src="assets/aug/{aid}.png" alt=""><span class="txt"><span class="name">{a['name_cn']}</span><span class="sub">{a['tooltip']}</span></span></a></td>
  <td><span class="rarlabel"><i class="rar {rc}"></i>{rn}</span></td>
  <td class="r"><span class="wr"><span class="bar"><i style="width:{max(0,min(100,(float(wr)-44)/(59-44)*100)):.0f}%"></i></span>{float(wr):.2f}%</span></td>
  <td class="r pct">{float(pr):.2f}%</td>
  <td class="r num">{cov} 个</td>
</tr>''')
    return '\n'.join(rows)

COLS = {'hero': '<colgroup><col style="width:72px"><col style="width:24%"><col style="width:10%"><col style="width:26%"><col style="width:14%"><col></colgroup>',
        'aug': '<colgroup><col style="width:72px"><col><col style="width:11%"><col style="width:20%"><col style="width:10%"><col style="width:11%"></colgroup>'}

def ranking(tab, fname, theme='pink', extra='', overlay=''):
    if tab == 'hero':
        head = f'''<div class="listhead"><h1>英雄排行</h1><span class="count">共 173 个英雄</span><div class="spacer"></div>
  <div class="filters"><button class="chip" aria-pressed="true">全部</button><button class="chip">战士</button><button class="chip">法师</button><button class="chip">刺客</button><button class="chip">射手</button><button class="chip">坦克</button><button class="chip">辅助</button></div></div>'''
        thead = '''<tr><th class="rank">排名</th><th>英雄</th><th>强度</th><th class="r sortable sorted">胜率''' + ic('chevron-down') + '''</th><th class="r sortable">登场率</th><th>推荐海克斯</th></tr>'''
        body = hero_rows()
        foot = '<span>推荐海克斯：这个英雄拿到后胜率提升最明显的海克斯</span>'
        title = '英雄排行'
    else:
        head = f'''<div class="listhead"><h1>海克斯排行</h1><span class="count">共 240 个海克斯</span><div class="spacer"></div>
  <div class="filters"><button class="chip" aria-pressed="true">全部</button><button class="chip"><i class="rar p"></i>棱彩</button><button class="chip"><i class="rar g"></i>黄金</button><button class="chip"><i class="rar s"></i>白银</button></div></div>'''
        thead = '''<tr><th class="rank">排名</th><th>海克斯</th><th>品质</th><th class="r sortable">胜率</th><th class="r sortable">登场率</th><th class="r">适用英雄</th></tr>'''
        body = aug_rows()
        foot = '<span>适用英雄：这个海克斯在多少个英雄身上有统计数据</span>'
        title = '海克斯排行'
    b = rank_top(tab) + f'''
<main class="main">
  {head}
  <section class="panel table-panel">
    <div class="scroll">
      <table>
        {COLS[tab]}
        <thead>{thead}</thead>
        <tbody>
{body}
        </tbody>
      </table>
    </div>
    <div class="tablefoot">{foot}<span class="spacer"></span>{meta()}</div>
  </section>
</main>''' + overlay
    page(fname, title, b, theme, extra)

ranking('hero', 'index.html')
ranking('hero', 'ranking-dark.html', theme='dark')
ranking('aug', 'augment-ranking.html')

# ---------------- 英雄详情：菲奥娜 ----------------
ov = res('hero114_overview.json')['datadetails'].split('_')  # id tier wr wins pr sample rank
H = HL['114']
ha = res('hero114_augments.json')['data_details'].split('#')
good = [x.split('_') for x in ha if x.split('_')[3] == '1'][:12]
bad = [x.split('_') for x in ha if x.split('_')[3] == '2'][-4:][::-1]
aug_html = []
for p in good:
    rank, aid, rar, gt, sample, wr, lift, rel, upper, tier = p
    rc, rn = RAR[rar]
    aug_html.append(f'''<a class="augrow" href="augment-detail.html"><span class="n">{rank}</span><img src="assets/aug/{aid}.png" alt=""><span class="nm">{KA[aid]['name_cn']}<span class="rarlabel"><i class="rar {rc}"></i>{rn}</span></span><span><span class="tier sm {tier}">{tier}</span></span><span class="r">{float(wr):.2f}%</span><span class="r delta up">+{float(lift):.2f}%</span></a>''')
avoid = ''.join(f'''<a class="it" href="augment-detail.html"><img src="assets/aug/{p[1]}.png" alt="">{KA[p[1]]['name_cn']}<span class="delta down">{float(p[6]):.2f}%</span></a>''' for p in bad)

sc = res('hero114_shoes_core.json')
tri = []
for x in sc['triple_details'].split('#')[:5]:
    ids, rank, wr, lift, pr, n = x.split('_')
    ids = ids.split(',')
    imgs = '<span class="plus">+</span>'.join(f'<img src="assets/item/{i}.png" alt="{ITEMS[i]}" title="{ITEMS[i]}">' for i in ids)
    names = ' · '.join(ITEMS[i] for i in ids)
    tri.append(f'<div class="brow"><span class="n">{rank}</span><span class="items">{imgs}<span class="names build-names">{names}</span></span><span class="r">{float(wr):.2f}%</span><span class="r pct">{float(pr):.2f}%</span></div>')
shoes = []
for x in sc['shoes_details'].split('#')[:4]:
    iid, rank, wr, lift, pr, n = x.split('_')
    shoes.append(f'<div class="brow"><span class="items"><img src="assets/item/{iid}.png" alt="{ITEMS[iid]}"><span class="names">{ITEMS[iid]}</span></span><span class="r">{float(wr):.2f}%</span><span class="r pct">{float(pr):.2f}%</span></div>')

sp = []
spl = [x.split('_') for x in res('hero114_spells.json')['datadetails'].split('#')]
spl = [p for p in spl if p[0] and ',' in p[0]]
spl.sort(key=lambda p: -float(p[4]))
for p in spl[:3]:
    ids = p[0].split(',')
    imgs = ''.join(f'<img src="assets/spell/{SPELL[i][0]}.png" alt="{SPELL[i][1]}" title="{SPELL[i][1]}">' for i in ids)
    names = ' + '.join(SPELL[i][1] for i in ids)
    sp.append(f'<div class="srow"><span class="spells">{imgs}<span class="names">{names}</span></span><span class="r">{float(p[2]):.2f}%</span><span class="r pct">{float(p[4]):.2f}%</span></div>')

fw = res('hero114_fuwen.json')
sj = fw['skill_json']
if isinstance(sj, str): sj = json.loads(sj)
best = sj['1']
K = {'1': 'Q', '2': 'W', '3': 'E', '4': 'R'}
prio = [K[c] for c in best['qwe'].split('&')]
plan = best['sks']['1']
order = [K[c] for c in plan['sk'].split('&')]
grid = ['<span></span>'] + [f'<span class="lv">{i}</span>' for i in range(1, 16)]
for k in ['Q', 'W', 'E', 'R']:
    grid.append(f'<span class="rk">{k}</span>')
    for i in range(15):
        on = order[i] == k
        nth = sum(1 for j in range(i + 1) if order[j] == k)
        grid.append(f'<span class="c{" on " + k if on else ""}">{nth if on else ""}</span>')
prio_html = '<span class="gt">›</span>'.join(f'<span class="key {k}">{k}</span>' for k in prio)

roles = ' · '.join(ROLE[r] for r in H['roles'])
hero_body = f'''<div class="topbar">
  <a class="back" href="index.html" data-back>{ic('arrow-left')}<span>返回排行</span></a>
  <div class="crumb"><a href="index.html">英雄排行</a>{ic('chevron-right')}<b>{H['title']}</b></div>
  <div class="spacer"></div>
  <label class="search">{ic('search')}<span>搜索英雄或海克斯</span></label>
  <a class="iconbtn" href="appearance.html" title="外观设置" aria-label="外观设置">{ic('palette')}</a>
</div>
<main class="main">
  <div class="detail">
    <aside class="side">
      <section class="panel profile">
        <div class="art"><img src="assets/splash-114.jpg" alt="{H['title']}的原画"></div>
        <div class="body">
          <img class="ava" src="assets/champ/114.png" alt="{H['title']}">
          <h1>{H['title']}</h1>
          <div class="title">{H['name']} · {roles}</div>
          <div class="tags"><span class="tier {ov[1]}">{ov[1]}</span><span class="tag">英雄排行第 {ov[6]} 名</span></div>
          <div class="stats">
            <div><span class="k">胜率</span><span class="v">{float(ov[2]):.2f}<small>%</small></span></div>
            <div><span class="k">登场率</span><span class="v">{float(ov[4]):.2f}<small>%</small></span></div>
            <div><span class="k">强度</span><span class="v">{ov[1]}</span></div>
          </div>
        </div>
      </section>
      <nav class="panel anchor" aria-label="页内导航">
        <a class="on" href="#aug">海克斯推荐{ic('chevron-right')}</a>
        <a href="#build">出装推荐{ic('chevron-right')}</a>
        <a href="#spell">召唤师技能{ic('chevron-right')}</a>
        <a href="#skill">技能加点{ic('chevron-right')}</a>
      </nav>
      <div class="sidemeta">{meta()}</div>
    </aside>
    <div class="content">
      <section class="panel card" id="aug">
        <div class="cardhead"><h2>海克斯推荐</h2><span class="hint">按拿到后的胜率提升排序</span><div class="spacer"></div>
          <div class="seg"><button aria-selected="true">全部</button><button>棱彩</button><button>黄金</button><button>白银</button></div></div>
        <div class="auglist two-col">
          <div class="augcol"><div class="colhead augcols"><span></span><span></span><span>海克斯</span><span>评价</span><span class="r">胜率</span><span class="r">胜率提升</span></div>{''.join(aug_html[:6])}</div>
          <div class="augcol"><div class="colhead augcols"><span></span><span></span><span>海克斯</span><span>评价</span><span class="r">胜率</span><span class="r">胜率提升</span></div>{''.join(aug_html[6:])}</div>
        </div>
        <div class="avoid"><span class="lbl">不太适合</span>{avoid}</div>
      </section>
      <section class="panel card" id="build">
        <div class="cardhead"><h2>出装推荐</h2><div class="spacer"></div></div>
        <div class="build-grid">
          <div class="core">
            <p class="sub">核心三件套<small>按登场率排序</small></p>
            <div class="brow" style="height:26px;border-bottom:1px solid var(--color-line)"><span></span><span></span><span class="r" style="font-size:12px;color:var(--color-muted)">胜率</span><span class="r" style="font-size:12px;color:var(--color-muted)">登场率</span></div>
            {''.join(tri)}
          </div>
          <div class="shoes">
            <p class="sub">鞋子</p>
            <div class="brow" style="height:26px;border-bottom:1px solid var(--color-line)"><span></span><span class="r" style="font-size:12px;color:var(--color-muted)">胜率</span><span class="r" style="font-size:12px;color:var(--color-muted)">登场率</span></div>
            {''.join(shoes)}
          </div>
        </div>
      </section>
      <div class="two">
        <section class="panel card" id="spell">
          <div class="cardhead"><h2>召唤师技能</h2></div>
          <div class="srow" style="height:26px;border-bottom:1px solid var(--color-line)"><span></span><span class="r" style="font-size:12px;color:var(--color-muted)">胜率</span><span class="r" style="font-size:12px;color:var(--color-muted)">登场率</span></div>
          {''.join(sp)}
        </section>
        <section class="panel card" id="skill">
          <div class="cardhead"><h2>技能加点</h2><span class="hint">该英雄的整体加点</span></div>
          <div class="skillhead"><span class="prio">{prio_html}</span><span class="hint" style="color:var(--color-muted);font-size:12px">主升顺序 · 登场率 {float(best['qwe_s'])/100:.2f}% · 胜率 {float(best['qwe_w'])/100:.2f}%</span></div>
          <div class="skillgrid">{''.join(grid)}</div>
        </section>
      </div>
    </div>
  </div>
</main>'''
page('hero-detail.html', f'{H["title"]}详情', hero_body)

# ---------------- 海克斯详情：大法师 ----------------
A = KA['2087']
ao = res('aug2087_overview.json')['datadetails'].split('_')  # id rarity reliable wr lift pr sample cov
rc, rn = KRAR.get(A['level'], RAR[ao[1]])
fits = []
for x in res('aug2087_heroes.json')['datadetails'].split('#'):
    cid, rank, rel, lift, wr, base, pr, n, fit = x.split('_')
    h = HL[cid]
    fits.append(f'''<a class="fitchip" href="hero-detail.html"><img src="assets/champ/{cid}.png" alt="{h['title']}"><span class="t"><b>{h['title']}</b><span>平时胜率 {float(base):.2f}%</span></span><span class="w"><b>{float(wr):.2f}%</b><span class="delta {'up' if float(lift) > 0 else 'down'}">{'+' if float(lift) > 0 else ''}{float(lift):.2f}%</span></span></a>''')
tm = []
for x in res('aug2087_timing.json')['datadetails'].split('#'):
    st, recd, wr, rel, tier, n, pr, tag = x.split('_')
    tm.append(f'<div class="tstage"><span class="s">第 {st} 轮选择</span><span class="rec-t"><span class="tier sm {tier}">{tier}</span>{recd}</span><span class="m">胜率 {float(wr):.2f}% · 选取 {float(pr):.2f}%</span></div>')
rel_rows = res('aug2087_relative.json')['data_details'].split('#')
def syn(rows):
    out = []
    for x in rows:
        rank, aid, n, wr, exp, lift = x.split('_')
        cls = 'up' if float(lift) > 0 else 'down'
        sign = '+' if float(lift) > 0 else ''
        out.append(f'<a class="synrow" href="augment-detail.html"><img src="assets/aug/{aid}.png" alt=""><span class="nm">{KA[aid]["name_cn"]}</span><span class="r"><span style="font-variant-numeric:tabular-nums">{float(wr):.2f}%</span> <span class="delta {cls}" style="font-size:12px">{sign}{float(lift):.2f}%</span></span></a>')
    return ''.join(out)
pos = syn(rel_rows[:5]); neg = syn(rel_rows[-5:][::-1])
aug_body = f'''<div class="topbar">
  <a class="back" href="augment-ranking.html" data-back>{ic('arrow-left')}<span>返回排行</span></a>
  <div class="crumb"><a href="augment-ranking.html">海克斯排行</a>{ic('chevron-right')}<b>{A['name_cn']}</b></div>
  <div class="spacer"></div>
  <label class="search">{ic('search')}<span>搜索英雄或海克斯</span></label>
  <a class="iconbtn" href="appearance.html" title="外观设置" aria-label="外观设置">{ic('palette')}</a>
</div>
<main class="main">
  <section class="panel card augprofile">
    <img class="big" src="assets/aug/2087.png" alt="{A['name_cn']}">
    <div>
      <h1>{A['name_cn']}</h1>
      <div class="tags"><span class="tag"><i class="rar {rc}"></i>{rn}品质</span><span class="tag">海克斯排行第 {next(x.split('_')[0] for x in res('augment_rank.json')['datadetails'].split('#') if x.split('_')[1] == '2087')} 名</span></div>
      <p class="desc">{A['tooltip']}</p>
    </div>
    <div class="augstats">
      <div><span class="k">胜率</span><span class="v">{float(ao[3]):.2f}<small>%</small></span></div>
      <div><span class="k">登场率</span><span class="v">{float(ao[5]):.2f}<small>%</small></span></div>
      <div><span class="k">适用英雄</span><span class="v">{ao[7]}<small> 个</small></span></div>
    </div>
  </section>
  <div class="content" style="overflow:auto">
    <section class="panel card">
      <div class="cardhead"><h2>适配英雄</h2><span class="hint">拿到「{A['name_cn']}」后胜率提升最明显的英雄，点英雄可看详情</span></div>
      <div class="fit">{''.join(fits)}</div>
    </section>
    <div class="two" style="grid-template-columns: minmax(0,1fr) minmax(0,1.25fr)">
      <section class="panel card">
        <div class="cardhead"><h2>拿取时机</h2><span class="hint">在第几轮选到它的表现</span></div>
        <div class="timing" style="grid-template-columns: repeat(2, 1fr); align-content: start">{''.join(tm)}</div>
      </section>
      <section class="panel card">
        <div class="cardhead"><h2>搭配的海克斯</h2><span class="hint">和它同时拿时的胜率与变化</span></div>
        <div class="syn">
          <div><p class="sub">搭配更好</p>{pos}</div>
          <div><p class="sub">搭配较差</p>{neg}</div>
        </div>
      </section>
    </div>
    <div style="padding: 0 4px">{meta()}</div>
  </div>
</main>'''
page('augment-detail.html', f'{A["name_cn"]}详情', aug_body)

# ---------------- 外观设置 ----------------
def sw(color, on=False, check=True):
    return f'<button class="sw" style="background:{color}" aria-pressed="{"true" if on else "false"}" aria-label="主色">{ic("check") if on and check else ""}</button>'
drawer = f'''
<div class="scrim"></div>
<aside class="drawer" role="dialog" aria-label="外观设置">
  <header><h2>外观</h2><a class="iconbtn" href="index.html" aria-label="关闭">{ic('x')}</a></header>
  <div class="body">
    <div class="group"><h3>主题</h3>
      <div class="themes">
        <button class="theme" aria-pressed="true"><span class="prev pv-pink"><i class="p1 pv-white"></i><i class="p2 pv-pink-accent"></i><i class="p3 pv-white"></i></span>浅粉简约</button>
        <button class="theme" aria-pressed="false"><span class="prev pv-light"><i class="p1 pv-white"></i><i class="p2 pv-light-accent"></i><i class="p3 pv-white"></i></span>浅色中性</button>
        <button class="theme" aria-pressed="false"><span class="prev pv-dark"><i class="p1 pv-dark-surface"></i><i class="p2 pv-dark-accent"></i><i class="p3 pv-dark-surface"></i></span>深色简约</button>
      </div>
    </div>
    <div class="group"><h3>主色</h3>
      <div class="swatches">
        <button class="sw sw-pink" aria-pressed="true" aria-label="主色">{ic('check')}</button>
        <button class="sw sw-blue" aria-pressed="false" aria-label="主色"></button>
        <button class="sw sw-teal" aria-pressed="false" aria-label="主色"></button>
        <button class="sw sw-orange" aria-pressed="false" aria-label="主色"></button>
        <button class="sw sw-purple" aria-pressed="false" aria-label="主色"></button>
        <button class="sw custom" aria-label="自定义主色"></button>
      </div>
    </div>
    <div class="group"><h3>背景壁纸</h3>
      <div class="drop"><span class="thumb">{ic('photo')}</span><span class="t">未设置<small>支持 JPG、PNG，图片只保存在本机</small></span><button class="btn">{ic('upload')}选择图片</button></div>
    </div>
    <div class="group"><h3>卡片不透明度</h3>
      <div class="range"><span>不透明度</span><span class="track"><i style="width:100%"></i><b style="left:100%"></b></span><span class="val">100%</span></div>
    </div>
    <div class="group"><h3>质感<small>设置壁纸后生效</small></h3>
      <div class="mats">
        <button class="mat solid" aria-pressed="true"><span class="pv"><i></i></span>普通</button>
        <button class="mat frost" aria-pressed="false"><span class="pv"><i></i></span>磨砂</button>
        <button class="mat glass" aria-pressed="false"><span class="pv"><i></i></span>玻璃</button>
      </div>
    </div>
  </div>
  <footer><span class="saved">设置自动保存在本机</span><button class="link">恢复默认</button></footer>
</aside>'''
ranking('hero', 'appearance.html', overlay=drawer)

drawer_glass = drawer.replace('<span class="thumb">' + ic('photo') + '</span><span class="t">未设置<small>支持 JPG、PNG，图片只保存在本机</small></span><button class="btn">' + ic('upload') + '选择图片</button>',
    '<span class="thumb" style="background-image:url(assets/splash-114.jpg)"></span><span class="t">我的壁纸.jpg<small>支持 JPG、PNG，图片只保存在本机</small></span><button class="btn">更换</button>')
drawer_glass = drawer_glass.replace('<div class="range"><span>不透明度</span><span class="track"><i style="width:100%"></i><b style="left:100%"></b></span><span class="val">100%</span></div>',
    '<div class="range"><span>不透明度</span><span class="track"><i style="width:72%"></i><b style="left:72%"></b></span><span class="val">72%</span></div><div class="range"><span>壁纸模糊</span><span class="track"><i style="width:30%"></i><b style="left:30%"></b></span><span class="val">30%</span></div>')
drawer_glass = drawer_glass.replace('class="mat glass" aria-pressed="false"', 'class="mat glass" aria-pressed="true"').replace('class="mat solid" aria-pressed="true"', 'class="mat solid" aria-pressed="false"')
ranking('hero', 'appearance-glass.html', extra=' data-wallpaper="on" data-material="glass" style="--panel-opacity:.72; --wallpaper-blur:6px; --wallpaper-dim:.18"', overlay=drawer_glass)
ranking('hero', 'ranking-glass.html', extra=' data-wallpaper="on" data-material="glass" style="--panel-opacity:.72; --wallpaper-blur:6px; --wallpaper-dim:.18"')
print('ok')
