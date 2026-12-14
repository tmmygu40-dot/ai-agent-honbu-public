/* nk-fix35 ツール共通エンジン: 計算・記録・チェックリスト（データはこの端末のブラウザだけに保存） */
(function(){
  var S=window.NK35T; if(!S) return;
  var root=document.getElementById('nk35-tool'); if(!root) return;
  var KEY='nk35t:'+S.key;
  function ld(k,d){try{var v=JSON.parse(localStorage.getItem(KEY+':'+k)); return v==null?d:v;}catch(e){return d;}}
  function sv(k,v){try{localStorage.setItem(KEY+':'+k,JSON.stringify(v));}catch(e){}}
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function num(s){if(s==null) return NaN; s=String(s).replace(/[０-９．－]/g,function(c){return String.fromCharCode(c.charCodeAt(0)-0xFEE0);}).replace(/ー/g,'-').replace(/[,，\s円¥]/g,''); if(s==='') return NaN; var x=Number(s); return isFinite(x)?x:NaN;}
  window.NK35={
    yen:function(x){return isFinite(x)?Math.round(x).toLocaleString('ja-JP')+'円':'-';},
    f:function(x,d){if(!isFinite(x)) return '-'; d=d==null?1:d; return Number(x.toFixed(d)).toLocaleString('ja-JP',{maximumFractionDigits:d});},
    esc:esc
  };
  var fields=S.fields||[];
  function el(id){return document.getElementById('nk35-f-'+id);}
  function today(){var d=new Date();return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);}
  fields.forEach(function(f){var e=el(f.id); if(e&&f.type==='date'&&!e.value) e.value=today();});
  function read(){
    var v={},err=null;
    fields.forEach(function(f){
      var e=el(f.id); if(!e) return;
      var raw=e.type==='checkbox'?e.checked:e.value;
      if(f.type==='number'){
        var x=num(raw); v[f.id]=x;
        if(err) return;
        if(f.req&&!isFinite(x)) err='「'+f.label+'」に数字を入れてください。';
        else if(isFinite(x)&&f.min!=null&&x<f.min) err='「'+f.label+'」は'+f.min+'以上で入れてください。';
        else if(isFinite(x)&&f.max!=null&&x>f.max) err='「'+f.label+'」は'+f.max+'以下で入れてください。';
      } else {
        v[f.id]=typeof raw==='string'?raw.trim():raw;
        if(!err&&f.req&&(v[f.id]===''||v[f.id]==null)) err='「'+f.label+'」を入れてください。';
      }
    });
    return err?{__err:err}:v;
  }
  var out=document.getElementById('nk35-result');
  function render(r){
    if(!out) return;
    out.style.display='block';
    if(!r){out.className='nk35-result';out.innerHTML='';return;}
    if(r.error){out.className='nk35-result err';out.innerHTML='⚠ '+esc(r.error);return;}
    var h='';
    if(r.title) h+='<div style="font-weight:700">'+esc(r.title)+'</div>';
    if(r.main!=null) h+='<div class="nk35-main">'+esc(r.main)+'</div>';
    if(r.sub) h+='<div>'+esc(r.sub)+'</div>';
    if(r.rows&&r.rows.length) h+='<div class="nk35-scroll"><table class="nk35-table">'+r.rows.map(function(x){return '<tr><th>'+esc(x[0])+'</th><td>'+esc(x[1])+'</td></tr>';}).join('')+'</table></div>';
    if(r.table) h+='<div class="nk35-scroll"><table class="nk35-table"><tr>'+r.table.head.map(function(x){return '<th>'+esc(x)+'</th>';}).join('')+'</tr>'+r.table.rows.map(function(row){return '<tr>'+row.map(function(x){return '<td>'+esc(x)+'</td>';}).join('')+'</tr>';}).join('')+'</table></div>';
    if(r.notes&&r.notes.length) h+='<ul class="nk35-notes">'+r.notes.map(function(x){return '<li>'+esc(x)+'</li>';}).join('')+'</ul>';
    out.className='nk35-result '+(r.level||'');
    out.innerHTML=h;
  }
  function safe(fn,a,b){try{return fn(a,b);}catch(e){return {error:'計算できませんでした。入力を見直してください。'};}}
  function hist(){
    var box=document.getElementById('nk35-hist'); if(!box) return;
    var hs=ld('hist',[]);
    box.innerHTML=hs.length?'<b>最近の計算（この端末だけに保存・最大5件）</b><ul class="nk35-notes">'+hs.map(function(x){return '<li>'+esc(x.t)+'：'+esc(x.s)+'</li>';}).join('')+'</ul><button type="button" class="nk35-btn sub small" data-a="hclear">履歴を消す</button>':'';
  }
  function doCalc(){
    var v=read(); if(v.__err){render({error:v.__err});return;}
    var r=safe(S.calc,v); render(r);
    if(r&&!r.error&&r.main!=null&&S.hist!==false){
      var hs=ld('hist',[]); var d=new Date();
      hs.unshift({t:(d.getMonth()+1)+'/'+d.getDate()+' '+('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2),s:(r.histLabel||'')+String(r.main)});
      sv('hist',hs.slice(0,5)); hist();
    }
  }
  // 記録モード
  function list(){return ld('list',[]);}
  function drawList(){
    var box=document.getElementById('nk35-list'); if(!box) return;
    var L=list(), cols=S.cols||[];
    if(!L.length){box.innerHTML='<p style="color:#777;margin:.6rem 0">まだ記録がありません。上の欄に入れて「記録する」を押してください。</p>'; render(L.length||!S.summary?null:null); if(out) out.style.display='none'; return;}
    var rows=L.map(function(x,i){return {x:x,i:i};});
    if(S.sortKey) rows.sort(function(a,b){return String(b.x[S.sortKey]||'').localeCompare(String(a.x[S.sortKey]||''))||b.i-a.i;}); else rows.reverse();
    var q=(document.getElementById('nk35-search')||{}).value||'';
    if(q) rows=rows.filter(function(r){return JSON.stringify(r.x).indexOf(q)>=0;});
    box.innerHTML='<div class="nk35-scroll"><table class="nk35-table"><tr>'+cols.map(function(c){return '<th>'+esc(c[1])+'</th>';}).join('')+'<th></th></tr>'+
      rows.map(function(r){return '<tr>'+cols.map(function(c){var val=r.x[c[0]]; if(typeof val==='number'&&!isFinite(val)) val=''; return '<td>'+esc(val)+'</td>';}).join('')+'<td><button type="button" class="nk35-btn sub small" data-del="'+r.i+'">削除</button></td></tr>';}).join('')+'</table></div>'+
      '<div class="nk35-actions"><button type="button" class="nk35-btn sub small" data-a="csv">CSVで書き出す</button><button type="button" class="nk35-btn sub small" data-a="lclear">記録をすべて削除</button></div>';
    if(S.summary) render(safe(S.summary,L,loose()));
  }
  function add(){
    var v=read(); if(v.__err){render({error:v.__err});return;}
    if(S.check){var c=safe(S.check,v); if(c&&c.error){render(c);return;}}
    if(S.enrich) v=S.enrich(v)||v;
    var L=list(); L.push(v); sv('list',L);
    fields.forEach(function(f){var e=el(f.id); if(e&&f.keep!==true&&f.type!=='date'&&f.type!=='select') e.value='';});
    drawList();
  }
  function csv(){
    var L=list(),cols=S.cols||[];
    var t='\uFEFF'+cols.map(function(c){return c[1];}).join(',')+'\n'+L.map(function(x){return cols.map(function(c){var s=String(x[c[0]]==null?'':x[c[0]]);return '"'+s.replace(/"/g,'""')+'"';}).join(',');}).join('\n');
    var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([t],{type:'text/csv'})); a.download=(S.key||'data')+'.csv'; document.body.appendChild(a); a.click(); setTimeout(function(){document.body.removeChild(a);},100);
  }
  // チェックリスト
  function chk(){
    var st=ld('chk',{}), bs=root.querySelectorAll('[data-nk35-chk]'), n=0;
    for(var i=0;i<bs.length;i++){ if(st[bs[i].getAttribute('data-nk35-chk')]) {bs[i].checked=true;n++;} else bs[i].checked=false; }
    var p=bs.length?Math.round(n/bs.length*100):0;
    var bar=document.getElementById('nk35-chkbar'); if(bar) bar.style.width=p+'%';
    var tx=document.getElementById('nk35-chktxt'); if(tx) tx.textContent=n+' / '+bs.length+' 項目チェック済み（'+p+'%）';
  }
  root.addEventListener('change',function(e){var c=e.target.getAttribute&&e.target.getAttribute('data-nk35-chk'); if(c==null) return; var st=ld('chk',{}); if(e.target.checked) st[c]=1; else delete st[c]; sv('chk',st); chk();});
  function loose(){var v={};fields.forEach(function(f){var e=el(f.id); if(!e) return; v[f.id]=f.type==='number'?num(e.value):String(e.value).trim();}); return v;}
  root.addEventListener('input',function(e){
    if(e.target.id==='nk35-search'){drawList();return;}
    if(S.mode==='log'&&S.summary&&e.target.closest&&e.target.closest('.nk35-form')){var L=list(); if(L.length) render(safe(S.summary,L,loose()));}
  });
  root.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('button'); if(!b||!root.contains(b)) return;
    if(b.hasAttribute('data-preset')){var p=(S.presets||[])[+b.getAttribute('data-preset')]; if(p){Object.keys(p.v).forEach(function(k){var x=el(k); if(x) x.value=p.v[k];}); if(S.mode!=='log') doCalc();} return;}
    if(b.hasAttribute('data-del')){var L=list(); L.splice(+b.getAttribute('data-del'),1); sv('list',L); drawList(); return;}
    if(b.hasAttribute('data-np-clear')){ if(out) setTimeout(function(){out.style.display='none';},0); if(!window.npClearForm){root.querySelectorAll('.nk35-form input,.nk35-form select,.nk35-form textarea').forEach(function(x){if(x.tagName==='SELECT') x.selectedIndex=0; else x.value='';}); fields.forEach(function(f){var x=el(f.id); if(x&&f.type==='date') x.value=today();});} else setTimeout(function(){fields.forEach(function(f){var x=el(f.id); if(x&&f.type==='date'&&!x.value) x.value=today();});},10); return;}
    var a=b.getAttribute('data-a');
    if(a==='calc') doCalc();
    else if(a==='add') add();
    else if(a==='csv') csv();
    else if(a==='hclear'){sv('hist',[]);hist();}
    else if(a==='lclear'){if(confirm('記録をすべて削除しますか？（元に戻せません）')){sv('list',[]);drawList();}}
    else if(a==='uncheck'){if(confirm('チェックを全部外しますか？')){sv('chk',{});chk();}}
  });
  if(S.mode==='log') drawList();
  if(root.querySelector('[data-nk35-chk]')) chk();
  hist();
})();
