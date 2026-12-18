/* nk-share-bar: 全ページ共通のシェアボタン（fix-53）
   - assets/js/analytics.js から /lang-switcher.js と同じ方式で読み込まれる
   - 右下の小さな「共有」ボタン → Facebook / LINE / WhatsApp / URLコピー / 端末の共有メニュー
   - 文字ラベル（共有・URLをコピー など）は15言語翻訳でそのまま翻訳される。Facebook / LINE / WhatsApp は notranslate */
(function () {
  'use strict';
  if (window.__nkShareBar) return;
  window.__nkShareBar = true;

  var wrap, btn, menu, toast, toastTimer, open = false;

  function pageUrl() {
    // canonical があればそれを使う（二重エンコードを避けて1回だけエンコードされた形に揃える）。無ければ現在のURL
    var c = document.querySelector('link[rel="canonical"]');
    var raw = (c && c.getAttribute('href')) ? c.getAttribute('href') : location.href;
    try {
      var u = new URL(raw, location.href); u.hash = '';
      // canonical は %エンコード済みのことがあるので、いったん元の文字に戻す（あとで encodeURIComponent で1回だけエンコードする＝二重エンコード防止）
      try { return decodeURI(u.href); } catch (e2) { return u.href; }
    }
    catch (e) { return location.href.split('#')[0]; }
  }
  function pageTitle() {
    var h1 = document.querySelector('h1');
    var t = (h1 && h1.textContent.trim()) || document.title || '';
    t = t.replace(/\s+/g, ' ').trim();
    return t.length > 60 ? t.slice(0, 58) + '…' : t;
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e) {}
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  function copyText(text, cb) {
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { cb(true); }, function () { cb(fallbackCopy(text)); });
      return;
    }
    cb(fallbackCopy(text));
  }

  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('nk-sb-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('nk-sb-show'); }, 1800);
  }

  function nt(name) { return '<span class="notranslate" translate="no">' + name + '</span>'; }
  function item(cls, icon, html, tag) {
    var li = document.createElement('li');
    li.setAttribute('role', 'none');
    var el = document.createElement(tag);
    el.className = 'nk-sb-item ' + cls;
    el.setAttribute('role', 'menuitem');
    if (tag === 'a') { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
    else el.type = 'button';
    el.innerHTML = '<span class="nk-sb-ico notranslate" translate="no" aria-hidden="true">' + icon + '</span><span class="nk-sb-txt">' + html + '</span>';
    li.appendChild(el);
    return li;
  }

  function refreshLinks() {
    var url = pageUrl();
    var enc = encodeURIComponent(url);
    var title = pageTitle();
    var fb = menu.querySelector('.nk-sb-fb');
    var ln = menu.querySelector('.nk-sb-line');
    var wa = menu.querySelector('.nk-sb-wa');
    fb.href = 'https://www.facebook.com/sharer/sharer.php?u=' + enc;
    ln.href = 'https://social-plugins.line.me/lineit/share?url=' + enc;
    wa.href = 'https://api.whatsapp.com/send?text=' + encodeURIComponent((title ? title + '\n' : '') + url);
    menu.setAttribute('data-nk-url', url);
  }

  // 画面内に収める: 右下に置き、はみ出すときは内側へ寄せる（RTLでも物理的な右下に固定）
  function fit() {
    if (!wrap) return;
    var vw = document.documentElement.clientWidth || window.innerWidth;
    wrap.style.right = '';
    var r = btn.getBoundingClientRect();
    if (r.right > vw - 4) wrap.style.right = Math.max(4, 12 - (r.right - (vw - 4))) + 'px';
    if (r.left < 4) wrap.style.right = Math.max(4, vw - r.width - 4) + 'px';
    if (!menu || menu.hidden) return;
    menu.style.right = '0px';
    menu.style.left = 'auto';
    var m = menu.getBoundingClientRect();
    var shift = 0;
    if (m.left < 8) shift = 8 - m.left;            // 左にはみ出す → 右へ
    if (m.right + shift > vw - 8) shift = (vw - 8) - m.right; // 右にはみ出す → 左へ
    if (shift) menu.style.right = (-shift) + 'px';
    // 上に収まらない低い画面では下向きに開く
    menu.style.bottom = '';
    menu.style.top = '';
    if (menu.getBoundingClientRect().top < 4) { menu.style.bottom = 'auto'; menu.style.top = 'calc(100% + 8px)'; }
  }

  function openMenu() {
    refreshLinks();
    open = true;
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    fit();
    var first = menu.querySelector('.nk-sb-item');
    if (first) try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); }
  }
  function closeMenu(focusBtn) {
    if (!open) return;
    open = false;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (focusBtn) try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); }
  }


  // fix-58: スマホ幅（〜600px）での調整。PC は変更しない
  //  - 右下のボタンを丸いアイコンのみ（44px、文字なし、aria-label="共有"）にする（CSS）
  //  - スクロール中は半透明（opacity .35）にし、止まって約1秒で元に戻す
  //  - body の下に余白（ボタン高44px＋余裕）を足し、最下部までスクロールしたとき最後の内容が隠れないようにする
  var MOBILE_MQ = '(max-width:600px)';
  var scrollTimer = null;
  function isMobile() { try { return window.matchMedia(MOBILE_MQ).matches; } catch (e) { return window.innerWidth <= 600; } }
  function ensureBottomSpace() {
    if (!document.body) return;
    try {
      if (!isMobile()) {
        if (document.body.hasAttribute('data-nk-sb-pad')) {
          document.body.style.paddingBottom = '';
          document.body.removeAttribute('data-nk-sb-pad');
        }
        return;
      }
      if (document.body.hasAttribute('data-nk-sb-pad')) return;
      var pb = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
      if (pb < 76) {
        document.body.setAttribute('data-nk-sb-pad', String(pb));
        document.body.style.paddingBottom = '76px';
      }
    } catch (e) {}
  }
  function onScroll() {
    if (!wrap || !isMobile()) return;
    wrap.classList.add('nk-sb-scrolling');
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () { wrap.classList.remove('nk-sb-scrolling'); }, 1000);
  }

  function buildUI() {
    if (document.getElementById('nk-share-bar')) return;
    var css = document.createElement('style');
    css.id = 'nk-share-bar-css';
    css.textContent =
      '#nk-share-bar{position:fixed;right:calc(12px + env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2147482000;direction:ltr!important;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif;font-size:13px;line-height:1;text-align:left}' +
      '#nk-share-bar *{box-sizing:border-box}' +
      '#nk-share-btn{display:inline-flex;align-items:center;gap:5px;height:40px;padding:0 13px 0 11px;border-radius:999px;border:1.5px solid #f0a33a;background:rgba(255,255,255,.92);color:#3b2f25;font:inherit;font-weight:700;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.14);-webkit-tap-highlight-color:transparent;white-space:nowrap;opacity:.92}' +
      '#nk-share-btn:hover,#nk-share-btn[aria-expanded="true"]{opacity:1;background:#fff}' +
      '#nk-share-btn svg{width:17px;height:17px;display:block;stroke:#d97706}' +
      '#nk-share-btn:focus-visible,#nk-share-menu .nk-sb-item:focus-visible{outline:2px solid #2b7de9;outline-offset:2px}' +
      '#nk-share-menu{position:absolute;bottom:calc(100% + 8px);right:0;margin:0;padding:6px;list-style:none;width:max-content;min-width:200px;max-width:calc(100vw - 16px);max-height:calc(100vh - 90px);overflow-y:auto;background:#fff;border:1.5px solid #f0a33a;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.18);direction:ltr!important;text-align:left}' +
      '#nk-share-menu[hidden]{display:none}' +
      '#nk-share-menu li{margin:0;padding:0;list-style:none}' +
      '#nk-share-menu .nk-sb-item{display:flex;align-items:center;gap:9px;width:100%;min-height:42px;padding:8px 10px;border:0;border-radius:8px;background:transparent;color:#2f2a24;font:inherit;font-size:14px;cursor:pointer;text-align:left;text-decoration:none;white-space:nowrap}' +
      '#nk-share-menu .nk-sb-item:hover{background:#fff3df}' +
      '#nk-share-menu .nk-sb-ico{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;font-size:13px;font-weight:700;color:#fff;flex:none}' +
      '#nk-share-menu .nk-sb-fb .nk-sb-ico{background:#1877f2}' +
      '#nk-share-menu .nk-sb-line .nk-sb-ico{background:#06c755}' +
      '#nk-share-menu .nk-sb-wa .nk-sb-ico{background:#25d366}' +
      '#nk-share-menu .nk-sb-copy .nk-sb-ico,#nk-share-menu .nk-sb-native .nk-sb-ico{background:#f0a33a}' +
      '#nk-share-toast{position:fixed;left:50%;bottom:calc(72px + env(safe-area-inset-bottom,0px));transform:translateX(-50%) translateY(6px);max-width:calc(100vw - 32px);background:rgba(40,40,40,.92);color:#fff;padding:10px 18px;border-radius:20px;font:600 14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif;z-index:2147482100;box-shadow:0 2px 8px rgba(0,0,0,.25);pointer-events:none;opacity:0;transition:opacity .2s,transform .2s;direction:ltr}' +
      '#nk-share-toast.nk-sb-show{opacity:1;transform:translateX(-50%) translateY(0)}' +
      '@media (max-width:600px){#nk-share-btn{width:44px;height:44px;padding:0;justify-content:center;gap:0}#nk-share-btn svg{width:20px;height:20px}#nk-share-btn .nk-sb-label{position:absolute!important;width:1px!important;height:1px!important;margin:-1px!important;padding:0!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;white-space:nowrap!important;border:0!important}#nk-share-bar #nk-share-btn{transition:opacity .3s}#nk-share-bar.nk-sb-scrolling #nk-share-btn{opacity:.35;transition:opacity .15s}}' +
      '@media print{#nk-share-bar,#nk-share-toast{display:none!important}}';
    (document.head || document.documentElement).appendChild(css);

    wrap = document.createElement('div');
    wrap.id = 'nk-share-bar';

    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'nk-share-btn';
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'nk-share-menu');
    btn.setAttribute('aria-label', '共有');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg><span class="nk-sb-label">共有</span>';

    menu = document.createElement('ul');
    menu.id = 'nk-share-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', '共有');
    menu.hidden = true;
    menu.appendChild(item('nk-sb-fb', 'f', nt('Facebook') + 'でシェア', 'a'));
    menu.appendChild(item('nk-sb-line', 'L', nt('LINE') + 'で送る', 'a'));
    menu.appendChild(item('nk-sb-wa', 'W', nt('WhatsApp') + 'で送る', 'a'));
    menu.appendChild(item('nk-sb-copy', '🔗', 'URLをコピー', 'button'));
    var canNative = typeof navigator.share === 'function';
    if (canNative) menu.appendChild(item('nk-sb-native', '↗', '端末の共有メニューを開く', 'button'));

    btn.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (open) closeMenu(false); else openMenu();
    });
    menu.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('.nk-sb-item') : null;
      if (!t) return;
      if (t.classList.contains('nk-sb-copy')) {
        ev.preventDefault();
        var url = pageUrl();
        copyText(url, function (ok) { showToast(ok ? 'コピーしました！' : 'コピーできませんでした'); });
        closeMenu(false);
      } else if (t.classList.contains('nk-sb-native')) {
        ev.preventDefault();
        var data = { title: pageTitle() || document.title, url: pageUrl() };
        closeMenu(false);
        try {
          var p = navigator.share(data);
          if (p && p.catch) p.catch(function () {});
        } catch (e) {
          copyText(data.url, function (ok) { showToast(ok ? 'コピーしました！' : 'コピーできませんでした'); });
        }
      } else {
        // Facebook / LINE / WhatsApp: 新しいタブで開く（リンクの既定動作）
        setTimeout(function () { closeMenu(false); }, 0);
      }
    });
    document.addEventListener('click', function (ev) { if (open && !wrap.contains(ev.target)) closeMenu(false); });
    document.addEventListener('keydown', function (ev) {
      if (!open) return;
      if (ev.key === 'Escape') { closeMenu(true); return; }
      var step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
      if (step) {
        var items = Array.prototype.slice.call(menu.querySelectorAll('.nk-sb-item'));
        var i = items.indexOf(document.activeElement);
        ev.preventDefault();
        items[(i + step + items.length) % items.length].focus();
      }
    });

    wrap.appendChild(menu);
    wrap.appendChild(btn);
    toast = document.createElement('div');
    toast.id = 'nk-share-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(wrap);
    document.body.appendChild(toast);
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', fit);
    // fix-58
    ensureBottomSpace();
    window.addEventListener('resize', ensureBottomSpace);
    window.addEventListener('load', ensureBottomSpace);
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  function start() {
    if (!document.body) { document.addEventListener('DOMContentLoaded', start); return; }
    try { buildUI(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
