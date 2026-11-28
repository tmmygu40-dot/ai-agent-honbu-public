/* nekopoke-backup.js — 猫ポケ工場 共通「💾 バックアップ」
 * 使い方: <script src="/assets/js/nekopoke-backup.js" data-nkp-keys='{"x":["完全一致キー"],"p":["前方一致キー_"]}' defer></script>
 * そのアプリ自身のキーだけを書き出し／読み込みします（他アプリ・解析・お気に入りのキーは対象外）。
 * 外部通信なし。localStorage のみ。 */
(function () {
  'use strict';
  var me = document.currentScript;
  if (!me || window.__nkpBackupLoaded) return;
  window.__nkpBackupLoaded = true;
  var cfg;
  try { cfg = JSON.parse(me.getAttribute('data-nkp-keys') || '{}'); } catch (e) { return; }
  var X = cfg.x || [], P = cfg.p || [];
  if (!X.length && !P.length) return;
  var store;
  try { store = window.localStorage; store.length; } catch (e) { return; }

  var DENY = /^(ai_honbu_favs|_ga|_gid|goatcounter|disable_goatcounter|__)/i;
  function allowed(k) {
    if (!k || DENY.test(k)) return false;
    if (X.indexOf(k) > -1) return true;
    for (var i = 0; i < P.length; i++) if (k.indexOf(P[i]) === 0) return true;
    return false;
  }
  function collect() {
    var o = {}, n = 0;
    for (var i = 0; i < store.length; i++) {
      var k = store.key(i);
      if (allowed(k)) { o[k] = store.getItem(k); n++; }
    }
    return { data: o, count: n };
  }
  var seg = '';
  try { seg = decodeURIComponent(location.pathname.split('/').filter(Boolean)[0] || ''); } catch (e) {}
  if (/\.html?$/i.test(seg)) seg = '';
  var h1 = document.querySelector('h1');
  var appName = ((h1 && h1.textContent) || document.title || seg || 'app').replace(/\s+/g, ' ').trim();
  var slug = seg || 'app';
  var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd() { var d = new Date(); return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); }
  function fileName() { return 'nekopoke-' + slug.replace(/[\\\/:*?"<>|\s]+/g, '').slice(0, 40) + '-' + ymd() + '.json'; }

  var css = '.nkp-bk{box-sizing:border-box;width:calc(100% - 2rem);max-width:600px;margin:1.5rem auto;padding:1rem;background:#fff;border:1px solid #e8ddd0;border-radius:12px;color:#333;font-size:.9rem;line-height:1.7;text-align:left}' +
    '.nkp-bk *{box-sizing:border-box}.nkp-bk h2{margin:0 0 .5rem;font-size:1.05rem;color:#333;border:0;padding:0}' +
    '.nkp-bk p{margin:.3rem 0}.nkp-bk ul{margin:.3rem 0 .6rem;padding-left:1.3rem}.nkp-bk li{margin:.1rem 0}' +
    '.nkp-row{display:flex;flex-wrap:wrap;gap:.5rem;margin:.7rem 0 .3rem}' +
    '.nkp-btn{flex:1 1 130px;min-height:44px;padding:.5rem .8rem;border-radius:8px;border:1px solid #e07b00;background:#fff;color:#b45f00;font-size:.95rem;font-weight:700;cursor:pointer;font-family:inherit;white-space:normal}' +
    '.nkp-btn.nkp-main{background:#e07b00;color:#fff}.nkp-btn:active{opacity:.8}' +
    '.nkp-msg{margin:.4rem 0 0;min-height:1.2em;font-size:.88rem;color:#2e6b3a;word-break:break-word}.nkp-msg.nkp-err{color:#c0392b}' +
    '.nkp-bk details{margin-top:.6rem;font-size:.85rem}.nkp-bk summary{cursor:pointer;color:#666;padding:.3rem 0;min-height:32px}' +
    '.nkp-bk textarea{display:block;width:100%;min-height:90px;margin:.4rem 0;padding:.5rem;border:1px solid #ccc;border-radius:8px;font-size:16px;font-family:monospace;resize:vertical}' +
    '.nkp-small{font-size:.8rem;color:#777}@media print{.nkp-bk{display:none!important}}';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

  var msg, area, fileIn;
  function say(t, err) { msg.textContent = t; msg.className = 'nkp-msg' + (err ? ' nkp-err' : ''); }

  function buildPayload() {
    var c = collect();
    return { n: c.count, json: JSON.stringify({ app: 'nekopoke-backup', version: 1, appSlug: slug, appName: appName, url: location.origin + location.pathname, exportedAt: new Date().toISOString(), storage: { local: c.data } }) };
  }
  function showText(json) {
    var d = document.getElementById('nkp-more'); if (d) d.open = true;
    area.value = json; area.focus(); try { area.select(); } catch (e) {}
  }
  function doExport() {
    var p;
    try { p = buildPayload(); } catch (e) { say('書き出しに失敗しました。', true); return; }
    if (!p.n) { say('まだ保存されたデータがありません。このアプリで記録してから書き出してください。', true); return; }
    var name = fileName(), blob, file;
    try { blob = new Blob([p.json], { type: 'application/json' }); } catch (e) { showText(p.json); say('ファイルを作れなかったので、下の文字をコピーして保管してください。', true); return; }
    if (isIOS) {
      try {
        file = new File([blob], name, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
          navigator.share({ files: [file], title: name }).then(function () { say('✅ 共有メニューから「ファイルに保存」などで保管してください。'); })
            .catch(function (e) { if (e && e.name === 'AbortError') { say('キャンセルしました。'); } else { showText(p.json); say('共有できなかったので、下の文字をコピーして、メモなどに貼って保管してください。', true); } });
          return;
        }
      } catch (e) {}
      showText(p.json);
      say('iPhoneではファイル保存が不安定なため、下の文字をぜんぶコピーして、メモアプリなどに貼って保管してください。（読み込むときは同じ欄に貼り付けます）', true);
      return;
    }
    try {
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
      say('✅ 「' + name + '」を書き出しました（' + p.n + '件のデータ）。ダウンロードフォルダを確認してください。');
    } catch (e) { showText(p.json); say('ダウンロードできなかったので、下の文字をコピーして保管してください。', true); }
  }

  function doImportText(text) {
    var o;
    text = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!text) { say('読み込むデータがありません。', true); return; }
    try { o = JSON.parse(text); } catch (e) { say('バックアップの形式が正しくありません（文字が途中で切れている可能性があります）。', true); return; }
    if (!o || o.app !== 'nekopoke-backup' || !o.storage || typeof o.storage.local !== 'object' || !o.storage.local) { say('猫ポケのバックアップファイルではないようです。', true); return; }
    if (o.appSlug !== slug) { say('このバックアップは別のアプリ（' + (o.appName || o.appSlug || '不明') + '）のものです。同じアプリで読み込んでください。', true); return; }
    var inc = {}, n = 0;
    Object.keys(o.storage.local).forEach(function (k) { var v = o.storage.local[k]; if (allowed(k) && typeof v === 'string') { inc[k] = v; n++; } });
    if (!n) { say('このアプリ用のデータが見つかりませんでした。', true); return; }
    var when = o.exportedAt ? String(o.exportedAt).slice(0, 10) : '日付不明';
    var cur = collect();
    if (!window.confirm('「' + (o.appName || slug) + '」のバックアップ（' + when + ' 保存・' + n + '件）を読み込みます。\n\n' + (cur.count ? 'いまこの端末にあるこのアプリのデータは、上書きされて元に戻せません。\n' : '') + 'よろしいですか？')) { say('キャンセルしました。'); return; }
    try {
      Object.keys(cur.data).forEach(function (k) { store.removeItem(k); });
      Object.keys(inc).forEach(function (k) { store.setItem(k, inc[k]); });
    } catch (e) {
      try { Object.keys(inc).forEach(function (k) { store.removeItem(k); }); Object.keys(cur.data).forEach(function (k) { store.setItem(k, cur.data[k]); }); } catch (e2) {}
      say('保存できませんでした（容量不足の可能性）。元のデータはそのままです。', true); return;
    }
    say('✅ 読み込みました。画面を更新します…');
    /* 一部のアプリは閉じる直前(beforeunload)に画面の中身を保存し直すため、読み込んだ値を pagehide/unload で書き戻してから再読み込みする */
    var reapply = function () { try { Object.keys(inc).forEach(function (k) { store.setItem(k, inc[k]); }); } catch (e) {} };
    window.addEventListener('pagehide', reapply); window.addEventListener('unload', reapply);
    setTimeout(function () { location.reload(); }, 400);
  }

  function build() {
    if (document.getElementById('nkp-backup')) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var sec = el('section', 'nkp-bk'); sec.id = 'nkp-backup'; sec.setAttribute('aria-label', 'バックアップ');
    sec.appendChild(el('h2', '', '💾 バックアップ'));
    sec.appendChild(el('p', '', 'このアプリの記録・設定は、いま使っているこの端末（スマホ・パソコン）のブラウザの中だけに保存されています。'));
    var ul = el('ul');
    ['iPhoneは、しばらく使わないと保存データを自動で消すことがあります。', '機種変更や、履歴・サイトデータの削除をすると、データは消えます。'].forEach(function (t) { ul.appendChild(el('li', '', t)); });
    sec.appendChild(ul);
    sec.appendChild(el('p', '', '大事な記録は、ときどき「書き出す」でファイルに残しておくと安心です。新しい端末や消えてしまったあとは、「読み込む」で元に戻せます。'));
    var row = el('div', 'nkp-row');
    var b1 = el('button', 'nkp-btn nkp-main', '📤 書き出す'); b1.type = 'button';
    var b2 = el('button', 'nkp-btn', '📥 読み込む'); b2.type = 'button';
    row.appendChild(b1); row.appendChild(b2); sec.appendChild(row);
    msg = el('p', 'nkp-msg'); msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite'); sec.appendChild(msg);
    fileIn = document.createElement('input'); fileIn.type = 'file'; fileIn.accept = '.json,application/json,text/plain'; fileIn.style.display = 'none'; sec.appendChild(fileIn);
    var det = document.createElement('details'); det.id = 'nkp-more';
    det.appendChild(el('summary', '', 'うまくいかないとき（文字でコピー・貼り付け）'));
    det.appendChild(el('p', 'nkp-small', '「文字で表示」→ぜんぶコピーしてメモなどに保管。戻すときは、ここに貼り付けて「貼り付けて読み込む」を押します。'));
    area = document.createElement('textarea'); area.id = 'nkp-text'; area.setAttribute('autocapitalize', 'off'); area.setAttribute('autocomplete', 'off'); area.setAttribute('spellcheck', 'false'); area.setAttribute('aria-label', 'バックアップの文字');
    det.appendChild(area);
    var row2 = el('div', 'nkp-row');
    var b3 = el('button', 'nkp-btn', '文字で表示'); b3.type = 'button';
    var b4 = el('button', 'nkp-btn', '貼り付けて読み込む'); b4.type = 'button';
    row2.appendChild(b3); row2.appendChild(b4); det.appendChild(row2); sec.appendChild(det);

    b1.addEventListener('click', doExport);
    b2.addEventListener('click', function () { fileIn.value = ''; fileIn.click(); });
    fileIn.addEventListener('change', function () {
      var f = fileIn.files && fileIn.files[0]; if (!f) return;
      if (f.size > 30 * 1024 * 1024) { say('ファイルが大きすぎます。', true); return; }
      var r = new FileReader(); r.onload = function () { doImportText(r.result); }; r.onerror = function () { say('ファイルを読めませんでした。', true); }; r.readAsText(f);
    });
    b3.addEventListener('click', function () { var p = buildPayload(); if (!p.n) { say('まだ保存されたデータがありません。', true); return; } showText(p.json); say('下の文字をぜんぶコピーして保管してください。'); });
    b4.addEventListener('click', function () { doImportText(area.value); });

    var anchor = document.querySelector('a.back-link');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor); else document.body.appendChild(sec);
    window.__nkpBackup = { collect: collect, importText: doImportText, slug: slug };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
