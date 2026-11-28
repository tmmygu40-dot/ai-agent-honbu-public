# -*- coding: utf-8 -*-
"""toolfirst.py — 「ツールを先に」: h1の下〜ツールの前にある長い説明ブロックを、ツールの下へ移す（標準ライブラリのみ・冪等）。

残すもの: パンくず / h1 / 1行リード（.subtitle、なければ lead-desc の最初の1文）
移すもの: .lead-desc の残り、使い方カード、こんな場面カード、desc系カード、「このツールでできること」(nekopoke-enrich) など
          ＝文章はそのまま・位置だけ変える。<head>（meta description / OGP / JSON-LD）は一切触らない。
動かさないもの: ツール本体（入力欄・ボタン・結果欄・サンプルボタン）、スクリプトから参照されているid/classを含むブロック
目印: <!-- np-toolfirst:start --> … <!-- np-toolfirst:end -->（あれば再実行しても何もしない）
"""
import re, os, html as H
from pathlib import Path
from htmltree import Tree

MARK = '<!-- np-toolfirst:start -->'
MARK_END = '<!-- np-toolfirst:end -->'
CONTROLS = {'input', 'select', 'textarea', 'canvas', 'button'}
EXPL_CLASSES = {'howto-card', 'usecase-card', 'desc4-card', 'desc4-block', 'desc4-section', 'desc-card', 'desc-section', 'explain-card', 'feature-card',
                'info-card', 'nekopoke-enrich', 'intro', 'about-card', 'description-card'}
BOTTOM_ANCHORS = {'np-usage', 'faq-card', 'desc4-card', 'desc4-block', 'disclaimer-card', 'source-note', 'back-link', 'np-law-note', 'law-note'}
# 説明ブロックの位置に依存しそうなJS（先頭の .card を拾う・コンテナの子を番号で拾う等）だけを除外する。
# 入力欄まわりの nextElementSibling / .children[ / li:nth-child などは、動かすブロックとは無関係なので除外しない。
RISKY_JS = re.compile(r'''querySelector(All)?\(\s*['"]\.card['"]\s*\)|querySelectorAll?\(\s*['"]\.card:|\.(card|howto-card|usecase-card|lead-desc)[\w\s>.\-]*:(nth|first|last)-|(container|wrapper|wrap|main|document\.body|body)\s*\.(children|firstElementChild|lastElementChild)|\.container\s*>\s*:(nth|first)''')

def lead_split(inner):
    """lead-desc の最初の1文と残りに分ける（タグを含む場合は分けない）"""
    if '<' in inner: return None
    t = inner.strip()
    m = re.match(r'(.+?[。！？!?])\s*(.+)$', t, re.S)
    return (m.group(1), m.group(2)) if m else None

def text_of(src, n):
    t = re.sub(r'<(script|style)\b.*?</\1>', '', n.outer(src), flags=re.S | re.I)
    return re.sub(r'\s+', '', H.unescape(re.sub(r'<[^>]+>', '', t)))

def script_texts(src, page_dir):
    out = [m.group(1) for m in re.finditer(r'<script\b[^>]*>(.*?)</script>', src, re.S | re.I) if m.group(1).strip()]
    for m in re.finditer(r'<script\b[^>]*\bsrc="([^"]+)"', src, re.I):
        u = m.group(1)
        if u.startswith(('http', '/', '..', '//')) : continue
        p = page_dir / u.split('?')[0]
        if p.is_file():
            try: out.append(p.read_text(encoding='utf-8', errors='replace'))
            except Exception: pass
    return '\n'.join(out)

def find_el(root, tag):
    for n in root.iter():
        if n.kind == 'el' and n.tag == tag: return n
    return None

def excluded(n):
    p = n
    while p is not None:
        a = p.attrs if p.kind == 'el' else {}
        s = (a.get('class') or '') + ' ' + (a.get('id') or '')
        if re.search(r'(^|[\s-])np-|fav|share', s) and p.tag != '#root': return True
        p = p.parent
    return False

def locate(src, page_dir):
    """ツール本体の位置を探す。戻り値: dict(skip=理由) または dict(c=コンテナ, kids, i0, i1, tool)"""
    root = Tree(src).root
    body = find_el(root, 'body')
    if body is None: return dict(skip='nobody')
    h1 = None
    for n in body.iter():
        if n.kind == 'el' and n.tag == 'h1': h1 = n; break
    if h1 is None: return dict(skip='noh1')
    first = None
    for n in body.iter():
        if n.kind != 'el' or n.start < h1.end or n.tag not in CONTROLS: continue
        if n.tag == 'input' and (n.attrs.get('type') or '').lower() == 'hidden': continue
        if excluded(n): continue
        first = n; break
    if first is None: return dict(skip='notool')
    anc = []
    p = h1.parent
    while p is not None: anc.append(p); p = p.parent
    c = first.parent
    while c is not None and c not in anc: c = c.parent
    if c is None: return dict(skip='noanc')
    if c.tag == '#root': return dict(skip='root')
    def branch(x):
        while x.parent is not c: x = x.parent
        return x
    hb = h1 if h1.parent is c else branch(h1)
    tb = branch(first) if first.parent is not c else first
    kids = [k for k in c.children if k.kind == 'el']
    if hb not in kids or tb not in kids: return dict(skip='branch')
    i0, i1 = kids.index(hb), kids.index(tb)
    if i0 > i1: return dict(skip='order')
    return dict(c=c, kids=kids, i0=i0, i1=i1, first=first)

def analyze(src, page_dir):
    """戻り値: dict(skip=理由) または dict(plan=[...], insert_at=オフセット, ...)"""
    if MARK in src: return dict(skip='already')
    L = locate(src, page_dir)
    if 'skip' in L: return L
    c, kids, i0, i1, first = L['c'], L['kids'], L['i0'], L['i1'], L['first']
    pre = kids[i0 + 1:i1]
    # h1 が見出し用ラッパー（.header-section 等）に入っていて、説明がそのラッパー内の h1 の後ろにある場合も対象にする
    inner_pre = []
    x = None
    for n in c.iter():
        if n.kind == 'el' and n.tag == 'h1' and n.start < first.start: x = n; break
    while x is not None and x.parent is not None and x.parent is not c:
        par = x.parent
        sib = [k for k in par.children if k.kind == 'el']
        inner_pre += [k for k in sib[sib.index(x) + 1:] if k.start < first.start and not any(y is first for y in k.iter())]
        x = par
    pre = inner_pre + pre
    js = script_texts(src, page_dir)
    risky = bool(RISKY_JS.search(js))
    has_subtitle = any('subtitle' in k.cls() for k in pre)
    moves = []; notes = []
    for k in pre:
        cls = set(k.cls())
        if k.tag in ('script', 'style', 'link', 'meta'): continue
        if 'subtitle' in cls or 'sub' in cls: continue
        ids = [x.attrs['id'] for x in [k] + list(k.iter()) if x.kind == 'el' and x.attrs.get('id')]
        refd = [i for i in ids if re.search(r'''['"#]''' + re.escape(i) + r'''['"\s\)\]\.,]''', js)]
        has_ctrl = any(x.kind == 'el' and x.tag in CONTROLS | {'a'} and (x.tag != 'a' or 'onclick' in x.attrs) for x in k.iter())
        kind = None
        if 'lead-desc' in cls and k.tag == 'p':
            kind = 'lead'
        elif cls & EXPL_CLASSES:
            kind = 'expl'
        elif k.tag in ('div', 'section') and 'card' in cls and not (cls - {'card'}):
            kind = 'card'
        elif k.tag in ('div', 'section') and 'card' in cls and cls & {'usecase-card', 'howto-card'}:
            kind = 'expl'
        if kind is None: notes.append('other:%s.%s' % (k.tag, ' '.join(sorted(cls))[:20])); continue
        if has_ctrl or refd:
            notes.append('tool-like:%s.%s' % (k.tag, ' '.join(sorted(cls))[:20])); continue
        if kind == 'card' and len(text_of(src, k)) < 40: notes.append('small-card'); continue
        if kind in ('expl', 'card') and re.search(r'''(getElementsByClassName|querySelector(All)?)\(\s*['"][^'"]*\.(%s)\b''' % '|'.join(re.escape(x) for x in cls if x != 'card') if (cls - {'card'}) else r'(?!x)x', js):
            notes.append('js-class-ref'); continue
        moves.append((kind, k))
    # lead-desc: subtitle があれば全部移す。なければ最初の1文を残し、残りを移す（長すぎる1文なら全部移す）
    plan = []
    for kind, k in moves:
        if kind == 'lead':
            inner = k.inner(src)
            if has_subtitle or 'id' in k.attrs:
                plan.append(('whole', k))
            else:
                sp = lead_split(inner)
                t = re.sub(r'\s+', '', H.unescape(re.sub(r'<[^>]+>', '', inner)))
                if sp is None:
                    if len(t) <= 70: continue   # 1文で短い → そのまま残す
                    plan.append(('whole', k))
                else:
                    if len(re.sub(r'\s+', '', sp[0])) <= 80: plan.append(('split', k, sp))
                    else: plan.append(('whole', k))
        else:
            plan.append(('whole', k))
    if not plan: return dict(skip='nothing_to_move', notes=notes)
    if risky: return dict(skip='risky_js', notes=notes)
    # 挿入位置: ツール以降で最初の「下部アンカー」兄弟の直前。なければ最後の back-link の直前、なければコンテナ末尾
    ins = None
    for k in kids[i1 + 1:]:
        if set(k.cls()) & BOTTOM_ANCHORS: ins = k.start; break
    if ins is None:
        bl = [k for k in kids if 'back-link' in k.cls()]
        ins = bl[-1].start if bl else (c.close_start if c.close_start is not None else None)
    if ins is None: return dict(skip='noinsert')
    # 移動範囲（直前の空白と、前後が enrich の start/end コメントならそれも含める）
    ranges = []
    for it in plan:
        k = it[1]
        s, e = k.start, k.end
        sib = k.parent.children
        j = sib.index(k)
        if j > 0 and sib[j - 1].kind == 'comment' and re.search(r'start', src[sib[j - 1].start:sib[j - 1].end]) and j + 1 < len(sib) and sib[j + 1].kind == 'comment' and re.search(r'end', src[sib[j + 1].start:sib[j + 1].end]):
            s = sib[j - 1].start; e = sib[j + 1].end
        ranges.append((it, s, e))
    if any(s >= ins for _, s, _ in ranges): return dict(skip='order2')
    return dict(plan=ranges, insert_at=ins, notes=notes, tool=(first.tag, first.attrs.get('id', '')))

def apply_plan(src, an):
    """src に plan を適用して新しいHTMLを返す"""
    pieces = []; cuts = []
    for it, s, e in an['plan']:
        kind = it[0]; k = it[1]
        block = src[s:e]
        if kind == 'whole':
            pieces.append(block); cuts.append((s, e))
        else:  # split: 最初の1文は残し、残りを移す
            first_s, rest = it[2]
            ks, ke = k.open_end, k.close_start
            tag_open = src[k.start:k.open_end]
            pieces.append(tag_open + rest.strip() + src[k.close_start:k.end])
            cuts.append((ks, ke, ' ' + first_s.strip()))   # 中身を最初の1文だけに
    # 末尾から編集
    out = src
    edits = []
    for (it, s, e), ct in zip(an['plan'], cuts):
        if len(ct) == 3:
            edits.append((ct[0], ct[1], ct[2]))
        else:
            ws = s
            while ws > 0 and out[ws - 1] in ' \t': ws -= 1
            if ws > 0 and out[ws - 1] == '\n': ws -= 1
            edits.append((ws, e, ''))
    ins_text = '\n' + MARK + '\n' + '\n'.join(pieces) + '\n' + MARK_END + '\n'
    edits.append((an['insert_at'], an['insert_at'], ins_text))
    for s, e, t in sorted(edits, key=lambda x: (x[0], x[1]), reverse=True):
        out = out[:s] + t + out[e:]
    return out


def bottom_insert_point(src, page_dir):
    """ツールの下（下部アンカーの直前）の挿入位置。見つからなければ None"""
    L = locate(src, page_dir)
    if 'skip' in L: return None
    c, kids, i1 = L['c'], L['kids'], L['i1']
    for k in kids[i1 + 1:]:
        if set(k.cls()) & BOTTOM_ANCHORS: return k.start
    bl = [k for k in kids if 'back-link' in k.cls()]
    if bl: return bl[-1].start
    return c.close_start


# ---- ブラウザ(=lxml)のDOMで見ても、移動先・挿入先が「ツールと同じコンテナ」であることの確認 ----
def _lxml():
    from lxml import html as LH, etree
    return LH, etree

def dom_container_path(src):
    """lxmlのDOMで、h1と最初の入力欄の共通の祖先（コンテナ）の位置パスを返す。見つからなければ None"""
    LH, etree = _lxml()
    try: doc = LH.fromstring(src)
    except Exception: return None
    body = doc.find('body')
    if body is None: return None
    h1 = body.find('.//h1')
    if h1 is None: return None
    seen_h1 = False; first = None
    for e in body.iter():
        if e is h1: seen_h1 = True; continue
        if not seen_h1 or not isinstance(e.tag, str) or e.tag not in CONTROLS: continue
        if e.tag == 'input' and (e.get('type') or '').lower() == 'hidden': continue
        bad = False
        for a in e.iterancestors():
            sc = (a.get('class') or '') + ' ' + (a.get('id') or '')
            if re.search(r'(^|[\s-])np-|fav|share', sc): bad = True; break
        if bad: continue
        first = e; break
    if first is None: return None
    anc = set(h1.iterancestors())
    c = first
    while c is not None and c not in anc: c = c.getparent()
    return c.getroottree().getpath(c) if c is not None else None

def dom_ok(before, after, mark):
    """after に入れた目印コメント(mark)の親が、before のコンテナと同じ位置か"""
    LH, etree = _lxml()
    p0 = dom_container_path(before)
    if not p0: return False
    try: d1 = LH.fromstring(after)
    except Exception: return False
    found = False
    for cm in d1.iter(etree.Comment):
        if mark in (cm.text or ''):
            found = True
            par = cm.getparent()
            if par is None or par.getroottree().getpath(par) != p0: return False
    return found
