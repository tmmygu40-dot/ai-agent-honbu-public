# -*- coding: utf-8 -*-
"""title / meta description / og / twitter を安全に付け替える（標準ライブラリのみ）。"""
import re, html as H

def fw_len(s):
    n = 0.0
    for ch in s:
        o = ord(ch)
        n += 0.5 if o < 0x7F or 0xFF61 <= o <= 0xFF9F else 1.0
    return n

def _esc(s):
    return (s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;'))

def _find_metas(html, key):
    out = []
    for m in re.finditer(r'<meta\b[^>]*>', html, re.I):
        tag = m.group(0)
        if re.search(r'(?:name|property|itemprop)\s*=\s*["\']%s["\']' % re.escape(key), tag, re.I):
            out.append(m)
    return out

def get_title(html):
    m = re.search(r'<title>([^<]*)</title>', html, re.I)
    return m.group(1) if m else ''

def get_meta(html, key):
    ms = _find_metas(html, key)
    if not ms: return ''
    m = re.search(r'\bcontent\s*=\s*"([^"]*)"', ms[0].group(0), re.I) or re.search(r"\bcontent\s*=\s*'([^']*)'", ms[0].group(0), re.I)
    return H.unescape(m.group(1)) if m else ''

def set_title(html, value):
    if not re.search(r'<title>[^<]*</title>', html, re.I):
        html = re.sub(r'(<head[^>]*>)', r'\1\n  <title>%s</title>' % _esc(value).replace('&quot;','"'), html, count=1, flags=re.I)
        return html
    return re.sub(r'(<title>)[^<]*(</title>)', r'\1' + value.replace('\\', r'\\') + r'\2', html, count=1, flags=re.I)

def set_meta(html, key, value, attr='property' if False else 'name'):
    """key が og: / twitter: なら property か name を自動判定。既存があれば content だけ書き換え、なければ title の直後に挿入。"""
    if key.startswith('og:'): attr = 'property'
    elif key.startswith('twitter:'): attr = 'name'
    esc = _esc(value)
    found = _find_metas(html, key)
    if found:
        def repl_one(tag):
            def sub_dq(m): return m.group(1) + esc + m.group(2)
            def sub_sq(m): return m.group(1) + esc.replace("'", '&#39;') + m.group(2)
            if re.search(r'\bcontent\s*=\s*"', tag, re.I):
                return re.sub(r'(\bcontent\s*=\s*")[^"]*(")', sub_dq, tag, count=1, flags=re.I)
            if re.search(r"\bcontent\s*=\s*'", tag, re.I):
                return re.sub(r"(\bcontent\s*=\s*')[^']*(')", sub_sq, tag, count=1, flags=re.I)
            return re.sub(r'/?>$', ' content="%s">' % esc, tag, count=1)
        # 後ろから置換して位置を崩さない
        for m in reversed(found):
            html = html[:m.start()] + repl_one(m.group(0)) + html[m.end():]
        return html
    # 挿入
    line = '  <meta %s="%s" content="%s">\n' % (attr, key, esc)
    if re.search(r'</title>', html, re.I):
        return re.sub(r'(</title>)', r'\1\n' + line, html, count=1, flags=re.I)
    return re.sub(r'(<head[^>]*>)', r'\1\n' + line, html, count=1, flags=re.I)

def apply_head(html, title, description, also_twitter=True):
    html = set_title(html, title)
    html = set_meta(html, 'description', description, attr='name')
    html = set_meta(html, 'og:title', title)
    html = set_meta(html, 'og:description', description)
    if also_twitter or _find_metas(html, 'twitter:title') or _find_metas(html, 'twitter:description'):
        html = set_meta(html, 'twitter:title', title)
        html = set_meta(html, 'twitter:description', description)
    return html

def count_tags(html, key=None, title=False):
    if title: return len(re.findall(r'<title\b', html, re.I))
    return len(_find_metas(html, key))
