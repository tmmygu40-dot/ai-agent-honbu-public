/* nk-fix35 クイズ共通エンジン: 1回10問・まだ出ていない問題から・解説・もう一度・まちがえた問題の復習 */
(function(){
  var C=window.NK35Q; if(!C) return;
  var root=document.getElementById('nk35-quiz'); if(!root) return;
  var KEY='nk35q:'+C.key, PER=C.per||10, items=C.items||[];
  function ld(k,d){try{var v=JSON.parse(localStorage.getItem(KEY+':'+k)); return v==null?d:v;}catch(e){return d;}}
  function sv(k,v){try{localStorage.setItem(KEY+':'+k,JSON.stringify(v));}catch(e){}}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function shuf(a){a=a.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t;}return a;}
  function wrongs(it){
    if(it.w&&it.w.length) return shuf(it.w).slice(0,(C.choices||4)-1);
    var pool=[],seen={}; seen[it.a]=1;
    var same=items.filter(function(x){return it.g!=null&&x.g===it.g;});
    var src=shuf(same.length>=4?same:items);
    for(var i=0;i<src.length&&pool.length<(C.choices||4)-1;i++){var a=src[i].a; if(!seen[a]){seen[a]=1;pool.push(a);}}
    if(pool.length<(C.choices||4)-1){src=shuf(items);for(i=0;i<src.length&&pool.length<(C.choices||4)-1;i++){a=src[i].a;if(!seen[a]){seen[a]=1;pool.push(a);}}}
    return pool;
  }
  var round=[],idx=0,score=0,log=[];
  function menu(){
    var seen=ld('seen',[]),miss=ld('miss',[]),best=ld('best',null);
    root.innerHTML='<div class="nk35-meta"><span>全'+items.length+'問・1回'+PER+'問</span><span>出題ずみ '+Math.min(seen.length,items.length)+' / '+items.length+'</span></div>'+
      '<p style="margin:.6rem 0">'+esc(C.intro||'ボタンを押すとスタート。まだ出ていない問題から順番に出します。')+'</p>'+
      (best!=null?'<p style="margin:.2rem 0;font-size:.9rem">これまでの最高: <b>'+best+' / '+PER+'</b></p>':'')+
      '<div class="nk35-actions"><button type="button" class="nk35-btn" data-a="start">▶ '+PER+'問スタート</button>'+
      (miss.length?'<button type="button" class="nk35-btn sub" data-a="miss">まちがえた問題を復習（'+miss.length+'問）</button>':'')+
      '<button type="button" class="nk35-btn sub small" data-a="reset">出題記録をリセット</button></div>';
  }
  function start(onlyMiss){
    var seen=ld('seen',[]),miss=ld('miss',[]),ids=items.map(function(_,i){return i;});
    var pick;
    if(onlyMiss){pick=shuf(miss.filter(function(i){return i<items.length;})).slice(0,PER);}
    else{
      var fresh=shuf(ids.filter(function(i){return seen.indexOf(i)<0;}));
      if(fresh.length<PER){seen=[];sv('seen',seen);fresh=fresh.concat(shuf(ids.filter(function(i){return fresh.indexOf(i)<0;})));}
      pick=fresh.slice(0,PER);
    }
    round=pick.map(function(i){var it=items[i];return {i:i,it:it,opts:shuf([it.a].concat(wrongs(it)))};});
    idx=0;score=0;log=[];show();
  }
  function show(){
    var r=round[idx];
    root.innerHTML='<div class="nk35-meta"><span>第'+(idx+1)+'問 / '+round.length+'</span><span>正解 '+score+'</span></div>'+
      '<div class="nk35-bar"><i style="width:'+(idx/round.length*100)+'%"></i></div>'+
      '<div class="nk35-q">'+esc(r.it.q)+'</div><div class="nk35-opts">'+
      r.opts.map(function(o,k){return '<button type="button" class="nk35-opt" data-k="'+k+'">'+esc(o)+'</button>';}).join('')+'</div><div id="nk35-fb"></div>';
  }
  function answer(k){
    var r=round[idx],ch=r.opts[k],ok=ch===r.it.a;
    var bs=root.querySelectorAll('.nk35-opt');
    for(var i=0;i<bs.length;i++){bs[i].disabled=true; if(r.opts[i]===r.it.a) bs[i].classList.add('right'); else if(i===k) bs[i].classList.add('wrong');}
    if(ok) score++;
    log.push({i:r.i,q:r.it.q,a:r.it.a,you:ch,ok:ok,ex:r.it.ex});
    var seen=ld('seen',[]); if(seen.indexOf(r.i)<0){seen.push(r.i);sv('seen',seen);}
    var miss=ld('miss',[]),p=miss.indexOf(r.i); if(ok&&p>=0) miss.splice(p,1); if(!ok&&p<0) miss.push(r.i); sv('miss',miss);
    document.getElementById('nk35-fb').innerHTML='<div class="nk35-fb"><b>'+(ok?'⭕ 正解！':'❌ ざんねん。正解は「'+esc(r.it.a)+'」')+'</b>'+(r.it.ex?'<br>'+esc(r.it.ex):'')+'</div>'+
      '<div class="nk35-actions"><button type="button" class="nk35-btn" data-a="next">'+(idx+1<round.length?'次の問題へ':'結果を見る')+'</button></div>';
  }
  function result(){
    var n=round.length,pct=Math.round(score/n*100),best=ld('best',null);
    if(best==null||score>best) sv('best',score);
    var msg=pct===100?'全問正解！すばらしい！':pct>=80?'よくできました！あと少しで満点。':pct>=50?'まずまず。解説を読んで、もう一度ためしてみよう。':'ここからが伸びどころ。まちがえた問題を復習しよう。';
    root.innerHTML='<div id="nk35-score" class="nk35-result ok"><div class="nk35-main">'+score+' / '+n+' 問正解（'+pct+'%）</div><div>'+msg+'</div></div>'+
      '<div class="nk35-scroll"><table class="nk35-table"><tr><th>問題</th><th>正解</th><th>あなた</th></tr>'+
      log.map(function(l){return '<tr><td>'+esc(l.q)+(l.ex?'<br><small>'+esc(l.ex)+'</small>':'')+'</td><td>'+esc(l.a)+'</td><td>'+(l.ok?'⭕':'❌ '+esc(l.you))+'</td></tr>';}).join('')+'</table></div>'+
      '<div class="nk35-actions"><button type="button" class="nk35-btn" data-a="start">🔄 もう一度（次の'+PER+'問）</button>'+
      (ld('miss',[]).length?'<button type="button" class="nk35-btn sub" data-a="miss">まちがえた問題を復習</button>':'')+
      '<button type="button" class="nk35-btn sub small" data-a="menu">メニューへ</button></div>';
  }
  root.addEventListener('click',function(e){
    var b=e.target.closest('button'); if(!b||!root.contains(b)) return;
    var a=b.getAttribute('data-a');
    if(b.hasAttribute('data-k')){answer(+b.getAttribute('data-k'));return;}
    if(a==='start') start(false); else if(a==='miss') start(true); else if(a==='menu') menu();
    else if(a==='next'){idx++; if(idx<round.length) show(); else result();}
    else if(a==='reset'){if(confirm('出題記録・まちがえた問題・最高点をリセットしますか？')){sv('seen',[]);sv('miss',[]);try{localStorage.removeItem(KEY+':best');}catch(x){} menu();}}
  });
  menu();
})();
