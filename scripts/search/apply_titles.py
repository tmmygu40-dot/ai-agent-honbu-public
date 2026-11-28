#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""指定アプリとトップページの title / meta description / OGP（+twitter）を書き換える。再実行しても同じ結果。"""
import argparse, csv, json, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import meta as M

HERE = Path(__file__).resolve().parent
DEFAULT_DATA = HERE / 'title_rewrites.json'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', default='.')
    ap.add_argument('--data', default=str(DEFAULT_DATA))
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--gsc', default='')
    ap.add_argument('--csv-out', default='')
    a = ap.parse_args()
    R = Path(a.repo).resolve()
    data = json.loads(Path(a.data).read_text(encoding='utf-8'))
    gsc = {}
    if a.gsc and Path(a.gsc).is_file():
        for r in csv.DictReader(open(a.gsc, encoding='utf-8-sig')):
            gsc[r['key'].rstrip('/')] = r
    rows = []
    # home
    hp = R / 'index.html'
    src0 = hp.read_text(encoding='utf-8')
    src = M.apply_head(src0, data['home']['title'], data['home']['description'], also_twitter=True)
    lead = data['home'].get('lead')
    if lead:
        old = '計算・診断・チェック・メモ作成まで、登録不要。暮らしと仕事の「ちょっと面倒」をブラウザだけでサッと片づけます。'
        if old in src:
            src = src.replace(old, lead, 1)
        elif lead not in src:
            print('WARN: homepage lead not found; left unchanged', file=sys.stderr)
    rec = dict(page='/', before_title=M.get_title(src0), after_title=data['home']['title'],
               before_desc=M.get_meta(src0,'description'), after_desc=data['home']['description'],
               title_fw=round(M.fw_len(data['home']['title']),1), desc_fw=round(M.fw_len(data['home']['description']),1),
               changed=int(src!=src0))
    g = gsc.get('https://nekopoke.jp') or gsc.get('https://nekopoke.jp/')
    if g:
        rec.update(impressions=g['impressions'], clicks=g['clicks'], ctr=g.get('ctr_pct') or g['ctr'], position=g['position'])
    rows.append(rec)
    if src!=src0 and a.apply: hp.write_text(src, encoding='utf-8')
    # apps
    for slug, d in data['apps'].items():
        p = R / slug / 'index.html'
        src0 = p.read_text(encoding='utf-8')
        src = M.apply_head(src0, d['title'], d['description'], also_twitter=True)
        rec = dict(page='/'+slug+'/', before_title=M.get_title(src0), after_title=d['title'],
                   before_desc=M.get_meta(src0,'description'), after_desc=d['description'],
                   title_fw=round(M.fw_len(d['title']),1), desc_fw=round(M.fw_len(d['description']),1),
                   changed=int(src!=src0))
        g = gsc.get('https://nekopoke.jp/'+slug)
        if g:
            rec.update(impressions=g['impressions'], clicks=g['clicks'], ctr=g.get('ctr_pct') or g['ctr'], position=g['position'])
        rows.append(rec)
        if src!=src0 and a.apply: p.write_text(src, encoding='utf-8')
    print('pages', len(rows), 'changed', sum(r['changed'] for r in rows))
    if a.csv_out:
        fields = ['page','impressions','clicks','ctr','position','before_title','after_title','before_desc','after_desc','title_fw','desc_fw','changed']
        with open(a.csv_out, 'w', encoding='utf-8-sig', newline='') as f:
            w = csv.DictWriter(f, fieldnames=fields, extrasaction='ignore'); w.writeheader(); w.writerows(rows)

if __name__ == '__main__':
    main()
