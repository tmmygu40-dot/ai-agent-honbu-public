#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""plan.py — noindex にするアプリの一覧を決める（読み取り専用。ページは書き換えない）。

入力:  --analytics DIR（keep_noindex_candidates.csv / ga_japan_90d_by_page.json / gsc_pages_*.csv/json / ga_top_pages_*.csv を含むフォルダ）
出力:  --out DIR（既定 scripts/adsense/data）
  noindex_apps.txt      今回 noindex,follow にするアプリ（1行1スラッグ）
  noindex_reasons.csv   app, reason(candidate|dup_loser), keeper
  rescued_from_noindex.csv  候補だが、検索表示・GA閲覧・記事からのリンクがあるため外したもの
  dup_groups.csv        近い重複グループ（keeper と loser、数値つき）
  keeper_links.json     loser -> keeper（「より詳しい版はこちら」の宛先）

ルール
 1. NOINDEX_CANDIDATE を出発点にする。ただし次のどれかがあれば「保護」して noindex にしない:
      GSC に表示かクリックが1回でもある / GA(全地域)の上位ページに載っている / ガイド・工場だよりからリンクされている
 2. 近い重複: ①本文がほぼ同じ(サンプル化した6文字シングルのJaccard>=0.8)かつタイトルも似ている(2-gram Jaccard>=0.4)
              ②<title>が完全に同じ ③h1が同じで本文も似ている(>=0.5)
    グループごとに keeper を1つ選ぶ（保護済み > GSCクリック > GA日本閲覧 > GSC表示 > 本文の厚さ）。
    ほかは noindex（ただし KEEP_CORE/KEEP、またはクリック・閲覧のあるページは外さない）。
 3. 本文のテンプレートが似ているだけの別用途アプリ（記録系など）は重複扱いしない。
"""
import argparse, csv, html, itertools, json, os, re, subprocess, sys, unicodedata, urllib.parse, zlib
from collections import defaultdict, Counter
from pathlib import Path

GEN = ['アプリ', 'ツール', 'チェッカー', 'ジェネレーター', 'シミュレーター', 'メモ', '診断', '記録', '管理', '計算', '作成', '生成', '｜', '|', ' ', '　']

def slug_of(u):
    return urllib.parse.unquote(u.replace('https://nekopoke.jp/', '').split('?')[0].strip('/'))

def norm(s):
    return re.sub(r'[\s　｜|]+', '', unicodedata.normalize('NFKC', s or '')).lower()

def nt(s):
    s = unicodedata.normalize('NFKC', s or '')
    for g in GEN: s = s.replace(g, '')
    return s

def bigrams(s): return set(s[i:i + 2] for i in range(len(s) - 1))

def shingles(s, k=6):
    return set(h for h in (zlib.crc32(s[i:i + k].encode()) for i in range(max(1, len(s) - k + 1))) if h % 6 == 0)

def page_info(R, d):
    t = (R / d / 'index.html').read_text(encoding='utf-8')
    ti = html.unescape((re.search(r'<title>([^<]*)', t) or [0, ''])[1]).strip()
    m = re.search(r'<h1[^>]*>(.*?)</h1>', t, re.S)
    h1 = re.sub(r'<[^>]+>', '', m.group(1)).strip() if m else ''
    b = re.sub(r'<head>.*?</head>', '', re.sub(r'<!--.*?-->', '', t, flags=re.S), flags=re.S)   # コメント内の「</head>」で切らない（grok-fix-16）
    b = re.sub(r'<script.*?</script>|<style.*?</style>|<!--.*?-->', '', b, flags=re.S)
    b = re.sub(r'\s+', '', html.unescape(re.sub(r'<[^>]+>', ' ', b)))
    return ti, h1, b

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', default='.'); ap.add_argument('--analytics', required=True)
    ap.add_argument('--out', default='scripts/adsense/data')
    a = ap.parse_args()
    R = Path(a.repo).resolve(); A = Path(a.analytics); O = Path(a.out) if os.path.isabs(a.out) else R / a.out
    O.mkdir(parents=True, exist_ok=True)
    rows = list(csv.DictReader(open(A / 'adsense/keep_noindex_candidates.csv', encoding='utf-8-sig')))
    act = {r['app']: r for r in rows}
    cand = {r['app'] for r in rows if r['action'] == 'NOINDEX_CANDIDATE'}
    # ---- 保護（GSC/GA/記事リンク）
    touched = defaultdict(set)
    for f in ('gsc_pages_90d.csv', 'gsc_pages_28d.csv'):
        for r in csv.DictReader(open(A / f, encoding='utf-8-sig')):
            s = slug_of(r['key'])
            if s in cand and (int(float(r['clicks'])) > 0 or int(float(r['impressions'])) > 0): touched[s].add('GSC:' + f[10:13])
    for f in ('gsc_pages_90d.json', 'gsc_pages_28d.json'):
        d = json.load(open(A / f, encoding='utf-8')); rr = d if isinstance(d, list) else d.get('rows', [])
        for r in rr:
            k = (r.get('keys') or [r.get('key')])[0]
            if k and slug_of(k) in cand and (r.get('clicks', 0) > 0 or r.get('impressions', 0) > 0): touched[slug_of(k)].add('GSC:' + f[10:13] + 'j')
    for f in ('ga_top_pages_90d.csv', 'ga_top_pages_28d.csv', 'ga_top_pages_today.csv', 'ga_top_landings_90d.csv', 'ga_top_landings_28d.csv', 'ga_top_pages_japan_90d.csv'):
        p = A / f
        if not p.is_file(): continue
        rr = list(csv.DictReader(open(p, encoding='utf-8-sig')))
        if not rr: continue
        k = [c for c in rr[0].keys() if 'ath' in c or 'anding' in c][0]
        for r in rr:
            s = slug_of(r[k])
            if s in cand: touched[s].add('GA:' + f[3:-4])
    ext = (A / 'ga_pages_landings_extended.json').read_text(encoding='utf-8')
    for c in cand:
        if '/' + c + '/' in ext: touched[c].add('GA:extended')
    ga = json.load(open(A / 'adsense/ga_japan_90d_by_page.json', encoding='utf-8'))
    for c in cand:
        if ga.get(c, {}).get('views', 0) > 0: touched[c].add('GA:jp90')
    linked = defaultdict(set)
    files = subprocess.check_output(['git', '-C', str(R), 'ls-files', '-z', 'guide/*', 'koujou-dayori/*'], text=True).split('\0')
    for p in files:
        if not p.endswith('.html'): continue
        t = (R / p).read_text(encoding='utf-8')
        for h in re.findall(r'href="([^"#]+)"', t):
            h = urllib.parse.unquote(h)
            m = re.match(r'^(?:https://nekopoke\.jp)?/?(?:\./|\.\./)*([^/?]+)/?(?:index\.html)?$', h)
            if m and m.group(1) in cand: linked[m.group(1)].add(p)
    rescued = {}
    for c in sorted(cand):
        why = sorted(touched.get(c, []))
        if linked.get(c): why.append('article:' + ','.join(sorted(x.split('/')[1] if '/' in x else x for x in linked[c])))
        if why: rescued[c] = why
    noindex = {c: ('candidate', '') for c in cand if c not in rescued}
    # ---- 近い重複
    def num(app, k):
        try: return int(act[app][k] or 0)
        except Exception: return 0
    def protected(app):
        r = act[app]
        return (app in rescued or r['action'] in ('KEEP_CORE', 'KEEP') or num(app, 'gsc_clicks_90d') > 0 or num(app, 'ga_jp_views_90d') >= 3)
    info = {}
    tdup = [r['app'] for r in rows if r['textdup'] == '1']
    pool = set(tdup)
    titles = defaultdict(list)
    h1s = defaultdict(list)
    for app in act:
        ti, h1, b = page_info(R, app)
        info[app] = (ti, h1, b)
        titles[norm(ti)].append(app); h1s[norm(h1)].append(app)
    edges = []
    SH = {x: shingles(info[x][2]) for x in tdup}
    for x, y in itertools.combinations(tdup, 2):
        sx, sy = SH[x], SH[y]
        if not sx or not sy: continue
        j = len(sx & sy) / len(sx | sy)
        if j < 0.8: continue
        bx, by = bigrams(nt(info[x][0])), bigrams(nt(info[y][0]))
        if len(bx & by) / max(1, len(bx | by)) >= 0.4: edges.append((x, y, 'text', round(j, 2)))
    for k, v in titles.items():
        if k and len(v) > 1:
            for x, y in itertools.combinations(v, 2): edges.append((x, y, 'same_title', ''))
    for k, v in h1s.items():
        if k and len(v) > 1:
            for x, y in itertools.combinations(v, 2):
                sx, sy = shingles(info[x][2]), shingles(info[y][2])
                if sx and sy and len(sx & sy) / len(sx | sy) >= 0.5: edges.append((x, y, 'same_h1_text', round(len(sx & sy) / len(sx | sy), 2)))
    par = {}
    def f(x):
        par.setdefault(x, x)
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    kinds = defaultdict(set)
    for x, y, kd, v in edges: par[f(x)] = f(y)
    groups = defaultdict(list)
    for x in list(par): groups[f(x)].append(x)
    for x, y, kd, v in edges: kinds[f(x)].add(kd)
    def rank(app):
        return (1 if protected(app) else 0, num(app, 'gsc_clicks_90d'), num(app, 'ga_jp_views_90d'), num(app, 'gsc_impr_90d'), num(app, 'unique_chars'))
    out_groups = []; keeper_links = {}; gid = 0
    for root, mem in sorted(groups.items(), key=lambda kv: sorted(kv[1])[0]):
        if len(mem) < 2: continue
        gid += 1
        mem = sorted(mem, key=lambda x: rank(x), reverse=True)
        keeper = mem[0]
        for i, app in enumerate(mem):
            role = 'keeper' if i == 0 else 'loser'
            fin = 'index'
            if role == 'loser':
                if app in noindex: fin = 'noindex (candidate)'
                elif protected(app): fin = 'index (protected: has traffic/KEEP tier)'
                else:
                    noindex[app] = ('dup_loser', keeper); fin = 'noindex (dup loser)'
                # リンク: keeper が公開のままなら案内を付ける
                if fin.startswith('noindex') and keeper not in noindex: keeper_links[app] = keeper
            elif keeper in noindex and noindex[keeper][0] == 'candidate':
                fin = 'noindex (candidate; no indexable member)'
            out_groups.append(dict(group=gid, kind='+'.join(sorted(kinds[root])), app=app, role=role, tier=act[app]['action'], final=fin,
                                   gsc_clicks_90d=act[app]['gsc_clicks_90d'], gsc_impr_90d=act[app]['gsc_impr_90d'], ga_jp_views_90d=act[app]['ga_jp_views_90d'],
                                   unique_chars=act[app]['unique_chars'], keeper=keeper, title=info[app][0]))
    # ---- 出力
    names = sorted(noindex)
    (O / 'noindex_apps.txt').write_text('\n'.join(names) + '\n', encoding='utf-8')
    with open(O / 'noindex_reasons.csv', 'w', encoding='utf-8-sig', newline='') as fh:
        w = csv.writer(fh); w.writerow(['app', 'reason', 'keeper', 'tier_before'])
        for n in names: w.writerow([n, noindex[n][0], noindex[n][1], act[n]['action']])
    with open(O / 'rescued_from_noindex.csv', 'w', encoding='utf-8-sig', newline='') as fh:
        w = csv.writer(fh); w.writerow(['app', 'why_kept_indexable'])
        for c, why in sorted(rescued.items()): w.writerow([c, ' | '.join(why)])
    with open(O / 'dup_groups.csv', 'w', encoding='utf-8-sig', newline='') as fh:
        flds = ['group', 'kind', 'app', 'role', 'tier', 'final', 'gsc_clicks_90d', 'gsc_impr_90d', 'ga_jp_views_90d', 'unique_chars', 'keeper', 'title']
        w = csv.DictWriter(fh, fieldnames=flds); w.writeheader(); w.writerows(out_groups)
    (O / 'keeper_links.json').write_text(json.dumps(keeper_links, ensure_ascii=False, indent=1, sort_keys=True), encoding='utf-8')
    c = Counter(v[0] for v in noindex.values())
    print('candidates', len(cand), 'rescued', len(rescued), 'noindex total', len(noindex), dict(c), 'dup groups', gid, 'keeper links', len(keeper_links))

if __name__ == '__main__': main()
