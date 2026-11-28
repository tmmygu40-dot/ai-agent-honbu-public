#!/usr/bin/env python3
"""grok-fix-13: 共通「💾 バックアップ」部品の読み込みタグと、それを案内する文章を全アプリから外す（冪等・localStorageの保存/復元は触らない）。"""
import os,re,sys,json
R=sys.argv[1] if len(sys.argv)>1 else '.'
TAG=re.compile(r'<script src="/assets/js/nekopoke-backup\.js"[^>]*></script>\n?')
REPL=[
 ('この端末のブラウザに保存されます（画面下の「💾 バックアップ」で書き出せます）。','この端末のブラウザに自動で保存されます。'),
 ('別の端末には引き継がれないので、画面下の「💾 バックアップ」で書き出しておくと安心です。','別の端末には引き継がれません。'),
 ('引き継ぎたいときは、画面下の「💾 バックアップ」を使ってください。',''),
]
changed=[];tags=0;txt=0
for d in sorted(os.listdir(R)):
    p=os.path.join(R,d,'index.html')
    if not os.path.isfile(p): continue
    b=open(p,'rb').read(); t=b.decode('utf-8')
    o=t
    t,n=TAG.subn('',t); tags+=n
    for a,c in REPL:
        k=t.count(a)
        if k: t=t.replace(a,c); txt+=k
    if t!=o:
        open(p,'wb').write(t.encode('utf-8')); changed.append(d)
print('pages',len(changed),'tags',tags,'text replacements',txt)
