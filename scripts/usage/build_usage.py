#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""build_usage.py — 猫ポケ工場「ツール先出し」＋「薄いアプリに使い方/FAQを足す」。標準ライブラリ + bs4/lxml。再実行しても同じ結果（冪等）。

    python3 scripts/usage/build_usage.py                  # ドライラン（件数だけ）
    python3 scripts/usage/build_usage.py --apply --report-dir OUT   # ページを書き換え、OUT にレポートを書く
    オプション: --only スラッグ,スラッグ  --no-reloc  --no-usage  --thin-csv content/thin_audit_current.csv

1) 説明文の移動（toolfirst.py）: h1とリード1文の下にツール、長い説明（使い方カード・こんな場面・このツールでできること等）はツールの下へ。文章は変えない。
2) 薄いアプリ: A=「使い方」見出し/カードが無い → 使い方3-4手順＋よくある質問2-3件、B=使い方はあるが内容が薄い(thin CSV の tier C か 固有文字<570（下位約25%）) → 入力と結果についてのQ&A 2-3件だけ。
   中身はそのページの入力欄・ボタン・結果欄・保存の有無から作る。事実が足りないページは書かずにスキップ一覧へ。
目印: <!-- np-toolfirst:start/end -->, <!-- np-usage:auto -->
"""
import argparse, csv, json, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import toolfirst as T
import usage_gen as U
from lxml import html as LH

THIN_UNIQUE = 570   # 固有文字数がこれ未満（公開アプリの下位約25%）は「薄い」とみなす
USAGE_RX = re.compile(r'使い方|使いかた|つかい方|ご利用方法|利用方法|how\s*to', re.I)

def has_usage(src):
    try: doc = LH.fromstring(src)
    except Exception: return True
    for e in doc.xpath('//*[self::h1 or self::h2 or self::h3 or self::h4 or self::summary or self::dt or self::strong or self::b or contains(@class,"title") or contains(@class,"heading")]'):
        if USAGE_RX.search(e.text_content()[:40]): return True
    return bool(doc.xpath('//*[contains(@class,"howto") or contains(@class,"usage") or contains(@class,"how-to")]'))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', default='.'); ap.add_argument('--apply', action='store_true')
    ap.add_argument('--report-dir'); ap.add_argument('--only'); ap.add_argument('--no-reloc', action='store_true'); ap.add_argument('--no-usage', action='store_true')
    ap.add_argument('--thin-csv', default='content/thin_audit_current.csv')
    ap.add_argument('--keymap', default=None, help='backup/keymap.json（保存ありのアプリ一覧。なければ保存については書かない）')
    a = ap.parse_args()
    R = Path(a.repo).resolve()
    cat = json.load(open(R / 'app-category-index.json', encoding='utf-8'))['apps']
    slugs = [e['app_slug'] for e in cat]
    if a.only: slugs = [s for s in slugs if s in set(a.only.split(','))]
    thin = {}
    tp = Path(a.thin_csv) if Path(a.thin_csv).is_absolute() else R / a.thin_csv
    if not tp.is_file(): tp = Path('/workspace/nekopoke-fixes/content/thin_audit_current.csv')
    if tp.is_file():
        for r in csv.DictReader(open(tp, encoding='utf-8-sig')): thin[r['app']] = r
    km = set()
    kp = Path(a.keymap) if a.keymap else R / 'assets/js/nekopoke-backup.js'
    # 保存ありの判定: ページに nekopoke-backup.js の読み込みがあるか
    rows = []
    for s in slugs:
        p = R / s / 'index.html'
        src0 = p.read_bytes().decode('utf-8')
        src = src0
        row = dict(app=s, reloc='', usage='', group='', bytes_before=len(src0.encode('utf-8')), note='')
        if not a.no_reloc:
            an = T.analyze(src, R / s)
            if 'skip' in an:
                row['reloc'] = an['skip']; row['note'] = ';'.join(an.get('notes', []))[:80]
            else:
                new = T.apply_plan(src, an)
                if T.dom_ok(src, new, 'np-toolfirst:start'): src = new; row['reloc'] = 'moved:%d' % len(an['plan'])
                else: row['reloc'] = 'skip:dom_mismatch'
        if not a.no_usage and 'np-usage:auto' in src:
            m_ = re.search(r'class="np-usage".*?</section>', src, re.S)
            row['usage'] = 'present:' + ('A' if m_ and '<ol' in m_.group(0) else 'B'); row['group'] = row['usage'][-1]
        if not a.no_usage and 'np-usage:auto' not in src:
            u = has_usage(src)
            t = thin.get(s)
            grp = 'A' if not u else ('B' if (t and (t['tier'] == 'C' or int(t['unique_chars'] or 9999) < THIN_UNIQUE)) else '')
            row['group'] = grp
            if grp:
                keymapped = 'nekopoke-backup.js' in src
                f = U.facts(src, keymapped)
                d = U.compose(s, f)
                if d is None: row['usage'] = 'skip:facts_insufficient'
                else:
                    pt = T.bottom_insert_point(src, R / s)
                    if pt is None: row['usage'] = 'skip:no_insert_point'
                    else:
                        ld = (grp == 'A') and ('FAQPage' not in src)
                        html_ = U.render(s, d, ld, faq_only=(grp == 'B'))
                        new = src[:pt] + html_ + src[pt:]
                        if T.dom_ok(src, new, 'np-usage:auto'): src = new; row['usage'] = 'added:' + grp
                        else: row['usage'] = 'skip:dom_mismatch'
        row['bytes_after'] = len(src.encode('utf-8'))
        if src != src0 and a.apply: p.write_bytes(src.encode('utf-8'))
        row['changed'] = int(src != src0)
        rows.append(row)
    n = len(rows)
    print('apps', n, 'changed', sum(r['changed'] for r in rows), 'moved', sum(1 for r in rows if r['reloc'].startswith('moved')),
          'usage added', sum(1 for r in rows if r['usage'].startswith('added')), 'usage skipped', sum(1 for r in rows if r['usage'].startswith('skip')))
    if a.report_dir:
        rd = Path(a.report_dir); rd.mkdir(parents=True, exist_ok=True)
        with open(rd / 'usage_changes.csv', 'w', encoding='utf-8-sig', newline='') as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    if not a.apply: print('(ドライラン)')

if __name__ == '__main__': main()
