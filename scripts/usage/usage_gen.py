# -*- coding: utf-8 -*-
"""usage_gen.py — そのアプリの実際の入力欄・ボタン・結果欄・保存の有無から「使い方」と「よくある質問」を作る（作り話はしない）。
事実が足りないアプリは None を返す（→ スキップ一覧へ）。"""
import re, hashlib, json, html as H
from bs4 import BeautifulSoup, NavigableString

EMOJI = re.compile('[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D\u2190-\u21FF\u25A0-\u25FF]+')
def clean(t):
    t = EMOJI.sub('', t or ''); return re.sub(r'\s+', ' ', t).strip().strip('：:').strip()
def label_clean(t):
    t = clean(t); t = re.sub(r'\s*[*＊※]+\s*$', '', t); t = re.split(r'\s*[：:]\s*', t)[0] if (re.search(r'[：:]\s*\S{0,6}$', t) and not re.search(r'[（(]', t)) else t; t = re.sub(r'\s*[（(](必須|任意)[）)]\s*$', '', t); return t.strip()
CALC = re.compile(r'計算|診断|判定|チェック|試算|見積|比較|算出|シミュレ|生成|作成|表示|確認|検索|抽選|出す|変換|分析|探す|決める|スタート|開始|引く|回す|占う|シャッフル')
SAMPLE = re.compile(r'サンプル|例を|入力例|デモ|試す')
COPY = re.compile(r'コピー')
CLEAR = re.compile(r'リセット|クリア|消去|やり直|全削除|すべて削除|全て削除|初期化|もう一度|最初から')
PRINT = re.compile(r'PDF|印刷|ダウンロード')
SAVE = re.compile(r'保存|記録する|追加')
SKIP_BTN = re.compile(r'お気に入り|シェア|share|ツイート|Tweet|LINE|フィードバック|不具合|改善')

def uniq(xs):
    seen = set(); out = []
    for x in xs:
        if x and x not in seen: seen.add(x); out.append(x)
    return out

def facts(src, keymapped=None):
    s = BeautifulSoup(src, 'lxml')
    js = '\n'.join(t.get_text() for t in s.find_all('script') if not t.get('src'))
    for t in s(['script', 'style', 'noscript', 'template']): t.decompose()
    for t in s.select('.np-mini-head,.np-usage,#nkp-backup,[class*=related],[id*=related],[class*=fav],[class*=share],#np-breadcrumb'): t.decompose()
    h1 = clean(s.h1.get_text(' ')) if s.h1 else ''
    title = clean(s.title.get_text()) if s.title else ''
    body = s.body or s
    fields = []; seen = set()
    for el in body.find_all(['input', 'select', 'textarea']):
        ty = (el.get('type') or 'text').lower() if el.name == 'input' else el.name
        if ty in ('hidden', 'button', 'submit', 'reset', 'file', 'image'): continue
        if el.find_parent(class_=re.compile(r'sample|btn-group|tabs?$')): continue
        lab = None
        if el.get('id'):
            l = body.find('label', attrs={'for': el['id']})
            if l: lab = l
        if lab is None:
            p = el.find_parent('label')
            if p: lab = p
        text = label_clean(lab.get_text(' ')) if lab else ''
        if lab is not None and ty in ('checkbox', 'radio') and not text:
            text = ''
        if not text:
            text = label_clean(el.get('aria-label') or '')
        if not text:   # 直前のテキスト（同じグループ内）
            prev = el.find_previous_sibling(['label', 'span', 'div', 'p', 'strong', 'h3', 'h4'])
            if prev is not None and len(prev.get_text()) <= 40 and not prev.find(['input', 'select', 'textarea', 'button']): text = label_clean(prev.get_text(' '))
        if not text and el.get('placeholder') and ty not in ('checkbox', 'radio'): text = label_clean(el.get('placeholder'))
        if not text or len(text) > 40: continue
        if ty == 'radio':
            name = el.get('name') or text
            key = ('r', name)
            if key in seen:
                for f in fields:
                    if f.get('rname') == name: f['opts'].append(text)
                continue
            seen.add(key)
            grp = el.find_parent(['fieldset', 'div'])
            gl = ''
            if grp is not None:
                lg = grp.find(['legend', 'label'], recursive=False)
                if lg is not None and not lg.find('input'): gl = label_clean(lg.get_text(' '))
            lbl = gl or text
            fields.append(dict(label=lbl, kind='radio', opts=[text], rname=name, ph='', q=bool(gl) and bool(re.match(r'^(Q\s*\d+|\d+[.．、問]|問\s*\d+)|[？?]$', gl))))
            continue
        if (text, ty) in seen: continue
        seen.add((text, ty))
        f = dict(label=text, kind={'select': 'select', 'textarea': 'text', 'checkbox': 'check', 'number': 'number', 'date': 'date', 'time': 'time', 'month': 'date', 'range': 'number', 'tel': 'number'}.get(ty, 'text'), ph=clean(el.get('placeholder') or ''), opts=[])
        if el.get('inputmode') in ('numeric', 'decimal'): f['kind'] = 'number'
        if el.name == 'select':
            f['opts'] = [clean(o.get_text()) for o in el.find_all('option') if o.get('value', 'x') != '' and clean(o.get_text()) and not re.match(r'^(選択|--|―|-|▼)', clean(o.get_text()))]
            f['opts'] = [o for o in f['opts'] if len(o) <= 22]
        f['q'] = f['kind'] == 'select' and bool(re.match(r'^(Q\s*\d+|\d+[.．、問]|問\s*\d+)|[？?]$', text))
        if f['kind'] == 'number':
            m = re.search(r'[（(]([^）)]{1,6})[）)]$', text)
            f['unit'] = m.group(1) if m else ''
        fields.append(f)
    btns = []
    for b in body.find_all(['button', 'input']):
        if b.name == 'input' and (b.get('type') or '') not in ('button', 'submit'): continue
        t = clean(b.get_text(' ') if b.name == 'button' else b.get('value'))
        if not t or len(t) > 30 or SKIP_BTN.search(t): continue
        in_sample = bool(b.find_parent(class_=re.compile(r'sample', re.I))) or bool(SAMPLE.search(t))
        kind = 'sample' if in_sample else 'copy' if COPY.search(t) else 'print' if PRINT.search(t) else 'clear' if CLEAR.search(t) else 'calc' if CALC.search(t) else 'add' if SAVE.search(t) else 'other'
        btns.append(dict(text=t, kind=kind))
    res = []
    for z in body.select('[id*=result i],[class*=result],[id*=output i],[class*=output],[id*=summary i],[class*=summary],[id*=kpi i],[id*=detail i]'):
        for e in z.select('[class*=label],[class*=title],th,h2,h3,dt'):
            t = clean(e.get_text(' '))
            if 1 < len(t) <= 20 and t not in res and not re.search(r'[—…:：]$|^\W+$|^[\d,.]+$', t) and not re.search(r'結果$', t) or (t in ('結果',) and False): res.append(t)
    res = [r for r in uniq(res) if not re.match(r'^(PDF|コピー|保存|リセット)', r)][:5]
    has_result = bool(body.select('[id*=result i],[class*=result],[id*=output i],[class*=output],[id*=answer i],[id*=display i],[class*=display]'))
    anyst = bool(re.search(r'localStorage|indexedDB|sessionStorage|document\.cookie', js))
    store = 'local' if keymapped else ('unknown' if anyst else '')
    live = bool(re.search(r"addEventListener\(\s*['\"](input|change)['\"]|oninput\s*=|onchange\s*=", js)) or bool(body.find(attrs={'oninput': True})) or bool(body.find(attrs={'onchange': True}))
    return dict(h1=h1, title=title, fields=fields, btns=btns, res=res, has_result=has_result, store=store, live=live)

def pick(slug, k, n):
    return int(hashlib.md5((slug + str(k)).encode('utf-8')).hexdigest(), 16) % n

def jp_list(xs, n=4):
    xs = xs[:n]; return '・'.join('「%s」' % x for x in xs)

def compose(slug, f):
    name = re.sub(r'^[^\w\u3040-\u30ff\u4e00-\u9fff]+', '', f['h1'] or f['title'])
    name = re.sub(r'[（(][^）)]*[）)]$', '', name).strip() or slug
    if len(name) > 28: name = slug
    fields = f['fields']; btns = f['btns']
    calc = [b for b in btns if b['kind'] == 'calc']
    adds = [b for b in btns if b['kind'] == 'add']
    main = (calc or adds or [None])[0]
    samples = [b for b in btns if b['kind'] == 'sample']
    copies = [b for b in btns if b['kind'] == 'copy']; prints = [b for b in btns if b['kind'] == 'print']; clears = [b for b in btns if b['kind'] == 'clear']
    inp = [x for x in fields if x['kind'] in ('number', 'text', 'date', 'time')]
    sel = [x for x in fields if x['kind'] in ('select', 'radio')]
    chk = [x for x in fields if x['kind'] == 'check']
    steps = []
    if inp:
        labs = '」「'.join(x['label'] for x in inp[:4])
        steps.append(['「%s」を入力します。', '「%s」を順に入力します。', '「%s」に値を入れます。'][pick(slug, 1, 3)] % labs)
    qf = [x for x in sel if x.get('q')]
    sel = [x for x in sel if not x.get('q')]
    if len(qf) >= 2:
        o = [y for y in qf[0]['opts'] if y][:3]
        steps.append('全%d問の質問に、あてはまる答えを選びます%s。' % (len(qf), ('（選択肢の例：' + '・'.join(o) + '）') if len(o) >= 2 else ''))
    if sel:
        x = sel[0]
        o = [y for y in x['opts'] if y][:3]
        extra = ('（' + '・'.join(o) + 'など）') if len(o) >= 2 else ''
        labs = '」「'.join(y['label'] for y in sel[:3])
        steps.append('「%s」を選びます%s。' % (labs, extra))
    if chk:
        steps.append('当てはまる項目（%s）にチェックを入れます。' % jp_list([x['label'] for x in chk], 3))
    if main:
        r = f['res']
        if main['kind'] == 'calc':
            tail = ('結果として%sなどが表示されます。' % jp_list(r, 3)) if r else ('結果が下の結果欄に表示されます。' if f['has_result'] else '')
            steps.append('「%s」を押します。%s' % (main['text'], tail))
        else:
            steps.append('「%s」を押すと、入力した内容が反映されます。' % main['text'])
    elif f['live'] and (fields) and f['has_result']:
        steps.append('入力や選択を変えると、結果欄の表示がその場で更新されます。')
    if not main and not (f['live'] and fields):
        pass
    if main and f['res'] and main['kind'] != 'calc': pass
    ex = []
    if samples: ex.append('サンプルボタン（%s）で入力例を試せます' % jp_list([b['text'] for b in samples], 2))
    if copies: ex.append('「%s」で結果をコピーできます' % copies[0]['text'])
    if prints: ex.append('「%s」で結果を保存・印刷できます' % prints[0]['text'])
    if clears: ex.append('「%s」で入力をやり直せます' % clears[0]['text'])
    if ex: steps.append('。'.join(ex[:3]) + '。')
    if f['store'] == 'local' and len(steps) < 4: steps.append('記録・設定はこの端末のブラウザに保存されます（画面下の「💾 バックアップ」で書き出せます）。')
    if len(steps) < 3: return None
    steps = steps[:4]
    # ---- FAQ ----
    qs = []
    cand = None
    for x in sel + inp:
        if x['kind'] == 'select' and len(x['opts']) >= 2: cand = x; break
    if cand is None:
        for x in inp:
            if x['kind'] == 'number' and re.search(r'\d', x['ph']): cand = x; break
    if cand is None and inp: cand = inp[0]
    if cand:
        lab = cand['label']
        if cand['kind'] == 'select':
            o = cand['opts'][:4]
            a = '%sなどから選びます。' % jp_list(o, 4)
        elif cand['kind'] == 'radio':
            a = '%sのいずれかを選びます。' % jp_list(cand['opts'], 4)
        elif cand['kind'] == 'number':
            ph = cand['ph']; m = re.search(r'[0-9０-９][0-9０-９,，.]*', ph)
            a = ('「%s」のような数字で入力します。' % m.group(0)) if m else '数字で入力します。'
            if cand.get('unit'): a = a[:-1] + '（単位は%s）。' % cand['unit']
        elif cand['kind'] == 'date': a = 'カレンダーなどから日付を選んで入力します。'
        elif cand['kind'] == 'time': a = '時刻を選んで入力します。'
        else:
            ph = re.sub(r'^(例|例えば)\s*[:：]?\s*', '', cand['ph'])
            if ph and (ph in cand['label'] or cand['label'] in ph): ph = ''
            a = ('入力例は「%s」です。' % ph) if ph and len(ph) <= 40 else 'ふだんの言葉で、そのまま入力します。'
        qs.append((['「%s」には何を入力しますか？', '「%s」はどう入れればいいですか？', '「%s」の入力のしかたを教えてください。'][pick(slug, 2, 3)] % lab, a))
    lab1 = (inp or sel or [{'label': ''}])[0]['label']
    if main and (f['res'] or f['has_result']) and main['kind'] == 'calc':
        if f['res']:
            where = '「%s」を押すと、結果欄に%sが表示されます。' % (main['text'], jp_list(f['res'], 3))
        else:
            where = ['「%s」を押すと、結果がこのページ内の結果欄に表示されます。', '「%s」を押したあと、ページの結果欄に結果が出ます。', '結果は「%s」を押すと、同じページの結果欄に表示されます。'][pick(slug, 8, 3)] % main['text']
            if lab1: where = '「%s」などを入力して' % lab1 + where
        qs.append((['結果はどこに表示されますか？', '「%s」を押したあと、結果はどこで見られますか？' % main['text'], '計算（判定）の結果はどこに出ますか？'][pick(slug, 3, 3)], where))
    elif samples:
        qs.append(('入力例はありますか？', '「%s」を押すと、入力例が自動で入ります。そのまま試したり、書き換えたりできます。' % samples[0]['text']))
    if len(qf) >= 2 and len(qs) < 3:
        qs.append(('質問は全部で何問ありますか？', '全%d問です。' % len(qf)))
    extra = []
    if f['store'] == 'local':
        extra.append((['入力した内容は保存されますか？', '次に開いたときも入力内容は残りますか？'][pick(slug, 4, 2)], ['はい。記録や設定はこの端末のブラウザ内に保存され、同じブラウザで開けば残っています。別の端末には引き継がれないので、画面下の「💾 バックアップ」で書き出しておくと安心です。', '残ります。データはこの端末のブラウザに保存されます（別の端末やブラウザには移りません）。引き継ぎたいときは、画面下の「💾 バックアップ」を使ってください。'][pick(slug, 5, 2)]))
    elif f['store'] == '' and fields:
        tail = ('「%s」を押したあとの結果も' % main['text']) if main and main['kind'] == 'calc' else '結果も'
        extra.append((['入力した内容は保存されますか？', '入力したデータは残りますか？'][pick(slug, 4, 2)], ['保存されません。ページを閉じたり更新したりすると、入力内容は消えます。', '残りません。このページには入力内容を保存する機能がなく、%s更新すると消えます。' % tail, 'ページを更新すると入力内容は消えます。必要な結果は、画面を見ながら控えておいてください。'][pick(slug, 6, 3)]))
    if clears: extra.append(('入力をやり直すにはどうしますか？', '「%s」を押すと、入力をやり直せます。' % clears[0]['text']))
    if copies: extra.append(('結果をコピーできますか？', '「%s」を押すと、結果をコピーできます。' % copies[0]['text']))
    if extra:
        k = pick(slug, 7, len(extra)); order = extra[k:] + extra[:k]
        for e in order:
            if len(qs) < 2: qs.append(e)
    if len(qs) < 2 and prints: qs.append(('結果を保存したり印刷したりできますか？', '「%s」を押すと、ブラウザの印刷画面から紙やPDFに保存できます。' % prints[0]['text']))
    if len(qs) < 2: return None
    return dict(name=name, steps=steps, qs=qs[:3])

def render(slug, d, jsonld=True, faq_only=False):
    e = H.escape
    qa = ''.join('<dt>Q. %s</dt><dd>A. %s</dd>' % (e(q), e(a)) for q, a in d['qs'])
    css = 'margin:1.2rem 0;padding:1rem 1.2rem;background:#fff;border:1px solid #e8ddd0;border-radius:12px;line-height:1.8;font-size:.92rem;color:#333'
    h2 = '<h2 style="font-size:1.05rem;margin:0 0 .4rem">%s</h2>'
    if faq_only:
        out = '<!-- np-usage:auto -->\n<section class="np-usage" style="%s">' % css + h2 % (e(d['name']) + 'の入力と結果のQ&amp;A') + '<dl style="margin:0">%s</dl></section>' % qa
    else:
        steps = ''.join('<li>%s</li>' % e(x) for x in d['steps'])
        out = ('<!-- np-usage:auto -->\n<section class="np-usage" style="%s">' % css + h2 % (e(d['name']) + 'の使い方') +
               '<ol style="margin:0 0 .9rem;padding-left:1.3rem">%s</ol>' % steps + h2 % 'よくある質問' + '<dl style="margin:0">%s</dl></section>' % qa)
    if jsonld:
        j = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in d['qs']]}
        out += '\n<script type="application/ld+json">' + json.dumps(j, ensure_ascii=False, separators=(',', ':')) + '</script>'
    return out + '\n'
