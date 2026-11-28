# -*- coding: utf-8 -*-
"""最小限のHTMLツリー（開始/終了の文字位置つき）。ページを再整形せずに「ブロックの移動・挿入」をするためのもの。標準ライブラリのみ。"""
from html.parser import HTMLParser
import re

VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'}
AUTOCLOSE = {'p': {'p'}, 'li': {'li'}, 'dt': {'dt', 'dd'}, 'dd': {'dt', 'dd'}, 'option': {'option'}, 'tr': {'tr'}, 'td': {'td', 'th'}, 'th': {'td', 'th'}}

class Node:
    __slots__ = ('tag', 'attrs', 'start', 'open_end', 'close_start', 'end', 'children', 'parent', 'kind')
    def __init__(self, tag, attrs, start, open_end, parent, kind='el'):
        self.tag = tag; self.attrs = attrs; self.start = start; self.open_end = open_end
        self.close_start = None; self.end = None; self.children = []; self.parent = parent; self.kind = kind
    def cls(self):
        return (self.attrs.get('class') or '').split()
    def inner(self, src):
        return src[self.open_end:self.close_start if self.close_start is not None else self.end]
    def outer(self, src):
        return src[self.start:self.end]
    def iter(self):
        for c in self.children:
            yield c
            if c.kind == 'el':
                yield from c.iter()

class Tree(HTMLParser):
    def __init__(self, src):
        super().__init__(convert_charrefs=False)
        self.src = src
        self.lines = [0]
        for m in re.finditer('\n', src): self.lines.append(m.end())
        self.root = Node('#root', {}, 0, 0, None)
        self.stack = [self.root]
        self.feed(src); self.close()
        for n in self.stack[1:]:
            n.end = len(src)
        self.root.end = len(src)
    def off(self):
        l, c = self.getpos(); return self.lines[l - 1] + c
    def _close(self, node, close_start, end):
        node.close_start = close_start; node.end = end
    def handle_starttag(self, tag, attrs):
        st = self.off(); txt = self.get_starttag_text() or ''
        # 暗黙の閉じタグ
        if tag in AUTOCLOSE:
            for i in range(len(self.stack) - 1, 0, -1):
                n = self.stack[i]
                if n.tag in AUTOCLOSE[tag]:
                    for m in self.stack[i:]: m.end = st; m.close_start = st
                    del self.stack[i:]; break
                if n.tag in ('ul', 'ol', 'dl', 'table', 'select', 'div', 'section'): break
        node = Node(tag, {k: (v or '') for k, v in attrs}, st, st + len(txt), self.stack[-1])
        self.stack[-1].children.append(node)
        if tag in VOID or txt.rstrip().endswith('/>'):
            node.end = st + len(txt); node.close_start = node.end
        else:
            self.stack.append(node)
    def handle_startendtag(self, tag, attrs):
        st = self.off(); txt = self.get_starttag_text() or ''
        node = Node(tag, {k: (v or '') for k, v in attrs}, st, st + len(txt), self.stack[-1])
        node.end = st + len(txt); node.close_start = node.end
        self.stack[-1].children.append(node)
    def handle_endtag(self, tag):
        st = self.off()
        gt = self.src.find('>', st); end = gt + 1 if gt >= 0 else len(self.src)
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                for m in self.stack[i + 1:]: m.end = st; m.close_start = st
                self._close(self.stack[i], st, end)
                del self.stack[i:]
                return
    def handle_comment(self, data):
        st = self.off(); end = self.src.find('-->', st); end = end + 3 if end >= 0 else st
        n = Node('#comment', {}, st, end, self.stack[-1], 'comment'); n.end = end; n.close_start = end
        self.stack[-1].children.append(n)

def parse(src):
    return Tree(src).root
