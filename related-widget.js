(function(){
  function getCurrentAppName(){
    var p;
    /* nk-revive41: フォルダ名に「%」を含むページ（例: 業務委託源泉10.21%早見アプリ）で URI malformed にならないよう保護 */
    try { p = decodeURIComponent(window.location.pathname); } catch (e) { p = window.location.pathname; }
    var m = p.match(/\/([^\/]+)\/(?:index\.html)?$/);
    return m ? m[1] : '';
  }

  function bigrams(s){
    var out = {};
    for(var i=0; i<s.length-1; i++) out[s.substr(i, 2)] = true;
    return out;
  }

  function score(a, b){
    var ag = bigrams(a), bg = bigrams(b), n = 0;
    for(var k in ag){ if(bg[k]) n++; }
    return n;
  }

  function pickEmoji(name){
    // 上から順に評価 (具体的なカテゴリ → 汎用)
    var rules = [
      { e: '🩺', kw: ['健康','体調','血圧','体重','ダイエット','カロリー','栄養','睡眠','運動','病気','医療','診察','予防接種'] },
      { e: '🎒', kw: ['防災','災害','地震','備蓄','避難','停電','非常','ハザード'] },
      { e: '💰', kw: ['保険','年金','資産','投資','貯蓄','税','確定申告','所得','給与','損益','利益','利率','ローン','預金','為替','収入','報酬','資金','補助金'] },
      { e: '✉️', kw: ['メール','文例','文書','テンプレ','送付','案内','通知','宛名','返信','お詫び','挨拶','文章','案内文'] },
      { e: '⚖️', kw: ['クレーム','苦情','相談','法律','契約','相続','トラブル','労基','違反','コンプライアンス','就業規則','通知書'] },
      { e: '🏠', kw: ['家計','食費','生活費','買い物','節約','暮らし','引越','賃貸','住宅','光熱','家賃'] },
      { e: '📋', kw: ['業務','勤怠','有給','シフト','経費','在庫','売上','顧客','営業','報告','議事録','受注','発注','管理','作業','稟議','立替','精算','見積','請求'] },
      { e: '🔍', kw: ['診断','チェック','判定','クイズ','確認','検査','計算','チェッカー','シミュレーター','比較','逆引き'] }
    ];
    for(var i=0; i<rules.length; i++){
      var r = rules[i];
      for(var j=0; j<r.kw.length; j++){
        if(name.indexOf(r.kw[j]) !== -1) return r.e;
      }
    }
    return '🔗';
  }

  // ---- 小分けインデックス (related-index/NNN.json) 方式 ----
  // 以前は全アプリページが 1.5MB のトップページ(index.html)を毎回取得していた。
  // 今は該当アプリが入った小さな JSON (約14KB/分割・128分割) を1本だけ取得する。
  // 生成: build_related_index.py (related-apps-data.json から)。未登録アプリは従来方式にフォールバック。
  var SHARDS = 128;
  var scriptEl = document.currentScript;
  var BASE = (function(){
    try { return new URL('./', scriptEl && scriptEl.src ? scriptEl.src : document.baseURI).href; }
    catch(e){ return '../'; }
  })();

  // 共通: 全角数字/カンマの入力正規化スクリプトを読み込む (失敗しても無視)
  if(!window.__nekoInputNormalizeLoaded){
    try {
      var nz = document.createElement('script');
      nz.src = BASE + 'input-normalize.js';
      nz.async = true;
      nz.onerror = function(){};
      document.head.appendChild(nz);
    } catch(e){}
  }

  // 共通: ありえない数字ガード (nk-fix32-num-sanitize)
  if(!window.__nekoNumSanitizeLoaded){
    try {
      var ns = document.createElement('script');
      ns.src = BASE + 'neko-num-sanitize.js';
      ns.async = true;
      ns.onerror = function(){};
      document.head.appendChild(ns);
    } catch(e){}
  }

  function shardOf(name){   // build_related_index.py の shard_of() と同一 (UTF-16コードユニットの31進ハッシュ)
    var h = 0;
    for(var i=0; i<name.length; i++) h = (Math.imul(h, 31) + name.charCodeAt(i)) >>> 0;
    return h % SHARDS;
  }

  function fetchIndexed(current){
    var id = ('00' + shardOf(current)).slice(-3);
    return fetch(BASE + 'related-index/' + id + '.json').then(function(r){
      if(!r.ok) throw new Error('shard');
      return r.json();
    }).then(function(map){
      var items = map[current];
      if(!items || !items.length) return null;
      return items.map(function(x){
        return Array.isArray(x) ? { folder: x[0], name: x[1] } : { folder: x, name: x };
      });
    });
  }

  // フォールバック (旧方式): トップページの一覧から文字の近いものを選ぶ。インデックス未登録の新規アプリ用
  function fetchAppList(){
    return fetch(BASE + 'index.html').then(function(r){ return r.text(); }).then(function(html){
      var apps = [], re = /<a[^>]+href="\.\/([^\/"?#]+)\/?"[^>]*>([^<]+)<\/a>/g, m;
      while((m = re.exec(html)) !== null){
        var folder;
        try { folder = decodeURIComponent(m[1]); } catch(e){ folder = m[1]; }
        if(/\.html$/i.test(folder) || folder === 'category') continue;
        var label = m[2].trim();
        apps.push({ folder: folder, name: label || folder });
      }
      return apps;
    });
  }

  function pickRelated(apps, currentName, n){
    return apps
      .filter(function(a){ return a.folder !== currentName; })
      .map(function(a){ return { app: a, s: score(currentName, a.name) }; })
      .filter(function(x){ return x.s > 0; })
      .sort(function(a, b){ return b.s - a.s; })
      .slice(0, n)
      .map(function(x){ return x.app; });
  }

  function render(items){
    if(document.getElementById('related-apps')) return; // 静的な関連アプリ欄があるページでは二重表示しない
    if(!items.length) return;
    var anchors = document.querySelectorAll('.back-link');
    var anchor = anchors[anchors.length - 1];
    if(!anchor) return;

    var box = document.createElement('div');
    box.className = 'no-print';
    box.id = 'related-widget';
    box.style.cssText = 'max-width:600px;margin:2rem auto 1rem;padding:1rem 1.2rem;background:#fff;border:1.5px solid #e8ddd0;border-radius:14px;box-shadow:0 2px 12px rgba(0,0,0,0.06);';

    var title = document.createElement('p');
    title.textContent = '🔗 こんなアプリも';
    title.style.cssText = 'font-size:0.78rem;font-weight:700;color:#888;letter-spacing:0.06em;margin-bottom:0.7rem;';
    box.appendChild(title);

    var list = document.createElement('div');
    list.style.cssText = 'display:flex;flex-direction:column;gap:0.4rem;';
    items.forEach(function(a){
      var link = document.createElement('a');
      link.href = BASE + encodeURIComponent(a.folder) + '/';
      link.textContent = pickEmoji(a.name) + ' ' + a.name;
      link.style.cssText = 'display:block;padding:0.6rem 0.8rem;font-size:0.92rem;color:#1c1917;background:#f5f0e8;border:1px solid #e8ddd0;border-radius:9px;text-decoration:none;';
      list.appendChild(link);
    });
    box.appendChild(list);

    anchor.parentNode.insertBefore(box, anchor);
  }

  // ---- パンくず (トップ › ジャンル › このアプリ) ----
  // 生成: genre-index/NNN.json (related-index と同じ分割ルール。値は大ジャンルのコード)
  var GENRES = {"car": "車・カーライフ", "diy": "DIY・リフォーム", "fun": "趣味・エンタメ", "health": "生活・健康", "local": "地域・おでかけ", "memo": "記録・メモ", "money": "お金・計算", "music": "音楽・イベント", "nature": "自然・栽培", "safety": "防災・生活防衛", "study": "学習・資格", "work": "仕事・実務"};
  function renderCrumb(current){
    if(document.getElementById('np-breadcrumb')) return;
    var id = ('00' + shardOf(current)).slice(-3);
    fetch(BASE + 'genre-index/' + id + '.json').then(function(r){
      if(!r.ok) throw new Error('genre');
      return r.json();
    }).then(function(map){
      var g = map[current];
      var h1 = document.querySelector('h1');
      if(!g || !GENRES[g] || !h1 || document.getElementById('np-breadcrumb')) return;
      var nav = document.createElement('nav');
      nav.id = 'np-breadcrumb';
      nav.className = 'no-print';
      nav.setAttribute('aria-label', 'パンくずリスト');
      nav.style.cssText = 'font-size:0.8rem;color:#999;margin:0 0 0.6rem;line-height:1.6;';
      var sep = function(){ var s = document.createElement('span'); s.textContent = ' \u203a '; return s; };
      var mk = function(href, label){
        var a = document.createElement('a'); a.href = href; a.textContent = label;
        a.style.cssText = 'color:#a06000;text-decoration:none;'; return a;
      };
      nav.appendChild(mk(BASE, 'トップ'));
      nav.appendChild(sep());
      nav.appendChild(mk(BASE + 'category/' + g + '/', GENRES[g]));
      nav.appendChild(sep());
      var cur = document.createElement('span');
      cur.textContent = h1.textContent.trim();
      nav.appendChild(cur);
      h1.parentNode.insertBefore(nav, h1);
    }).catch(function(){});
  }

  var current = getCurrentAppName();
  if(!current) return;
  renderCrumb(current);
  fetchIndexed(current).then(function(items){
    if(items) return items;
    return fetchAppList().then(function(apps){ return pickRelated(apps, current, 3); });
  }).then(function(items){
    render(items);
  }).catch(function(){
    // インデックス取得に失敗した場合も旧方式を試す
    fetchAppList().then(function(apps){ render(pickRelated(apps, current, 3)); }).catch(function(){});
  });
})();
