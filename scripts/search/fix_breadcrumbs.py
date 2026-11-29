#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""アプリページの BreadcrumbList JSON-LD を直す（冪等）。

原因: ListItem の item が URL 文字列だけだと、Google が item の name を見つけられず
「名前のないアイテム」と出すことがある。item を {"@id": URL, "name": 名前} にする。
あわせて、画面上のパンくず（トップ › ジャンル › このアプリ）と同じ3階層にする。
"""
import argparse, json, re, sys
from pathlib import Path
from urllib.parse import quote

def real_head_end(t):
    """本物の </head> の位置（無ければ -1）。「<!-- AdSense 必須…（</head> の直前、…） -->」のような
    コメントの中に書かれた「</head>」は飛ばす（grok-fix-16: ここに挿入してタグがコメント内に入る事故の防止）"""
    low = t.lower(); i = 0
    while True:
        j = low.find('</head>', i)
        if j < 0: return -1
        c = t.rfind('<!--', 0, j)
        if c < 0: return j
        e = t.find('-->', c + 4)
        if 0 <= e < j: return j          # 直前のコメントは j より前で閉じている → 本物
        if e < 0: return -1               # 閉じないコメントの中
        i = e + 3                         # コメントの後ろから探し直す

SHARDS = 128
N_NEW = 4            # 作り直すリストの件数
N_MIN = 3            # これ未満は必ず補充
MAX_INDEG = 12       # 1アプリが入ってよいリスト数の目安（足りなければ段階的に緩める）
JUNK_SHARE = 3       # 同一リストが何アプリで共有されていたら「使い回し」とみなすか
MIN_SIM_CROSS = 0.18 # 別ジャンルから選ぶときの最低類似度（ジャンル分けが粗い/ずれているアプリ用）
MIN_SIM = 0.04       # 新しく選ぶ候補の最低類似度
BIG_L2 = 40          # これより大きいサブジャンルは「同じサブジャンル」だけでは既存リンクを残さない（雑多な受け皿のため）
SIM_KEEP = 0.06      # 既存リンクを残す最低類似度（同一サブジャンルなら不問）
STOP_TITLE = ['アプリ', 'ツール', 'メモ', 'チェッカー', 'ジェネレーター', 'シミュレーター', '診断', '記録', '計算', 'チェック', '管理', '一覧', '作成', 'テンプレ', '判定', '早見', '試算']
BOILER = re.compile(r'(無料|登録不要|ブラウザ|スマホ|パソコン|入力するだけ|すぐに|簡単|ワンタップ|カンタン|アプリ|ツール)')

SCRIPT_RE = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.S)

def parse_ld(raw):
    return json.loads(raw)

def walk_crumbs(data):
    found = []
    stack = data if isinstance(data, list) else [data]
    for d in stack:
        if not isinstance(d, dict):
            continue
        t = d.get('@type')
        if t == 'BreadcrumbList' or (isinstance(t, list) and 'BreadcrumbList' in t):
            found.append(d)
        if '@graph' in d:
            found.extend(walk_crumbs(d['@graph']))
    return found

def desired(slug, l1, l1_label, page_name, page_url):
    def item(name, url):
        return {"@type": "ListItem", "position": 0, "name": name, "item": {"@id": url, "name": name}}
    els = [
        item('トップ', 'https://nekopoke.jp/'),
    ]
    if l1 and l1_label:
        els.append(item(l1_label, 'https://nekopoke.jp/category/%s/' % l1))
    els.append(item(page_name, page_url))
    for i, e in enumerate(els, 1):
        e['position'] = i
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": els}

def dumps(d):
    return json.dumps(d, ensure_ascii=False, separators=(',', ':'))

def h1_text(src):
    m = re.search(r'<h1[^>]*>(.*?)</h1>', src, re.S | re.I)
    if not m: return ''
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', m.group(1))).strip()

def title_text(src):
    m = re.search(r'<title>([^<]*)</title>', src, re.I)
    return m.group(1).strip() if m else ''

def canonical(src, slug):
    m = re.search(r'<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"', src, re.I) or re.search(r'<link\b[^>]*href="([^"]+)"[^>]*rel="canonical"', src, re.I)
    if m: return m.group(1)
    return 'https://nekopoke.jp/' + quote(slug, safe='') + '/'

def existing_last_name(src):
    for m in SCRIPT_RE.finditer(src):
        try: data = parse_ld(m.group(1))
        except Exception: continue
        for c in walk_crumbs(data):
            els = c.get('itemListElement') or []
            if not els: continue
            last = els[-1]
            if not isinstance(last, dict): continue
            name = last.get('name')
            item = last.get('item')
            if not name and isinstance(item, dict): name = item.get('name')
            if name and str(name).strip(): return str(name).strip()
    return ''

def page_name(src, slug):
    return existing_last_name(src) or h1_text(src) or title_text(src) or slug

def equal(a, b):
    return json.dumps(a, sort_keys=True, ensure_ascii=False) == json.dumps(b, sort_keys=True, ensure_ascii=False)

def apply_one(src, slug, l1, l1_label):
    want = desired(slug, l1, l1_label, page_name(src, slug), canonical(src, slug))
    block = '<script type="application/ld+json">' + dumps(want) + '</script>'
    hits = []
    for m in SCRIPT_RE.finditer(src):
        try: data = parse_ld(m.group(1))
        except Exception: continue
        crumbs = walk_crumbs(data)
        if crumbs:
            hits.append((m, crumbs, data))
    if not hits:
        i = real_head_end(src)
        if i >= 0:
            return src[:i] + block + '\n' + src[i:], 'inserted'
        return src, 'nohead'
    # 単独の BreadcrumbList スクリプトだけを置き換え。他の型と同居しているブロックは触らない
    replaced = 0
    already = 0
    out = src
    for m, crumbs, data in reversed(hits):
        if isinstance(data, dict) and data.get('@type') == 'BreadcrumbList' and '@graph' not in data:
            if equal(data, want):
                already += 1
                continue
            out = out[:m.start()] + block + out[m.end():]
            replaced += 1
        else:
            # 複合ブロック内は、このページでは想定外。スキップして報告
            return src, 'mixed_ld'
    if replaced:
        return out, 'replaced'
    if already and not replaced:
        return src, 'already'
    return src, 'skip'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', default='.')
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--only')
    a = ap.parse_args()
    R = Path(a.repo).resolve()
    cat = json.loads((R / 'app-category-index.json').read_text(encoding='utf-8'))['apps']
    slugs = {e['app_slug']: e for e in cat}
    if a.only:
        want = set(a.only.split(','))
        slugs = {k: v for k, v in slugs.items() if k in want}
    from collections import Counter
    st = Counter(); nchg = 0
    for slug, e in slugs.items():
        p = R / slug / 'index.html'
        if not p.is_file():
            st['nofile'] += 1; continue
        src0 = p.read_text(encoding='utf-8')
        pc = e.get('primary_category') or {}
        src, why = apply_one(src0, slug, pc.get('l1'), pc.get('l1_label'))
        st[why] += 1
        if src != src0:
            nchg += 1
            if a.apply: p.write_text(src, encoding='utf-8')
    print('apps', len(slugs), 'changed', nchg, dict(st))

if __name__ == '__main__':
    main()
