#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""test_adsense.py <repo> <base-commit> — grok-fix-10 の確認テスト。失敗があれば最後に一覧して終了コード1。"""
import json, re, subprocess, sys, urllib.parse, csv, collections
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import apply as AP

R = Path(sys.argv[1] if len(sys.argv) > 1 else '.').resolve(); BASE = sys.argv[2] if len(sys.argv) > 2 else '59fcf18ed'
D = R / 'scripts/adsense/data'
fail = []; info = {}
def F(msg):
    if len(fail) < 60: fail.append(msg)
noidx = set(x for x in (D / 'noindex_apps.txt').read_text(encoding='utf-8').split('\n') if x)
_exp = D / 'expired_apps.txt'
if _exp.is_file():
    noidx |= set(x for x in _exp.read_text(encoding='utf-8').split('\n') if x and not x.startswith('#'))
links = json.loads((D / 'keeper_links.json').read_text(encoding='utf-8'))
rescued = set(r['app'] for r in csv.DictReader(open(D / 'rescued_from_noindex.csv', encoding='utf-8-sig')))
cat = json.loads((R / 'app-category-index.json').read_text(encoding='utf-8'))['apps']
slugs = [a['app_slug'] for a in cat]
files = [f for f in subprocess.check_output(['git', '-C', str(R), 'ls-files', '-z', '*.html'], encoding='utf-8').split('\0') if f]
p = subprocess.Popen(['git', '-C', str(R), 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
def base_of(path):
    p.stdin.write((BASE + ':' + path + '\n').encode('utf-8')); p.stdin.flush()
    h = p.stdout.readline().decode().split()
    if len(h) < 3: return None
    n = int(h[2]); d = p.stdout.read(n); p.stdout.read(1); return d.decode('utf-8')
def read(path): return open(R / path, encoding='utf-8', newline='').read()
FOOT_RX = re.compile(r'<!-- np-footer:start -->\n.*?<!-- np-footer:end -->\n', re.S)
DUP_RX = re.compile(r'\n<p class="np-dup-link"[^\n]*</p>')
ROB_RX = re.compile(r'(?:\n)?<meta name="robots" content="noindex,follow">')
SPECIAL = {'index.html', 'about.html', 'contact.html', 'privacy.html', 'sitemap.xml'}
stats = collections.Counter()
for f in files:
    t = read(f)
    parts = f.split('/'); app = parts[0] if len(parts) == 2 and parts[1] == 'index.html' else None
    nested = len(parts) == 3 and parts[0] == parts[1]
    is_noidx_page = bool(re.search(r'<meta\s+name=["\']robots["\'][^>]*noindex', t, re.I))
    stub = AP.is_stub(t)
    # 1 noindex ページに広告なし
    if is_noidx_page and 'pagead2.googlesyndication.com' in t: F('ads on noindex: ' + f)
    if app in noidx or nested:
        if not re.search(r'<meta name="robots" content="noindex[^"]*">', t): F('missing noindex: ' + f)
        stats['noindex_pages'] += 1
    # 2 余計な変更がないこと（挿入物を外すとベースと一致）
    if f in SPECIAL or f.startswith('s/'): continue
    b = base_of(f)
    if b is None: F('new file? ' + f); continue
    n = FOOT_RX.sub('', t); n = DUP_RX.sub('', n); n = n.replace(AP.GC_TAG, '', 1) if AP.GC_TAG in n and 'gc.zgo.at' not in b else n
    if app in noidx or nested:
        n = ROB_RX.sub('', n, count=1)
        bb = AP.ADS_RX.sub('', b)
        bb = re.sub(r'<meta\s+name=["\']robots["\'][^>]*>', '', bb, count=1) if re.search(r'<meta\s+name=["\']robots["\'][^>]*>', bb) and 'noindex' not in bb else bb
    else:
        bb = AP.ADS_RX.sub('', b) if is_noidx_page else b
    # ベースに既にあったnoindex系ページ（広告だけ外れる）
    if n.replace('\n', '') != bb.replace('\n', ''):
        # 改行の差だけは許容、それ以外は失敗
        F('unexpected change: ' + f)
    else: stats['clean_diff'] += 1
    # 3 GC / フッター
    if not stub and not f.startswith('google') and f != '404.html':
        if 'gc.zgo.at' not in t: F('no goatcounter: ' + f)
        if f != 'index.html' and 'np-footer:start' not in t and not any(all(l in x for l in ('about.html','contact.html','privacy.html','terms.html','tools.html')) for x in re.findall(r'<footer.*?</footer>', t, re.S)): F('no footer: ' + f)
        stats['gc_footer_ok'] += 1
# 4 カウント
ind = [s for s in slugs if s not in noidx]
info['catalog'] = len(slugs); info['noindex_new'] = len(noidx); info['indexable'] = len(ind)
bad_ind = [s for s in ind if re.search(r'<meta\s+name=["\']robots["\'][^>]*noindex', read(s + '/index.html'), re.I)]
if bad_ind: F('indexable apps with noindex: %d e.g. %s' % (len(bad_ind), bad_ind[:3]))
for s in rescued:
    if s in noidx: F('rescued app is noindex: ' + s)
for l, k in links.items():
    if k in noidx or not (R / k / 'index.html').is_file(): F('keeper not indexable: ' + k)
    if 'np-dup-link' not in read(l + '/index.html'): F('dup link missing: ' + l)
# 5 sitemap
sm = read('sitemap.xml'); locs = re.findall(r'<loc>([^<]*)</loc>', sm); info['sitemap_urls'] = len(locs)
if len(set(locs)) != len(locs): F('sitemap duplicates')
if len(locs) >= 50000: F('sitemap too big')
for l in locs:
    rel = urllib.parse.unquote(l[len('https://nekopoke.jp/'):])
    fp = 'index.html' if rel == '' else (rel + 'index.html' if rel.endswith('/') else rel)
    if not (R / fp).is_file(): F('sitemap 404: ' + l); continue
    t = read(fp)
    if re.search(r'<meta\s+name=["\']robots["\'][^>]*noindex', t, re.I) or AP.is_stub(t): F('sitemap has noindex/stub: ' + l)
sm_apps = set(urllib.parse.unquote(l[len('https://nekopoke.jp/'):]).rstrip('/') for l in locs)
miss = [s for s in ind if s not in sm_apps]
if miss: F('indexable apps missing from sitemap: %d' % len(miss))
if any(s in sm_apps for s in noidx): F('noindex app in sitemap')
if re.search(r'^\s*Disallow:\s*\S', read('robots.txt'), re.M): F('robots.txt has Disallow')
# 6 ジャンル空チェック
l1 = collections.defaultdict(lambda: [0, 0]); l2 = collections.defaultdict(lambda: [0, 0])
for a in cat:
    pc = a['primary_category']; k1 = pc['l1_label']; k2 = (k1, pc.get('l2_raw') or pc.get('l2') or '')
    for d, k in ((l1, k1), (l2, k2)):
        d[k][0] += 1
        if a['app_slug'] not in noidx: d[k][1] += 1
info['l1'] = {k: v for k, v in sorted(l1.items())}
info['l1_empty'] = [k for k, v in l1.items() if v[1] == 0]; info['l2_groups'] = len(l2); info['l2_empty'] = len([k for k, v in l2.items() if v[1] == 0])
info['l2_empty_examples'] = [list(k) for k, v in l2.items() if v[1] == 0][:8]
# 7 トップページ
home = read('index.html')
for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', home, re.S):
    try: json.loads(m.group(1))
    except Exception as e: F('home jsonld: %s' % e)
hrefs = re.findall(r'class="rec-card" href="\./([^"]+)/"', home)
for h in hrefs:
    h = urllib.parse.unquote(h)
    if not (R / h / 'index.html').is_file(): F('home card 404: ' + h)
    elif h in noidx: F('home card is noindex: ' + h)
if '9,595' not in home and '9595' not in home: info['home_9595_text'] = 'absent (unchanged vs base?)'
for need in ('吉村大器',):
    for pg in ('about.html', 'contact.html', 'privacy.html', 'index.html'):
        if need not in read(pg): F('operator missing in ' + pg)
for pg in ('about.html', 'contact.html', 'privacy.html'):
    if 'tmmygu40@gmail.com' not in read(pg): F('email missing in ' + pg)
if '猫型ポケット運営' in read('about.html') or '猫型ポケット運営' in read('contact.html'): F('old operator name remains')
print(json.dumps(dict(stats), ensure_ascii=False)); print(json.dumps(info, ensure_ascii=False)[:1500])
print('FAIL %d' % len(fail)); [print(' -', x) for x in fail]
sys.exit(1 if fail else 0)
