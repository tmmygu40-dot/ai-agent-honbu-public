/**
 * neko-num-sanitize.js (fix-32)
 * 猫ポケ共通: ありえない数字を入力・計算・表示から排除する。
 * related-widget.js から input-normalize.js の直後に読み込まれる。
 * 目印: nk-fix32-num-sanitize
 */
(function (global) {
  'use strict';
  if (global.__nekoNumSanitizeLoaded) return;
  global.__nekoNumSanitizeLoaded = true;

  var DEFAULT_MAX = 1e12; // 1兆
  var DEFAULT_MIN = 0;
  var COUNT_MAX = 10000;  // 人数・回数・年数などループになりやすい欄の上限
  var SAFE = (typeof Number !== 'undefined' && Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : 9007199254740991;
  var toastTimer = null;

  function rawToString(v) {
    if (v === null || v === undefined) return '';
    return String(v);
  }

  function normalize(v) {
    var s = rawToString(v);
    if (typeof global.nekoNormalizeNumberText === 'function') {
      return global.nekoNormalizeNumberText(s);
    }
    return s
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[．。｡]/g, '.')
      .replace(/[－−ー―‐ｰ]/g, '-')
      .replace(/[＋]/g, '+')
      .replace(/[，、､,]/g, '')
      .replace(/[\s\u3000]/g, '')
      .replace(/[円¥￥]/g, '');
  }

  function showToast(msg) {
    if (typeof document === 'undefined') return;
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

  function nekoParseNumber(value, opt) {
    opt = opt || {};
    var s = normalize(value);
    if (s === '' || s === '+' || s === '-' || s === '.') {
      if (opt.allowEmpty) {
        var ev = opt.emptyValue;
        return ev === undefined ? 0 : ev;
      }
      return null;
    }
    if (/[eE]/.test(s)) return null;
    var n = Number(s);
    if (!Number.isFinite(n)) return null;
    if (Math.abs(n) > SAFE) return null;
    var max = (opt.max !== undefined && Number.isFinite(opt.max)) ? opt.max : DEFAULT_MAX;
    var min = opt.min;
    if (min === undefined) min = opt.allowNegative ? -max : DEFAULT_MIN;
    if (n > max || n < min) return null;
    return n;
  }

  function lookLikeCount(el) {
    if (!el) return false;
    if (el.getAttribute('data-np-kind') === 'count') return true;
    if (el.getAttribute('data-np-kind') === 'rate') return false;
    var id = ((el.id || '') + ' ' + (el.name || '') + ' ' + (el.placeholder || '')).toLowerCase();
    var keys = ['count', 'num', 'ninzu', '人数', '件数', '回', '年', '月', '日', '席', '人', '個', '冊', 'brand', 'guest', 'period', 'year', 'month', 'day', 'seat', 'table', 'loop', 'times', 'rows', 'items'];
    for (var i = 0; i < keys.length; i++) {
      if (id.indexOf(keys[i]) !== -1) return true;
    }
    var maxAttr = el.getAttribute('max');
    if (maxAttr != null && maxAttr !== '' && Number(maxAttr) <= 100000) return true;
    return false;
  }

  function lookLikeRate(el) {
    if (!el) return false;
    if (el.getAttribute('data-np-kind') === 'rate') return true;
    var id = ((el.id || '') + ' ' + (el.name || '') + ' ' + (el.placeholder || '')).toLowerCase();
    return /rate|比率|利率|税率|割合|％|%|fee/.test(id);
  }

  function defaultMaxFor(el) {
    if (lookLikeRate(el)) return 100;
    if (lookLikeCount(el)) {
      var existing = el.getAttribute('max');
      if (existing != null && existing !== '' && Number.isFinite(Number(existing))) {
        return Math.min(Number(existing), COUNT_MAX);
      }
      return COUNT_MAX;
    }
    return DEFAULT_MAX;
  }

  function nekoParseFromEl(el, opt) {
    opt = Object.assign({}, opt || {});
    if (el && el.getAttribute) {
      if (el.getAttribute('data-np-max') != null) opt.max = Number(el.getAttribute('data-np-max'));
      else if (el.getAttribute('max') != null && el.getAttribute('max') !== '') opt.max = Number(el.getAttribute('max'));
      else opt.max = defaultMaxFor(el);
      if (el.getAttribute('data-np-min') != null) opt.min = Number(el.getAttribute('data-np-min'));
      else if (el.getAttribute('min') != null && el.getAttribute('min') !== '') opt.min = Number(el.getAttribute('min'));
      if (el.getAttribute('data-np-allow-negative') === '1') opt.allowNegative = true;
    }
    return nekoParseNumber(el ? el.value : '', opt);
  }

  function nekoFormatNumber(n, opt) {
    opt = opt || {};
    if (!Number.isFinite(n)) return opt.invalidText || '計算できません';
    var max = (opt.max !== undefined) ? opt.max : DEFAULT_MAX;
    if (Math.abs(n) > max) return opt.tooBigText || '数値が大きすぎます';
    var digits = opt.maximumFractionDigits;
    if (digits === undefined) digits = 0;
    try {
      return n.toLocaleString('ja-JP', {
        maximumFractionDigits: digits,
        minimumFractionDigits: opt.minimumFractionDigits || 0
      });
    } catch (e) {
      return String(Math.round(n));
    }
  }

  function nekoFormatYen(n, opt) {
    var s = nekoFormatNumber(n, opt);
    if (/^\d/.test(s) || /^-/.test(s)) return s + '円';
    return s;
  }

  function nekoLoadNumber(storeKey, field, opt) {
    opt = opt || {};
    try {
      var raw = localStorage.getItem(storeKey);
      if (!raw) return opt.fallback !== undefined ? opt.fallback : null;
      var data = JSON.parse(raw);
      var v = (field == null) ? data : (data && data[field]);
      var n = nekoParseNumber(v, opt);
      return n === null ? (opt.fallback !== undefined ? opt.fallback : null) : n;
    } catch (e) {
      return opt.fallback !== undefined ? opt.fallback : null;
    }
  }

  function nekoClampInt(n, min, max) {
    if (!Number.isFinite(n)) return min;
    n = Math.trunc(n);
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function nekoSafeDiv(a, b, fallback) {
    if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) {
      return fallback !== undefined ? fallback : null;
    }
    var r = a / b;
    return Number.isFinite(r) ? r : (fallback !== undefined ? fallback : null);
  }

  function messageForBad(el, raw) {
    var s = normalize(raw);
    if (/[eE]/.test(s)) return '指数の入力は使えません。普通の数字で入れてね';
    if (lookLikeRate(el)) return '割合は 0〜100 の範囲で入れてね';
    if (lookLikeCount(el)) return '人数・件数などが大きすぎます';
    if (s === '0' || Number(s) === 0) return '0以外の数を入れてね';
    return '入力が大きすぎます';
  }

  function sanitizeOne(el, opts) {
    opts = opts || {};
    if (!el || el.getAttribute('data-np-skip') === '1') return false;
    if (el.value === '') return false;
    var n = nekoParseFromEl(el, { allowEmpty: false });
    if (n === null) {
      var msg = messageForBad(el, el.value);
      // 0 だけの拒否は count/rate 以外で「計算前の0」を潰しすぎるので、指数・範囲外だけ消す
      var s = normalize(el.value);
      var outOfRangeOrExp = /[eE]/.test(s) || !Number.isFinite(Number(s.replace(/,/g, ''))) || Math.abs(Number(s)) > defaultMaxFor(el);
      if (!outOfRangeOrExp && Number(s) === 0) return false;
      if (!outOfRangeOrExp && Number(s) < 0 && el.getAttribute('data-np-allow-negative') !== '1') {
        // 負数は欄による。min=0 の欄だけ消す
        var minAttr = el.getAttribute('min');
        if (minAttr != null && Number(minAttr) >= 0) {
          el.value = '';
          if (opts.toast !== false) showToast('0以上の数を入れてね');
          return true;
        }
        return false;
      }
      if (outOfRangeOrExp) {
        el.value = '';
        if (opts.toast !== false) showToast(msg);
        try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
        return true;
      }
      return false;
    }
    // 指数表記のまま残っていたら普通の数字に直す
    if (/[eE]/.test(String(el.value))) {
      el.value = String(n);
      try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      return true;
    }
    return false;
  }

  function nekoSanitizeAllInputs(root, opts) {
    root = root || document;
    var els = root.querySelectorAll('input[type="number"], input[type="tel"], input[inputmode="numeric"], input[inputmode="decimal"]');
    var changed = false;
    els.forEach(function (el) {
      if (sanitizeOne(el, opts)) changed = true;
    });
    return changed;
  }

  function nekoBindNumericInputs(root) {
    root = root || document;
    var els = root.querySelectorAll('input[type="number"], input[type="tel"], input[inputmode="numeric"], input[inputmode="decimal"]');
    els.forEach(function (el) {
      if (el.getAttribute('data-np-skip') === '1') return;
      if (!el.hasAttribute('max') && !el.hasAttribute('data-np-max')) {
        el.setAttribute('max', String(defaultMaxFor(el)));
      } else if (lookLikeCount(el)) {
        var mx = Number(el.getAttribute('max'));
        if (Number.isFinite(mx) && mx > COUNT_MAX) el.setAttribute('max', String(COUNT_MAX));
      }
      if (!el.hasAttribute('min') && !el.hasAttribute('data-np-min')) {
        el.setAttribute('min', el.getAttribute('data-np-allow-negative') === '1' ? String(-DEFAULT_MAX) : '0');
      }
      if (el.__nekoNumBound) return;
      el.__nekoNumBound = true;
      el.addEventListener('blur', function () { sanitizeOne(el, { toast: true }); });
      el.addEventListener('change', function () { sanitizeOne(el, { toast: true }); });
    });
  }

  // 計算ボタンが押される直前に入力を掃除する（キャプチャ段階）
  function bindClickGuard() {
    if (typeof document === 'undefined') return;
    document.addEventListener('click', function () {
      try { nekoSanitizeAllInputs(document, { toast: true }); } catch (e) {}
    }, true);
    document.addEventListener('submit', function () {
      try { nekoSanitizeAllInputs(document, { toast: true }); } catch (e) {}
    }, true);
  }

  // 結果欄に NaN / Infinity / 指数が混ざったら日本語に置き換える
  var BAD_RE = /(?:-?Infinity|∞|\bNaN\b|\bundefined\b|[-+]?\d+(?:\.\d+)?[eE][+\-]?\d+)/g;
  function replaceBadText(s) {
    if (!s || !BAD_RE.test(s)) return s;
    BAD_RE.lastIndex = 0;
    return s.replace(BAD_RE, function (m) {
      if (/NaN|undefined/i.test(m)) return '計算できません';
      if (/Infinity|∞/i.test(m)) return '計算できません';
      return '数値が大きすぎます';
    });
  }

  function sanitizeTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    var next = replaceBadText(node.nodeValue);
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

  function nekoWatchResults(root) {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    root = root || document;
    var targets = root.querySelectorAll('#result, #results, .result, .results, [id*="result" i], [class*="result" i], [id*="output" i], [class*="output" i]');
    if (!targets.length) targets = [document.body];
    var obs = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'characterData') sanitizeTextNode(m.target);
        for (var j = 0; j < m.addedNodes.length; j++) walkSanitize(m.addedNodes[j]);
      }
    });
    targets.forEach(function (t) {
      try {
        obs.observe(t, { childList: true, subtree: true, characterData: true });
        walkSanitize(t);
      } catch (e) {}
    });
  }

  global.nekoParseNumber = nekoParseNumber;
  global.nekoParseFromEl = nekoParseFromEl;
  global.nekoFormatNumber = nekoFormatNumber;
  global.nekoFormatYen = nekoFormatYen;
  global.nekoLoadNumber = nekoLoadNumber;
  global.nekoBindNumericInputs = nekoBindNumericInputs;
  global.nekoSanitizeAllInputs = nekoSanitizeAllInputs;
  global.nekoClampInt = nekoClampInt;
  global.nekoSafeDiv = nekoSafeDiv;
  global.nekoWatchResults = nekoWatchResults;
  global.NEKO_NUM_DEFAULT_MAX = DEFAULT_MAX;
  global.NEKO_NUM_COUNT_MAX = COUNT_MAX;

  if (typeof document !== 'undefined') {
    function boot() {
      nekoBindNumericInputs(document);
      bindClickGuard();
      nekoWatchResults(document);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})(typeof window !== 'undefined' ? window : this);
