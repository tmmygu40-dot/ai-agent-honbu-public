(function(){
  // input-normalize.js v1 (共通): 全角数字・全角カンマ/ピリオド/マイナス・桁区切りカンマの正規化
  // ・<input type="number"> は全角・カンマ付きの貼り付けを「空」にしてしまう → 貼り付け/IME確定を半角に直して挿入
  // ・type=tel / inputmode=numeric|decimal の text 欄は入力確定時・blur時に半角へ直す
  // ・見た目・type・各ページの計算コードは変更しない (値を半角にして input イベントを出すだけ)
  // related-widget.js が自動で読み込む。ページに直接 <script src="../input-normalize.js"> を入れてもよい。
  if (window.__nekoInputNormalizeLoaded) return;
  window.__nekoInputNormalizeLoaded = true;

  var FW_DIGIT = /[０-９]/g;
  function normalizeNumberText(s){
    return String(s)
      .replace(FW_DIGIT, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[．。｡]/g, '.')
      .replace(/[－−ー―‐ｰ]/g, '-')
      .replace(/[＋]/g, '+')
      .replace(/[，、､,]/g, '')       // 桁区切りカンマは除去 (1,000 → 1000)
      .replace(/[\s\u3000]/g, '')
      .replace(/[円¥￥]/g, '');
  }
  function needsNormalize(s){ return /[０-９．。｡－−ー―‐ｰ＋，、､,\u3000円¥￥\s]/.test(s); }

  function fire(el){
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function isNumberInput(el){ return el && el.tagName === 'INPUT' && el.type === 'number'; }
  function isNumericText(el){
    if(!el || el.tagName !== 'INPUT') return false;
    var im = (el.getAttribute('inputmode') || '').toLowerCase();
    return el.type === 'tel' || ((el.type === 'text' || el.type === 'search') && (im === 'numeric' || im === 'decimal'));
  }

  // 1) type=number への貼り付け (全角・カンマ・円付き)
  document.addEventListener('paste', function(e){
    var el = e.target;
    if(!isNumberInput(el) || !e.clipboardData) return;
    var raw = e.clipboardData.getData('text');
    if(!raw || !needsNormalize(raw)) return;
    var norm = normalizeNumberText(raw);
    if(!norm || isNaN(Number(norm))) return;      // 数値にならない貼り付けは触らない(ブラウザ標準の挙動)
    e.preventDefault();
    var ok = false;
    try { ok = document.execCommand('insertText', false, norm); } catch(err){}
    if(!ok){ el.value = norm; fire(el); }
  }, true);

  // 2) type=number への全角入力 (IME確定/insertText)
  document.addEventListener('beforeinput', function(e){
    var el = e.target;
    if(!isNumberInput(el) || !e.data || e.inputType === 'insertFromPaste') return;
    if(!needsNormalize(e.data)) return;
    var norm = normalizeNumberText(e.data);
    if(!norm || isNaN(Number(norm))) return;
    e.preventDefault();
    var ok = false;
    try { ok = document.execCommand('insertText', false, norm); } catch(err){}
    if(!ok){ el.value = (el.value || '') + norm; fire(el); }
  }, true);

  // 3) type=tel / inputmode=numeric|decimal の text 欄: 変換中でなければ半角へ
  function fixText(el){
    var v = el.value;
    if(!v || !needsNormalize(v)) return;
    var n = normalizeNumberText(v);
    if(n !== v){ el.value = n; fire(el); }
  }
  document.addEventListener('compositionend', function(e){ if(isNumericText(e.target)) fixText(e.target); }, true);
  document.addEventListener('input', function(e){
    var el = e.target;
    if(isNumericText(el) && !e.isComposing) fixText(el);
  }, true);
  document.addEventListener('blur', function(e){ if(isNumericText(e.target)) fixText(e.target); }, true);

  window.nekoNormalizeNumberText = normalizeNumberText;   // 各ページのJSからも使える共通関数
})();
