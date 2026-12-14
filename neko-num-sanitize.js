/**
 * neko-num-sanitize.js (fix-32, v3)
 * 猫ポケ共通: ありえない数字（指数入力・巨大すぎる値・NaN/Infinity/e+ 表示・巨大な繰り返し回数）を防ぐ。
 * related-widget.js から input-normalize.js の直後に読み込まれる。
 * 方針: ふつうの入力（ページの max を超える値も含む）には一切手を触れない。
 *   - 入力欄の値を書き換えるのは「指数表記」「有限でない値」「絶対値が 1兆 (1e12) を超える値」だけ。
 *   - 繰り返し回数になりうる欄（ページの max が 100000 以下）は、値が 100000 を超え、かつ max を超えるときだけ max まで下げる。
 *   - min/max 属性は書き換えない・付け足さない。マイナス（損失・差引）はそのまま。
 * v3: 出力側の保護を追加。計算操作の直後 4秒間に画面へ出た(書き換わった)文字だけを対象に、
 *   1兆(1e12)を超える数字・16桁以上の数字を「数値が大きすぎます」に置き換える。入力欄・日付・ID(英字やハイフン続き)・
 *   関連アプリ/共有/コメント/フッターなど結果以外の領域は触らない。操作前から表示されている文字は触らない。
 * 目印: nk-fix32-num-sanitize
 */
(function (global) {
  'use strict';
  // ハンドキャリー物販計算機は独自の入力チェック（40項目テスト済み）があるので何もしない
  try {
    var _pn = decodeURIComponent(String(global.location && global.location.pathname || ''));
    if (_pn.indexOf('ハンドキャリー物販計算機') !== -1) return;
  } catch (e) {}
  if (global.__nekoNumSanitizeLoaded) return;
  global.__nekoNumSanitizeLoaded = true;

  var HUGE = 1e12;        // 1兆
  var LOOP_LIMIT = 100000; // 繰り返し回数の安全上限
  var toastTimer = null;
  var armedUntil = 0; // 計算操作の直後だけ出力側の巨大数字置き換えを有効にする
  var inFire = false;
  function arm() { armedUntil = Date.now() + 4000; }

  function normalize(v) {
    var s = (v === null || v === undefined) ? '' : String(v);
    if (typeof global.nekoNormalizeNumberText === 'function') {
      try { return global.nekoNormalizeNumberText(s); } catch (e) {}
    }
    return s
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[．。｡]/g, '.')
      .replace(/[－−ー―‐ｰ]/g, '-')
      .replace(/[＋]/g, '+')
      .replace(/[，、､,]/g, '')
      .replace(/[\s\u3000]/g, '');
  }

  function showToast(msg) {
    if (typeof document === 'undefined' || !document.body) return;
    var el = document.getElementById('np-num-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'np-num-toast';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;background:#333;color:#fff;padding:10px 16px;border-radius:10px;font-size:14px;line-height:1.5;max-width:90vw;box-shadow:0 4px 16px rgba(0,0,0,.25);display:none;';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.display = 'block';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.display = 'none'; }, 3200);
  }

  function isNumericEl(el) {
    if (!el || !el.tagName || el.tagName.toLowerCase() !== 'input') return false;
    var typ = (el.getAttribute('type') || 'text').toLowerCase();
    var im = (el.getAttribute('inputmode') || '').toLowerCase();
    return typ === 'number' || typ === 'tel' || im === 'numeric' || im === 'decimal';
  }

  function pageMax(el) {
    var m = el.getAttribute('max');
    if (m === null || m === '') m = el.getAttribute('data-np-max');
    if (m === null || m === '') return null;
    var n = Number(m);
    return Number.isFinite(n) ? n : null;
  }

  function fire(el) {
    if (inFire) return;
    inFire = true;
    try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
    inFire = false;
  }

  // returns true if the value was changed
  function sanitizeOne(el, silent) {
    if (!isNumericEl(el) || el.disabled || el.readOnly) return false;
    if (el.getAttribute('data-np-skip') === '1') return false;
    var raw = el.value;
    if (raw === '' || raw === null || raw === undefined) return false;
    var s = normalize(raw);
    var isExp = /[eE]/.test(s);
    var n = Number(s);
    var huge = isExp || !Number.isFinite(n) || Math.abs(n) > HUGE;
    if (huge) {
      // loop-driving field with a small page max: clamp to that max instead of clearing, if max is sensible
      var mx = pageMax(el);
      if (mx !== null && mx > 0 && mx <= LOOP_LIMIT && Number.isFinite(n) && n > mx) {
        el.value = String(mx);
      } else if (isExp && Number.isFinite(n) && Math.abs(n) <= HUGE) {
        el.value = String(n); // 1e3 -> 1000
      } else {
        el.value = '';
      }
      if (!silent) showToast(isExp && Number.isFinite(n) && Math.abs(n) <= HUGE ? '指数の書き方を普通の数字に直したよ' : '入力が大きすぎます');
      fire(el);
      return true;
    }
    var mx2 = pageMax(el);
    if (mx2 !== null && mx2 > 0 && mx2 <= LOOP_LIMIT && Math.abs(n) > LOOP_LIMIT && n > mx2) {
      el.value = String(mx2);
      if (!silent) showToast('人数・件数などが大きすぎます');
      fire(el);
      return true;
    }
    return false;
  }

  function sanitizeAll(root, silent) {
    root = root || document;
    var els = root.querySelectorAll('input');
    var changed = [];
    for (var i = 0; i < els.length; i++) {
      if (sanitizeOne(els[i], true)) changed.push(els[i]);
    }
    if (changed.length && !silent) showToast('入力が大きすぎるか、使えない書き方なので直したよ');
    return changed.length > 0;
  }

  function onCapture(ev) {
    try {
      var t = ev.target;
      if (ev.type !== 'keyup' || ev.key === 'Enter') arm();
      if (ev.type === 'click' || ev.type === 'submit') { sanitizeAll(document, false); return; }
      if (isNumericEl(t)) sanitizeOne(t, false);
    } catch (e) {}
  }

  // ---- 結果表示の見張り: NaN / Infinity / ∞ / e+ を日本語にする ----
  var BAD_RE = /(?:-?Infinity|∞|\bNaN\b|[-+]?\d+(?:\.\d+)?[eE]\+\d+)/g;
  function replaceBadText(s) {
    if (!s) return s;
    BAD_RE.lastIndex = 0;
    if (!BAD_RE.test(s)) return s;
    BAD_RE.lastIndex = 0;
    return s.replace(BAD_RE, function (m) {
      if (/[eE]/.test(m) && !/Infinity/i.test(m)) return '大きすぎる数';
      return '計算できません';
    });
  }
  var NUM_RE = /(?<![A-Za-z0-9_\-.,])\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![A-Za-z0-9_\-.,])\d+(?:\.\d+)?/g;
  var SKIP_SEL = '#related-widget,#related-apps,.related-widget,.share-widget,#share-widget,.comments-widget,#comments-widget,.fav-widget,#fav-widget,footer,.np-footer,.adsbygoogle,[data-np-skip]';
  function looksTimestamp(d) {
    return d.length === 14 && /^(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])([01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(d);
  }
  function replaceHuge(s) {
    if (!s || !/\d{13,}|\d,\d{3},\d{3},\d{3},\d{3}/.test(s)) return s;
    return s.replace(NUM_RE, function (m) {
      var d = m.replace(/,/g, '');
      if (d.length < 13) return m;
      if (looksTimestamp(d)) return m;
      var n = Number(d);
      if (Number.isFinite(n) && n <= HUGE) return m;
      return '数値が大きすぎます';
    });
  }
  function sanitizeTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    var p = node.parentNode;
    if (p && p.nodeType === 1) {
      var tag = (p.tagName || '').toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'textarea' || tag === 'input') return;
      if (p.id === 'np-num-toast') return;
    }
    var next = replaceBadText(node.nodeValue);
    if (Date.now() <= armedUntil && !(p && p.nodeType === 1 && p.closest && p.closest(SKIP_SEL))) next = replaceHuge(next);
    if (next !== node.nodeValue) node.nodeValue = next;
  }
  function walkSanitize(node) {
    if (!node) return;
    if (node.nodeType === 3) { sanitizeTextNode(node); return; }
    if (node.nodeType !== 1) return;
    var tag = (node.tagName || '').toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'textarea' || tag === 'input') return;
    var ch = node.childNodes;
    for (var i = 0; i < ch.length; i++) walkSanitize(ch[i]);
  }
  function watchResults() {
    if (typeof MutationObserver === 'undefined' || !document.body) return;
    var obs = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'characterData') sanitizeTextNode(m.target);
        for (var j = 0; j < m.addedNodes.length; j++) walkSanitize(m.addedNodes[j]);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    walkSanitize(document.body);
  }

  // helpers kept for pages that call them explicitly (not used automatically)
  global.nekoSanitizeAllInputs = sanitizeAll;
  global.nekoSanitizeOneInput = sanitizeOne;
  global.nekoReplaceBadNumberText = replaceBadText;
  global.nekoReplaceHugeNumberText = replaceHuge;
  global.NEKO_NUM_HUGE = HUGE;

  if (typeof document !== 'undefined') {
    // capture phase, registered as early as possible so app handlers see sanitized values
    document.addEventListener('input', onCapture, true);
    document.addEventListener('change', onCapture, true);
    document.addEventListener('click', onCapture, true);
    document.addEventListener('submit', onCapture, true);
    document.addEventListener('keyup', function (ev) { if (ev.key === 'Enter') arm(); }, true);
    var boot = function () { try { sanitizeAll(document, true); } catch (e) {} watchResults(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  }
})(typeof window !== 'undefined' ? window : this);
