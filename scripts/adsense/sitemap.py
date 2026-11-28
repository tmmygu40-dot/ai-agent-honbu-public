#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""sitemap.py — sitemap.xml を「検索に出したいページだけ」で作り直す（べき等・標準ライブラリのみ）。

  python3 scripts/adsense/sitemap.py --base e72bde579 --today 2026-11-28 [--dry-run]

ルール
  - 今の sitemap.xml の並びを保ち、次のものを外す: noindex の(robots meta)ページ / index.html が無いページ / meta refresh の転送スタブ
  - app-category-index.json にあって公開(noindexでない)なのに載っていないアプリは末尾に足す（新しいアプリは既定で index）
  - ルートの固定ページ(/, tools, about, privacy, contact, terms)は必ず載せる
  - lastmod: --base から今までに中身が変わったページ(git diff)は --today、変わっていなければ従来の値のまま
  - robots.txt は触らない（Disallow を書かない。noindex は meta で行う）
"""
import argparse, json, re, subprocess, urllib.parse
from pathlib import Path

BASE = 'https://nekopoke.jp/'
ROOT_PAGES = [('', 'daily', '1.0'), ('tools.html', 'daily', '0.9'), ('about.html', 'monthly', '0.4'), ('privacy.html', 'monthly', '0.3'),
              ('contact.html', 'monthly', '0.3'), ('terms.html', 'monthly', '0.3')]

def path_of(loc):
    return urllib.parse.unquote(loc[len(BASE):])

def file_of(rel):
    return 'index.html' if rel == '' else (rel + 'index.html' if rel.endswith('/') else rel)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--repo', default='.'); ap.add_argument('--base', required=True)
    ap.add_argument('--today', required=True); ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args(); R = Path(a.repo).resolve()
    changed = set(x for x in subprocess.check_output(['git', '-C', str(R), 'diff', '--name-only', '-z', a.base], encoding='utf-8').split('\0') if x)
    sm = (R / 'sitemap.xml').read_text(encoding='utf-8')
    ent = re.findall(r'<url><loc>([^<]*)</loc><lastmod>([^<]*)</lastmod><changefreq>([^<]*)</changefreq><priority>([^<]*)</priority></url>', sm)
    seen = set(); out = []; dropped = 0
    def ok(rel):
        p = R / file_of(rel)
        if not p.is_file(): return False
        t = p.read_text(encoding='utf-8')
        if re.search(r'http-equiv=["\']refresh["\']', t, re.I): return False
        return not any('noindex' in m.group(0).lower() for m in re.finditer(r'<meta\s+name=["\']robots["\'][^>]*>', t, re.I))
    def add(loc, lm, cf, pr):
        rel = path_of(loc)
        if rel in seen: return
        seen.add(rel)
        if not ok(rel): return False
        out.append((loc, a.today if file_of(rel) in changed else lm, cf, pr)); return True
    for loc, lm, cf, pr in ent:
        if add(loc, lm, cf, pr) is False: dropped += 1
    for rel, cf, pr in ROOT_PAGES:
        add(BASE + urllib.parse.quote(rel), a.today, cf, pr)
    apps = json.loads((R / 'app-category-index.json').read_text(encoding='utf-8'))
    names = [x.get('app_slug') for x in (apps['apps'] if isinstance(apps, dict) else apps)]
    added = 0
    for n in names:
        if n and (n + '/') not in seen:
            if add(BASE + urllib.parse.quote(n) + '/', a.today, 'monthly', '0.6'): added += 1
    txt = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(
        '  <url><loc>%s</loc><lastmod>%s</lastmod><changefreq>%s</changefreq><priority>%s</priority></url>\n' % e for e in out) + '</urlset>\n'
    print('before', len(ent), 'after', len(out), 'dropped(noindex/missing)', dropped, 'added', added)
    if not a.dry_run: (R / 'sitemap.xml').write_text(txt, encoding='utf-8', newline='')

if __name__ == '__main__': main()
