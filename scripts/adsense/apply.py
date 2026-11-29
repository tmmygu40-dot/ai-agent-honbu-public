#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""apply.py — AdSense対策(grok-fix-10)をページに当てる。何度実行しても同じ結果（べき等）。標準ライブラリのみ。

  python3 scripts/adsense/apply.py --steps noindex,ads,dup,gc,footer            # 全部
  python3 scripts/adsense/apply.py --steps noindex --dry-run                    # 変更件数だけ表示

steps
  noindex : data/noindex_apps.txt のアプリ＋入れ子の旧ページ(X/X/index.html) に <meta name="robots" content="noindex,follow"> を入れる
            （robots.txt は触らない。既に noindex 系のものはそのまま。"index, follow" のような明示 index は noindex,follow に置換）
  ads     : noindex のページすべてから AdSense 自動広告スクリプト(pagead2.googlesyndication.com の <script>)を外す
  dup     : data/keeper_links.json の loser ページに「より詳しい版はこちら」リンクを入れる（h1 の直後）
  gc      : GoatCounter が無いページに、サイト既存と同じ2行スニペットを </head> の直前へ入れる
  footer  : 全ページ共通フッター（運営者情報/お問い合わせ/プライバシーポリシー/利用規約/アプリ一覧）。<!-- np-footer:start/end --> で囲む
対象外: 転送スタブ(meta refresh)、google*.html、404.html（gc/footer）。index.html のフッターは別途(operator step)で置換。
"""
import argparse, html, json, re, subprocess, sys, urllib.parse
from pathlib import Path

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

ADS_RX = re.compile(r'[ \t]*<script\b[^>]*pagead2\.googlesyndication\.com[^>]*>\s*</script>[ \t]*\r?\n?', re.S)
ROBOTS_RX = re.compile(r'<meta\s+name=["\']robots["\'][^>]*>', re.I)
GC_TAG = ('<script data-goatcounter="https://tmmygu40.goatcounter.com/count"\n'
          '          async src="//gc.zgo.at/count.js"></script>\n')
FOOTER = ('<!-- np-footer:start -->\n'
          '<footer class="np-footer" style="max-width:720px;margin:2rem auto 1rem;padding:1rem 12px;border-top:1px solid rgba(128,128,128,.25);text-align:center;font-size:.82rem;line-height:2;opacity:.8;">'
          '<nav aria-label="サイト情報">'
          '<a href="/about.html" style="color:inherit;text-decoration:underline;margin:0 .5rem;">運営者情報</a>'
          '<a href="/contact.html" style="color:inherit;text-decoration:underline;margin:0 .5rem;">お問い合わせ</a>'
          '<a href="/privacy.html" style="color:inherit;text-decoration:underline;margin:0 .5rem;">プライバシーポリシー</a>'
          '<a href="/terms.html" style="color:inherit;text-decoration:underline;margin:0 .5rem;">利用規約</a>'
          '<a href="/tools.html" style="color:inherit;text-decoration:underline;margin:0 .5rem;">アプリ一覧</a>'
          '</nav></footer>\n<!-- np-footer:end -->\n')

def is_stub(t):
    return bool(re.search(r'http-equiv=["\']refresh["\']', t, re.I))

def has_noindex(t):
    return any('noindex' in m.group(0).lower() for m in ROBOTS_RX.finditer(t))

def set_noindex(t):
    tag = '<meta name="robots" content="noindex,follow">'
    m = ROBOTS_RX.search(t)
    if m:
        if 'noindex' in m.group(0).lower(): return t
        return t[:m.start()] + tag + t[m.end():]
    m = re.search(r'<meta\s+charset=[^>]*>', t, re.I) or re.search(r'<head[^>]*>', t, re.I)
    if not m: return t
    return t[:m.end()] + '\n' + tag + t[m.end():]

def title_of(t):
    m = re.search(r'<title>([^<]*)', t)
    s = html.unescape(m.group(1)).strip() if m else ''
    return re.sub(r'\s*[｜|\-–]\s*(ネコポケ|猫型ポケット).*$', '', s)

def add_dup_link(t, keeper_slug, keeper_title):
    if 'np-dup-link' in t: return t
    m = re.search(r'</h1>', t)
    if not m: return t
    href = '/' + urllib.parse.quote(keeper_slug) + '/'
    p = ('\n<p class="np-dup-link" style="margin:.5rem 0;font-size:.95rem;">より詳しい版はこちら：<a href="%s">%s</a></p>'
         % (href, html.escape(keeper_title)))
    return t[:m.end()] + p + t[m.end():]

def add_gc(t):
    if 'gc.zgo.at' in t or is_stub(t): return t
    i = real_head_end(t)
    if i < 0: return t
    return t[:i] + GC_TAG + t[i:]

def add_footer(t, links_ok=('about.html', 'contact.html', 'privacy.html', 'terms.html', 'tools.html')):
    if 'np-footer:start' in t or is_stub(t): return t
    i = t.rfind('</body>')
    if i < 0: return t
    m = re.findall(r'<footer.*?</footer>', t, re.S)
    if m and any(all(l in f for l in links_ok) for f in m): return t
    return t[:i] + FOOTER + t[i:]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', default='.'); ap.add_argument('--steps', default='noindex,ads,dup,gc,footer')
    ap.add_argument('--data', default='scripts/adsense/data'); ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args(); R = Path(a.repo).resolve(); D = R / a.data; steps = set(a.steps.split(','))
    files = [f for f in subprocess.check_output(['git', '-C', str(R), 'ls-files', '-z', '*.html'], encoding='utf-8').split('\0') if f]
    noidx = set(x for x in (D / 'noindex_apps.txt').read_text(encoding='utf-8').split('\n') if x)
    _exp = D / 'expired_apps.txt'
    if _exp.is_file():
        noidx |= set(x for x in _exp.read_text(encoding='utf-8').split('\n') if x and not x.startswith('#'))
    links = json.loads((D / 'keeper_links.json').read_text(encoding='utf-8'))
    ktitle = {}
    for k in set(links.values()):
        ktitle[k] = title_of((R / k / 'index.html').read_text(encoding='utf-8'))
    cnt = dict.fromkeys(['noindex', 'ads', 'dup', 'gc', 'footer', 'files_changed'], 0)
    for f in files:
        p = R / f; t0 = t = open(p, encoding='utf-8', newline='').read()
        parts = f.split('/')
        skip_static = f.startswith('google') or f == '404.html'
        nested = len(parts) == 3 and parts[0] == parts[1] and parts[2] == 'index.html'
        if 'noindex' in steps and not is_stub(t) and ((len(parts) == 2 and parts[1] == 'index.html' and parts[0] in noidx) or nested):
            t2 = set_noindex(t); cnt['noindex'] += t2 != t; t = t2
        if 'ads' in steps and has_noindex(t) and not is_stub(t):
            t2 = ADS_RX.sub('', t); cnt['ads'] += t2 != t; t = t2
        if 'dup' in steps and len(parts) == 2 and parts[1] == 'index.html' and parts[0] in links:
            t2 = add_dup_link(t, links[parts[0]], ktitle[links[parts[0]]]); cnt['dup'] += t2 != t; t = t2
        if 'gc' in steps and not skip_static:
            t2 = add_gc(t); cnt['gc'] += t2 != t; t = t2
        if 'footer' in steps and not skip_static and f != 'index.html':
            t2 = add_footer(t); cnt['footer'] += t2 != t; t = t2
        if t != t0:
            cnt['files_changed'] += 1
            if not a.dry_run: open(p, 'w', encoding='utf-8', newline='').write(t)
    print(('DRY ' if a.dry_run else '') + json.dumps(cnt, ensure_ascii=False))

if __name__ == '__main__': main()
