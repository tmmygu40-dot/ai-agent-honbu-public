/* nk-lang-switcher: 全ページ共通の15言語切り替えボタン（fix-51 で6言語→15言語に拡張）
   （日本語 / English / 中文 / 한국어 / မြန်မာ / ไทย / Tiếng Việt / Bahasa Indonesia / नेपाली / Filipino / हिन्दी / Español / Português / Français / العربية）
   - assets/js/analytics.js から読み込まれる（利用規約 terms.html は直接読み込む）
   - 選んだ言語は googtrans Cookie と localStorage に保存し、別ページへ移動しても引き継ぐ
   - 日本語のときは Google 翻訳の外部スクリプトを読み込まない */
(function () {
  'use strict';
  if (window.__nkLangSwitcher) return;
  window.__nkLangSwitcher = true;

  var LANGS = [
    { code: 'ja', label: '日本語', short: '日本語' },
    { code: 'en', label: 'English', short: 'EN' },
    { code: 'zh-CN', label: '中文', short: '中文' },
    { code: 'ko', label: '한국어', short: '한국어' },
    { code: 'my', label: 'မြန်မာ', short: 'မြန်မာ' },
    { code: 'th', label: 'ไทย', short: 'ไทย' },
    { code: 'vi', label: 'Tiếng Việt', short: 'VI' },
    { code: 'id', label: 'Bahasa Indonesia', short: 'ID' },
    { code: 'ne', label: 'नेपाली', short: 'नेपाली' },
    { code: 'tl', label: 'Filipino', short: 'FIL' },
    { code: 'hi', label: 'हिन्दी', short: 'हिन्दी' },
    { code: 'es', label: 'Español', short: 'ES' },
    { code: 'pt', label: 'Português', short: 'PT' },
    { code: 'fr', label: 'Français', short: 'FR' },
    { code: 'ar', label: 'العربية', short: 'AR' }
  ];
  var CODES = LANGS.map(function (l) { return l.code; });
  var LS_KEY = 'nk_lang';
  var GT_SRC = 'https://translate.google.com/translate_a/element.js?cb=nkGoogleTranslateInit';

  function lsGet() { try { return localStorage.getItem(LS_KEY); } catch (e) { return null; } }
  function lsSet(v) { try { if (v) localStorage.setItem(LS_KEY, v); else localStorage.removeItem(LS_KEY); } catch (e) {} }

  function cookieGet() {
    var m = document.cookie.match(/(?:^|;\s*)googtrans=([^;]*)/);
    if (!m) return null;
    var parts = decodeURIComponent(m[1]).split('/');
    var t = parts[2] || '';
    return CODES.indexOf(t) >= 0 ? t : null;
  }
  function isProd() {
    var h = location.hostname;
    return h === 'nekopoke.jp' || h === 'www.nekopoke.jp';
  }
  // Cookie のドメイン候補: ドメイン指定なし・自分のホスト名・上位ドメイン（Google 翻訳が付けるドメインにも対応）
  function cookieDomains() {
    var h = location.hostname;
    var out = [null];
    if (h.indexOf('.') < 0) { out.push(h); return out; }
    if (/^[\d.]+$/.test(h)) {
      // IP アドレス（ローカル確認用）: Google 翻訳が付けることがある親ドメインも消す
      var ip = h.split('.');
      for (var j = 0; j < ip.length - 1; j++) { var q = ip.slice(j).join('.'); out.push(q); out.push('.' + q); }
      return out;
    }
    var parts = h.split('.');
    for (var i = 0; i < parts.length - 1; i++) {
      var d = parts.slice(i).join('.');
      out.push(d); out.push('.' + d);
    }
    return out;
  }
  function cookieWrite(value, expired) {
    var tail = ';path=/' + (expired ? ';expires=Thu, 01 Jan 1970 00:00:00 GMT' : ';max-age=31536000') + ';SameSite=Lax';
    if (!expired) {
      document.cookie = 'googtrans=' + value + tail;
      if (isProd()) document.cookie = 'googtrans=' + value + tail + ';domain=.nekopoke.jp';
      return;
    }
    cookieDomains().forEach(function (d) {
      document.cookie = 'googtrans=' + tail + (d ? ';domain=' + d : '');
    });
  }
  function cookieSet(lang) { cookieWrite('/ja/' + lang, false); }
  function cookieClear() { cookieWrite('', true); }

  // 今の言語を決める: localStorage → Cookie の順。どちらも無ければ日本語
  var saved = lsGet();
  if (saved && CODES.indexOf(saved) < 0) saved = null;
  var ck = cookieGet();
  var current;
  if (saved) current = saved;
  else if (ck) current = ck;
  else current = 'ja';
  if (current === 'ja') {
    if (ck) cookieClear();
    if (saved && saved !== 'ja') lsSet(null);
  } else {
    if (ck !== current) { cookieClear(); cookieSet(current); }
    if (saved !== current) lsSet(current);
  }

  function choose(lang) {
    if (lang === current) { closeMenu(); return; }
    if (lang === 'ja') { lsSet(null); cookieClear(); }
    else { lsSet(lang); cookieClear(); cookieSet(lang); }
    location.reload();
  }

  // ---- Google 翻訳（日本語以外のときだけ読み込む） ----
  function loadTranslate() {
    var st = document.createElement('style');
    st.id = 'nk-lang-gt-css';
    st.textContent =
      'iframe.goog-te-banner-frame, .goog-te-banner-frame, .skiptranslate iframe, #goog-gt-tt, .goog-te-balloon-frame, .goog-tooltip, .goog-tooltip:hover { display: none !important; }' +
      'body { top: 0 !important; position: static !important; }' +
      '.goog-text-highlight { background: none !important; box-shadow: none !important; }' +
      '#nk-lang-gt { display: none !important; }' +
      'font[style] { background: none !important; }';
    (document.head || document.documentElement).appendChild(st);
    var holder = document.createElement('div');
    holder.id = 'nk-lang-gt';
    holder.className = 'notranslate';
    holder.setAttribute('translate', 'no');
    document.body.appendChild(holder);
    window.nkGoogleTranslateInit = function () {
      try {
        new google.translate.TranslateElement({ pageLanguage: 'ja', includedLanguages: 'en,zh-CN,ko,my,th,vi,id,ne,tl,hi,es,pt,fr,ar', autoDisplay: false }, 'nk-lang-gt');
      } catch (e) {}
    };
    var tries = 0;
    function addScript() {
      tries++;
      var s = document.createElement('script');
      s.src = GT_SRC + (tries > 1 ? '&nkr=' + tries : '');
      s.async = true;
      s.onerror = function () { if (tries < 2) setTimeout(addScript, 1500); };
      document.head.appendChild(s);
    }
    addScript();
    // 翻訳が始まらないままのときは、翻訳メニューを一度だけ選び直して再実行する
    var checks = 0, reapplied = false;
    var timer = setInterval(function () {
      checks++;
      var done = /(^|\s)translated-(ltr|rtl)(\s|$)/.test(document.documentElement.className);
      if (done) { try { sessionStorage.removeItem('nk_lang_retry'); } catch (e) {} clearInterval(timer); return; }
      if (checks > 16) {
        clearInterval(timer);
        // それでも翻訳されないときは、1回だけページを読み直す
        try {
          if (sessionStorage.getItem('nk_lang_retry') !== current) {
            sessionStorage.setItem('nk_lang_retry', current);
            location.reload();
          }
        } catch (e) {}
        return;
      }
      var combo = document.querySelector('select.goog-te-combo');
      if (!reapplied && checks >= 6 && combo) {
        reapplied = true;
        try {
          combo.value = current;
          combo.dispatchEvent(new Event('change'));
        } catch (e) {}
      }
    }, 500);
  }

  // ---- ボタンとメニュー ----
  var btn, menu, wrap, open = false;
  function closeMenu() {
    if (!open) return;
    open = false;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  }
  // お気に入りボタンが大きく、翻訳ボタンが画面の右端から離れているページ（スマホ）では、
  // 2列メニューが左にはみ出すことがあるので、画面内（左右8px以上あける）に収まるよう横にずらす（fix-51）
  function fitMenu() {
    if (!menu || menu.hidden) return;
    menu.style.right = '0px';
    var m = 8;
    var r = menu.getBoundingClientRect();
    var shift = 0;
    if (r.left < m) shift = m - r.left;
    if (r.right + shift > window.innerWidth - m) shift = window.innerWidth - m - r.right;
    if (shift) menu.style.right = (-Math.round(shift)) + 'px';
  }

  function openMenu() {
    open = true;
    menu.hidden = false;
    fitMenu();
    btn.setAttribute('aria-expanded', 'true');
    var cur = menu.querySelector('[aria-checked="true"]') || menu.querySelector('button');
    if (cur) try { cur.focus({ preventScroll: true }); } catch (e) { cur.focus(); }
  }

  function buildUI() {
    if (document.getElementById('nk-lang-switcher')) return;
    var css = document.createElement('style');
    css.id = 'nk-lang-css';
    css.textContent =
      '#nk-lang-switcher{direction:ltr!important;position:fixed;top:calc(6px + env(safe-area-inset-top,0px));right:calc(6px + env(safe-area-inset-right,0px));z-index:2147483000;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif;font-size:13px;line-height:1;text-align:left;direction:ltr}' +
      '#nk-lang-switcher *{box-sizing:border-box}' +
      '#nk-lang-btn{display:inline-flex;align-items:center;gap:4px;height:32px;padding:0 10px;border-radius:999px;border:1.5px solid #f0a33a;background:rgba(255,255,255,.96);color:#3b2f25;font:inherit;font-weight:700;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.14);-webkit-tap-highlight-color:transparent;white-space:nowrap}' +
      '#nk-lang-btn:focus-visible,#nk-lang-menu button:focus-visible{outline:2px solid #2b7de9;outline-offset:2px}' +
      '#nk-lang-btn .nk-lang-caret{font-size:9px;opacity:.7}' +
      '#nk-lang-menu{position:absolute;top:36px;right:0;margin:0;padding:6px;list-style:none;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px;width:min(336px,calc(100vw - 16px));max-height:min(520px,calc(100vh - 56px));max-height:min(520px,calc(100dvh - 56px - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px)));overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background:#fff;border:1.5px solid #f0a33a;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.18);direction:ltr!important;text-align:left}' +
      '#nk-lang-menu[hidden]{display:none}' +
      '#nk-lang-menu li:first-child{grid-column:1 / -1}' +
      '#nk-lang-menu li{margin:0;padding:0;list-style:none}' +
      '#nk-lang-menu button{display:flex;align-items:center;justify-content:space-between;gap:4px;width:100%;min-height:40px;padding:6px 6px;border:0;border-radius:8px;background:transparent;color:#2f2a24;font:inherit;font-size:14px;cursor:pointer;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;direction:ltr}' +
      '#nk-lang-menu button[lang="ar"]{font-size:15px}' +
      '#nk-lang-menu button:hover{background:#fff3df}' +
      '#nk-lang-menu button[aria-checked="true"]{background:#ffe6bf;font-weight:700}' +
      '#nk-lang-menu button[aria-checked="true"]::after{content:"✓";color:#d97706}' +
      '@media (max-width:480px){#nk-lang-btn{height:30px;padding:0 9px;font-size:12px}}' +
      '@media print{#nk-lang-switcher{display:none!important}}';
    (document.head || document.documentElement).appendChild(css);

    wrap = document.createElement('div');
    wrap.id = 'nk-lang-switcher';
    wrap.className = 'notranslate';
    wrap.setAttribute('translate', 'no');

    var curLang = LANGS.filter(function (l) { return l.code === current; })[0] || LANGS[0];
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'nk-lang-btn';
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'nk-lang-menu');
    btn.setAttribute('aria-label', '言語を選ぶ / Language: ' + curLang.label);
    btn.innerHTML = '<span aria-hidden="true">🌐</span><span class="nk-lang-cur"></span><span class="nk-lang-caret" aria-hidden="true">▼</span>';
    btn.querySelector('.nk-lang-cur').textContent = curLang.short;

    menu = document.createElement('ul');
    menu.id = 'nk-lang-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', '言語 / Language');
    menu.hidden = true;
    LANGS.forEach(function (l) {
      var li = document.createElement('li');
      li.setAttribute('role', 'none');
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('lang', l.code);
      b.setAttribute('data-lang', l.code);
      b.setAttribute('aria-checked', l.code === current ? 'true' : 'false');
      b.textContent = l.label;
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); choose(l.code); });
      li.appendChild(b);
      menu.appendChild(li);
    });

    btn.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (open) closeMenu(); else openMenu();
    });
    document.addEventListener('click', function (ev) { if (open && !wrap.contains(ev.target)) closeMenu(); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && open) { closeMenu(); btn.focus(); }
    });
    menu.addEventListener('keydown', function (ev) {
      var items = Array.prototype.slice.call(menu.querySelectorAll('button'));
      var i = items.indexOf(document.activeElement);
      // 2列表示: 上下は1つずつ、左右は列をまたいで移動（fix-51）
      var step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 2, ArrowLeft: -2 }[ev.key];
      if (step) { ev.preventDefault(); items[(i + step + items.length * 2) % items.length].focus(); }
      else if (ev.key === 'Home') { ev.preventDefault(); items[0].focus(); }
      else if (ev.key === 'End') { ev.preventDefault(); items[items.length - 1].focus(); }
    });

    wrap.appendChild(btn);
    wrap.appendChild(menu);
    document.body.appendChild(wrap);
    place();
    // お気に入りボタンは後から追加されるので、追加・サイズ変化に合わせて置き直す
    var tick = 0;
    var iv = setInterval(function () { place(); if (++tick > 20) clearInterval(iv); }, 250);
    window.addEventListener('resize', place);
    window.addEventListener('resize', fitMenu);
    window.addEventListener('load', place);
    try {
      new MutationObserver(function () { place(); }).observe(document.body, { childList: true });
    } catch (e) {}
  }

  // 置き場所: 右上のお気に入りボタン（fixed, top:12px, right:12px）があればその左どなり、無ければ右上のすみ
  function place() {
    if (!wrap) return;
    var fav = document.getElementById('fav-widget-btn');
    var right = 6, top = 6;
    if (fav) {
      var r = fav.getBoundingClientRect();
      var cs = getComputedStyle(fav);
      if (cs.position === 'fixed' && r.width > 0 && r.width < window.innerWidth * 0.6 && r.top < 80) {
        right = Math.max(6, Math.round(window.innerWidth - r.left) + 6);
        top = Math.max(4, Math.round(r.top + (r.height - btn.offsetHeight) / 2));
      } else if (r.width >= window.innerWidth * 0.6) {
        // お気に入りボタンが横いっぱいに広がっているページでは、その下に置く
        top = Math.round(r.bottom) + 6;
      }
    }
    var key = right + '/' + top;
    if (wrap.getAttribute('data-nk-pos') === key) return;
    wrap.setAttribute('data-nk-pos', key);
    wrap.style.right = 'calc(' + right + 'px + env(safe-area-inset-right,0px))';
    wrap.style.top = 'calc(' + top + 'px + env(safe-area-inset-top,0px))';
  }

  function start() {
    if (!document.body) { document.addEventListener('DOMContentLoaded', start); return; }
    buildUI();
    if (current !== 'ja') loadTranslate();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
