#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""title/meta の重複なし、JSON-LD がパースできる、ツール先出し/使い方が無傷、パンくずが name+item を持つ。"""
import json, re, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import meta as M
from fix_breadcrumbs import SCRIPT_RE, walk_crumbs, parse_ld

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

R = Path(sys.argv[1] if len(sys.argv)>1 else '.').resolve()
BASE = sys.argv[2] if len(sys.argv)>2 else 'aa08badf3'
apps = json.loads((R/'app-category-index.json').read_text(encoding='utf-8'))['apps']
rew = json.loads((Path(__file__).resolve().parent/'title_rewrites.json').read_text(encoding='utf-8'))
title_pages = set(rew['apps']) | {'(home)'}
fail = []

def git_show(path):
    return subprocess.check_output(['git','-C',str(R),'show',f'{BASE}:{path}'], text=True)

def body_of(src):
    i = real_head_end(src)
    return src[i+7:] if i>=0 else src

# homepage
home = (R/'index.html').read_text(encoding='utf-8')
old_home = git_show('index.html')
if M.count_tags(home, title=True) != 1: fail.append('home duplicate title')
if M.count_tags(home, 'description') != 1: fail.append('home duplicate description')
if M.get_title(home) != rew['home']['title']: fail.append('home title mismatch')
if M.get_meta(home,'description') != rew['home']['description']: fail.append('home desc mismatch')
if M.get_meta(home,'og:title') != rew['home']['title']: fail.append('home og:title')
if M.get_meta(home,'twitter:title') != rew['home']['title']: fail.append('home twitter:title')
if rew['home']['lead'] not in home: fail.append('home lead missing')
# visible except the lead line should stay
ob, nb = body_of(old_home), body_of(home)
old_lead='計算・診断・チェック・メモ作成まで、登録不要。暮らしと仕事の「ちょっと面倒」をブラウザだけでサッと片づけます。'
if ob.replace(old_lead, rew['home']['lead'], 1) != nb:
    fail.append('home body changed beyond lead')

# all apps
ld_ok = 0
for a in apps:
    slug = a['app_slug']
    p = R/slug/'index.html'
    src = p.read_text(encoding='utf-8')
    if M.count_tags(src, title=True) != 1: fail.append(f'{slug} dup title')
    nd = M.count_tags(src, 'description')
    if nd > 1: fail.append(f'{slug} dup description x{nd}')
    # json-ld
    crumbs = 0
    for m in SCRIPT_RE.finditer(src):
        try: data = parse_ld(m.group(1))
        except Exception as e:
            fail.append(f'{slug} jsonld {e}'); continue
        for c in walk_crumbs(data):
            crumbs += 1
            els = c.get('itemListElement') or []
            if len(els) < 2: fail.append(f'{slug} crumb short {len(els)}')
            for e in els:
                name = e.get('name')
                item = e.get('item')
                if isinstance(item, dict):
                    name = name or item.get('name')
                    iid = item.get('@id') or item.get('url')
                else:
                    iid = item
                if not name or not str(name).strip(): fail.append(f'{slug} missing name')
                if not iid: fail.append(f'{slug} missing item')
    if crumbs != 1: fail.append(f'{slug} crumb count {crumbs}')
    else: ld_ok += 1
    # tool-first / 使い方: body after head, minus breadcrumb script, must match base
    try: old = git_show(slug+'/index.html')
    except subprocess.CalledProcessError:
        fail.append(f'{slug} missing in base'); continue
    def strip_crumb(s):
        def repl(m):
            try: d=parse_ld(m.group(1))
            except Exception: return m.group(0)
            return '' if walk_crumbs(d) else m.group(0)
        return SCRIPT_RE.sub(repl, s)
    if strip_crumb(body_of(src)) != strip_crumb(body_of(old)):
        fail.append(f'{slug} body/tool changed')
    if slug in rew['apps']:
        if M.get_title(src) != rew['apps'][slug]['title']: fail.append(f'{slug} title not applied')
    else:
        if M.get_title(src) != M.get_title(old):
            fail.append(f'{slug} title unexpectedly changed')

print('apps', len(apps), 'crumb_ok', ld_ok, 'fails', len(fail))
for x in fail[:30]: print(' FAIL', x)
if fail: sys.exit(1)
print('OK')
