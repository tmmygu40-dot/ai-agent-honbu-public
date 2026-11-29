#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""build_related.py — 猫ポケ工場「こんなアプリも」関連リストの再生成（標準ライブラリのみ）

使い方（リポジトリのルートで）:
    python3 scripts/related/build_related.py            # ドライラン（集計とレポートだけ。ファイルは変更しない）
    python3 scripts/related/build_related.py --apply    # related-index/*.json と related-apps-data.json を更新

やること
  1. 公開アプリ = app-category-index.json に載り、<アプリ>/index.html があり、noindex でないもの
  2. 既存の related-index/NNN.json を読み、各アプリのリストを判定
       - 3本以上のアプリで丸ごと同じ「使い回しリスト」 → 作り直し（ゴミ扱い）
       - 3件未満 / 自分自身 / noindex・消えたアプリへのリンク / 別ジャンルへのリンク / 似ていない → 該当リンクだけ入れ替え
       - 手作業で作ったと思われるリスト（上記に当てはまらない）はそのまま残す
  3. 作り直し: 同じサブジャンル(l2)を優先 → 同じジャンル(l1)内でタイトル・説明文の文字2-gram(TF-IDF)の近いもの。
     中身のしっかりしたページを少し優遇。1アプリが多くのリストに入りすぎないよう被リンク上限を設ける。
  4. noindex のアプリは 絶対に リンク先にしない。
入力:  app-category-index.json / related-index/*.json / 各 <アプリ>/index.html の title・meta description
出力:  related-index/NNN.json （ウィジェットが実際に読むもの。各件は [フォルダ名, 表示名]。表示名＝ページの h1）, related-apps-data.json（参照用・あれば）,
       --report-dir にレポート類
関連ウィジェット(related-widget.js)の読み方は変えない（shard_of は UTF-16 の31進ハッシュ mod 128）。
"""
import argparse, collections, csv, html, json, math, os, re, sys, unicodedata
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

def shard_of(name):
    b = name.encode('utf-16-le'); h = 0
    for i in range(0, len(b), 2):
        h = (h * 31 + (b[i] | (b[i + 1] << 8))) & 0xFFFFFFFF
    return h % SHARDS

def norm(s):
    s = unicodedata.normalize('NFKC', s or '').lower()
    return re.sub(r'[\s　、。・！？!?,.\-_/()（）「」『』【】\[\]:：|｜]+', '', s)

def grams(s):
    return [s[i:i + 2] for i in range(len(s) - 1)]

def read_page(p):
    t = p.read_text(encoding='utf-8', errors='replace')
    e = real_head_end(t)
    head = t[:e] if e >= 0 else t[:8000]
    noindex = any(re.search(r'robots', m, re.I) and re.search(r'noindex', m, re.I) for m in re.findall(r'<meta\b[^>]*>', head, re.I))
    m = re.search(r'<meta\b[^>]*name=["\']description["\'][^>]*content=["\']([^"\']*)', head, re.I) or re.search(r'<meta\b[^>]*content=["\']([^"\']*)["\'][^>]*name=["\']description["\']', head, re.I)
    desc = html.unescape(m.group(1)) if m else ''
    body = re.sub(r'<(script|style)\b.*?</\1>', '', t, flags=re.S | re.I)
    body = re.sub(r'<[^>]+>', '', body)
    return noindex, desc, len(re.sub(r'\s+', '', body))

def fo(x):
    return x[0] if isinstance(x, list) else x

_NAME_CACHE = {}
def display_name(t):
    """関連アプリ欄に出す名前: ページの h1（先頭の絵文字と「｜」以降を除く）→ <title> → フォルダ名（grok-fix-16）"""
    if t in _NAME_CACHE: return _NAME_CACHE[t]
    n = ''
    p = R / t / 'index.html'
    if p.is_file():
        h = re.sub(r'<!--.*?-->', '', p.read_text(encoding='utf-8', errors='replace'), flags=re.S)
        m = re.search(r'<h1[^>]*>(.*?)</h1>', h, re.S)
        if m:
            n = html.unescape(re.sub(r'<[^>]+>', '', m.group(1))).strip()
            n = re.sub(r'^[^\w\u3040-\u30ff\u4e00-\u9fff（(「]+', '', n).strip()
            n = re.sub(r'\s+', ' ', re.split(r'\s*｜\s*', n)[0]).strip()
        if not n:
            m = re.search(r'<title>(.*?)</title>', h, re.S)
            if m: n = html.unescape(m.group(1)).split('｜')[0].split('|')[0].strip()
    _NAME_CACHE[t] = n or t
    return _NAME_CACHE[t]

def named(x):
    """related-index の1件を [フォルダ名, 表示名] に（表示名がフォルダ名と同じならフォルダ名の文字列のまま）"""
    t = fo(x); n = display_name(t)
    return [t, n] if n != t else t

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', default='.')
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--report-dir', default=None)
    ap.add_argument('--max-indeg', type=int, default=MAX_INDEG)
    a = ap.parse_args()
    global R
    R = Path(a.repo).resolve()
    cat = json.load(open(R / 'app-category-index.json', encoding='utf-8'))['apps']
    meta = {}
    for e in cat:
        s = e['app_slug']
        meta[s] = dict(title=(e.get('title') or '').strip(), l1=e['primary_category'].get('l1', ''), l2=e['primary_category'].get('l2', ''))
    # ---- 公開アプリの判定と特徴量 ----
    live = {}; info = {}; noidx = set()
    for s in meta:
        p = R / s / 'index.html'
        if not p.is_file(): continue
        ni, desc, tl = read_page(p)
        if ni: noidx.add(s); continue
        live[s] = True; info[s] = dict(desc=desc, tl=tl)
    print('catalog', len(meta), 'live indexable', len(live), 'noindex', len(noidx))
    # ---- TF-IDF (字2-gram) ----
    docs = {}
    for s in live:
        ttl = norm(meta[s]['title'] or s); sl = norm(s)
        for w in STOP_TITLE: ttl = ttl.replace(norm(w), ''); sl = sl.replace(norm(w), '')
        d = collections.Counter()
        for g in grams(sl): d[g] += 2.0
        for g in grams(ttl): d[g] += 1.0
        for g in grams(norm(BOILER.sub('', info[s]['desc']))): d[g] += 0.5
        docs[s] = d
    df = collections.Counter()
    for d in docs.values():
        for g in d: df[g] += 1
    N = len(docs)
    vec = {}
    for s, d in docs.items():
        v = {g: (1 + math.log(c)) * math.log(N / df[g]) for g, c in d.items() if df[g] <= N * 0.03}
        n = math.sqrt(sum(x * x for x in v.values())) or 1.0
        vec[s] = {g: x / n for g, x in v.items()}
    post = collections.defaultdict(list)   # gram -> [(slug, w)]  (全ジャンル。ジャンル違いは類似度が高いときだけ採用)
    for s, v in vec.items():
        for g, w in v.items(): post[g].append((s, w))
    by_l1 = collections.defaultdict(list); by_l2 = collections.defaultdict(list)
    for s in live:
        by_l1[meta[s]['l1']].append(s)
        if meta[s]['l2']: by_l2[(meta[s]['l1'], meta[s]['l2'])].append(s)
    def sims(s):
        out = collections.defaultdict(float)
        for g, w in vec[s].items():
            for t, w2 in post.get(g, ()):
                if t != s: out[t] += w * w2
        return out
    def quality(t): return min(1.0, info[t]['tl'] / 3500.0)
    # ---- 既存インデックス ----
    shards = {i: json.load(open(R / 'related-index' / f'{i:03d}.json', encoding='utf-8')) for i in range(SHARDS)}
    old = {}; where = {}
    for i, mp in shards.items():
        for k, v in mp.items(): old[k] = v; where[k] = i
    share = collections.Counter(json.dumps([fo(x) for x in v], ensure_ascii=False) for v in old.values())
    junk = lambda k: share[json.dumps([fo(x) for x in old[k]], ensure_ascii=False)] >= JUNK_SHARE
    PROTECT = {'ハンドキャリー物販計算機'}
    # ---- 判定: 残すリンクと作り直す対象 ----
    keep = {}; need = {}; reason = {}
    cache = {}
    for s in sorted(live):
        items = old.get(s, [])
        is_junk = s in old and junk(s)
        good = []
        simmap = None
        if s in old and not is_junk:
            for x in items:
                t = fo(x)
                if t == s or t not in live: continue
                if t in PROTECT or s in PROTECT: good.append(x); continue
                same2 = bool(meta[s]['l2']) and meta[t]['l2'] == meta[s]['l2'] and meta[t]['l1'] == meta[s]['l1']
                if simmap is None: simmap = sims(s)
                if same2 and (len(by_l2[(meta[s]['l1'], meta[s]['l2'])]) <= BIG_L2 or simmap.get(t, 0) >= SIM_KEEP): good.append(x); continue
                if simmap.get(t, 0) >= (SIM_KEEP if meta[t]['l1'] == meta[s]['l1'] else MIN_SIM_CROSS): good.append(x)
        seen = set(); g2 = []
        for x in good:
            if fo(x) not in seen: seen.add(fo(x)); g2.append(x)
        keep[s] = g2
        if s not in old: reason[s] = '未登録'
        elif is_junk: reason[s] = '使い回しリスト'
        elif len(g2) != len(items): reason[s] = '無関係/無効リンクを入れ替え' if len(items) >= 3 else '件数不足'
        elif len(g2) < N_MIN: reason[s] = '件数不足'
        if s in reason or len(g2) < N_MIN: need[s] = True; reason.setdefault(s, '件数不足')
    # ---- 被リンク数（残すものを先に数える）----
    indeg = collections.Counter()
    for s in live:
        if s not in need:
            for x in keep[s]: indeg[fo(x)] += 1
        else:
            for x in keep[s]: indeg[fo(x)] += 1
    def label(t):
        ti = meta[t]['title']
        return [t, ti] if ti and ti != t else t
    # ---- 候補を作り、少ない順に割り当て ----
    cands = {}
    for s in need:
        sm = sims(s); l1 = meta[s]['l1']; l2 = (l1, meta[s]['l2'])
        pool = set(sm) | set(by_l2.get(l2, []))
        sc = []
        for t in pool:
            if t == s: continue
            same1 = meta[t]['l1'] == l1
            if sm.get(t, 0.0) < (MIN_SIM if same1 else MIN_SIM_CROSS): continue
            v = sm.get(t, 0.0) + (0.15 if meta[s]['l2'] and meta[t]['l2'] == meta[s]['l2'] and same1 else 0.0) + (0.08 if same1 else 0.0)
            sc.append((v + 0.05 * quality(t), t, sm.get(t, 0.0)))
        sc.sort(key=lambda x: (-x[0], x[1]))
        cands[s] = sc
    order = sorted(need, key=lambda s: (len(cands[s]), s))
    result = {}; fallback_apps = []
    for s in order:
        cur = list(keep[s]); have = {fo(x) for x in cur}
        for cap in (a.max_indeg, a.max_indeg * 2, 10 ** 9):
            for v, t, sim in cands[s]:
                if len(cur) >= N_NEW: break
                if len(cur) >= N_MIN and sim < 0.08: continue   # 4件目は、はっきり似ているものだけ
                if t in have or indeg[t] >= cap: continue
                cur.append(label(t)); have.add(t); indeg[t] += 1
            if len(cur) >= N_NEW: break
        if len(cur) < N_MIN:   # 最終手段: 同サブジャンル→同ジャンルから品質の高い順に（キー名のハッシュで散らす）
            fallback_apps.append(s)
            pool = sorted(by_l1[meta[s]['l1']], key=lambda t: (not (meta[s]['l2'] and meta[t]['l2'] == meta[s]['l2']), -round(quality(t), 1), shard_of(s + t)))
            for t in pool:
                if len(cur) >= N_MIN: break
                if t != s and t not in have and indeg[t] < a.max_indeg * 2: cur.append(label(t)); have.add(t); indeg[t] += 1
        result[s] = cur
    # ---- 反映（indexなし・消えたリンクの除去も）----
    changed = []
    new_index = {i: dict(mp) for i, mp in shards.items()}
    for s, cur in result.items():
        new_index[shard_of(s)][s] = cur
        changed.append(s)
    # noindex/消えたアプリのリンクを他のリストから除去（非公開アプリ自身のリストも対象）
    dead_removed = 0
    for i, mp in new_index.items():
        for k, v in mp.items():
            if k in result: continue
            nv = [x for x in v if fo(x) in live and fo(x) != k]
            if len(nv) != len(v): mp[k] = nv; dead_removed += len(v) - len(nv)
    # ---- 検証 ----
    bad = collections.Counter(); sizes = collections.Counter(); junk_after = collections.Counter()
    for s in live:
        v = new_index[shard_of(s)].get(s)
        if v is None: bad['no_entry'] += 1; continue
        sizes[len(v)] += 1
        ts = [fo(x) for x in v]
        if s in ts: bad['self'] += 1
        if any(t not in live for t in ts): bad['dead_target'] += 1
        if len(set(ts)) != len(ts): bad['dup'] += 1
        junk_after[json.dumps(ts, ensure_ascii=False)] += 1
    indeg_after = collections.Counter(fo(x) for s in live for x in new_index[shard_of(s)].get(s, []))
    shared_after = sum(c for c in junk_after.values() if c >= JUNK_SHARE)
    summary = dict(live=len(live), noindex=len(noidx), lists_before_junk=sum(1 for s in live if s in old and junk(s)),
                   apps_in_shared_lists_before=sum(1 for s in live if s in old and junk(s)),
                   changed=len(changed), fallback_filled=len(fallback_apps), dead_links_removed_elsewhere=dead_removed, bad=dict(bad), size_dist=dict(sorted(sizes.items())),
                   apps_in_shared_lists_after=shared_after, max_indegree_after=max(indeg_after.values()) if indeg_after else 0,
                   top_indegree=[(k, v) for k, v in indeg_after.most_common(5)])
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    # ---- レポート ----
    if a.report_dir:
        rd = Path(a.report_dir); rd.mkdir(parents=True, exist_ok=True)
        with open(rd / 'related_changes.csv', 'w', encoding='utf-8-sig', newline='') as f:
            w = csv.writer(f); w.writerow(['app', 'genre_l1', 'genre_l2', 'reason', 'before', 'after'])
            for s in sorted(changed):
                w.writerow([s, meta[s]['l1'], meta[s]['l2'], reason.get(s, ''), ' | '.join(fo(x) for x in old.get(s, [])), ' | '.join(fo(x) for x in new_index[shard_of(s)][s])])
        json.dump(summary, open(rd / 'related_summary.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        json.dump({s: [fo(x) for x in new_index[shard_of(s)][s]] for s in sorted(live)}, open(rd / 'related_mapping.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        json.dump({s: new_index[shard_of(s)][s] for s in sorted(changed)}, open(rd / 'related_changed.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    if bad: print('!! 検証エラーあり', dict(bad)); 
    if not a.apply:
        print('(ドライラン。--apply で書き込み)'); return 1 if bad else 0
    for i, mp in new_index.items():
        mp = {k: [named(x) for x in v] for k, v in mp.items()}   # 表示名つきで書く（grok-fix-16）
        (R / 'related-index' / f'{i:03d}.json').write_text(json.dumps(mp, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    # related-apps-data.json（参照用）: 作り直したアプリの related_apps だけ更新
    rp = R / 'related-apps-data.json'
    if rp.is_file():
        d = json.load(open(rp, encoding='utf-8'))
        pos = {e['app_slug']: e for e in d['apps']}; n = 0
        for s in changed:
            e = pos.get(s)
            if not e: continue
            e['related_apps'] = [dict(app_slug=fo(x), title=(x[1] if isinstance(x, list) else fo(x)), url='https://nekopoke.jp/' + fo(x) + '/', risk='', reason='同サブジャンル・タイトル類似', score=0) for x in new_index[shard_of(s)][s]]
            e['related_count'] = len(e['related_apps']); n += 1
        rp.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding='utf-8')
        print('related-apps-data.json updated', n)
    return 1 if bad else 0

if __name__ == '__main__':
    sys.exit(main())
