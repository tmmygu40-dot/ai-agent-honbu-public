/**
 * 毎日売上共有アプリ用 Google Apps Script
 *
 * 【兄貴（オーナー）の一度だけの設定】
 * 1. Google スプレッドシートを新規作成（名前例: 毎日売上共有）
 * 2. 拡張機能 → Apps Script を開き、このファイルの内容をすべて貼り付けて保存
 * 3. 下の ACCESS_KEY を、関係者だけが知る長い文字列に変更（例: 英数字20文字以上）
 * 4. デプロイ → 新しいデプロイ → 種類「ウェブアプリ」
 *    - 実行ユーザー: 自分
 *    - アクセスできるユーザー: 全員（「リンクを知っている全員」）
 * 5. デプロイ後に出るウェブアプリ URL を控える
 * 6. スプレッドシートを関係者の Google アカウントに「閲覧者」または「編集者」で共有（任意・バックアップ確認用）
 * 7. 猫ポケ工場の「毎日売上共有アプリ」→「共有設定」に
 *    ・ウェブアプリ URL
 *    ・ACCESS_KEY（同じ値）
 *    を入力して保存
 * 8. つながったら「招待リンクを作る」で関係者に送る（相手はリンクを開いて「参加する」を押すだけ。
 *    リンクにはキーが入っているので、関係者だけに送る。サイト上やSNSには書かない）
 *
 * アクセス制御の考え方:
 * - ページ自体は公開サイト上にあるが、売上データは Google 上にあり、
 *   正しい ACCESS_KEY が無いと読み書きできない。
 * - キーを知らない外部の人はデータを見られない。
 */

var ACCESS_KEY = 'ここに関係者だけが知るキーを入れる';
var SHEET_NAME = 'daily_sales';

var ITEM_HEADERS = [
  '軽油（プレミアム）',
  'ガソリン95',
  'ガソリン92',
  'バナナ',
  '氷',
  '魚の売上',
  '自動販売機',
  '散髪',
  'タクシー',
  'ジャパンショップ'
];

function doGet(e) {
  return handle_(e, null);
}

function doPost(e) {
  var body = {};
  try {
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
  } catch (err) {
    return json_({ ok: false, error: 'invalid_json' });
  }
  return handle_(e, body);
}

function handle_(e, body) {
  body = body || {};
  var p = (e && e.parameter) || {};
  var action = body.action || p.action || 'pull';
  var key = body.key || p.key || '';

  if (!ACCESS_KEY || ACCESS_KEY.indexOf('ここに') === 0) {
    return json_({ ok: false, error: 'key_not_configured' });
  }
  if (key !== ACCESS_KEY) {
    return json_({ ok: false, error: 'unauthorized' });
  }

  try {
    if (action === 'pull') {
      var pulled = pullDays_();
      syncHeadersSafe_(pulled); /* nk-fix40 */
      return json_({ ok: true, days: pulled });
    }
    if (action === 'push') {
      var day = body.day || null;
      if (!day || !day.date) {
        return json_({ ok: false, error: 'missing_day' });
      }
      upsertDay_(day);
      var afterPush = pullDays_();
      syncHeadersSafe_(afterPush); /* nk-fix40 */
      return json_({ ok: true, days: afterPush });
    }
    if (action === 'pushAll') {
      var days = body.days || {};
      Object.keys(days).forEach(function (date) {
        var row = days[date];
        row.date = date;
        upsertDay_(row);
      });
      var afterAll = pullDays_();
      syncHeadersSafe_(afterAll); /* nk-fix40 */
      return json_({ ok: true, days: afterAll });
    }
    if (action === 'ping') {
      return json_({ ok: true, message: 'pong' });
    }
    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    var headers = ['日付'].concat(ITEM_HEADERS).concat(['経費', '更新日時', '更新者']);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function pullDays_() {
  var sh = getSheet_();
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return {};
  var days = {};
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var date = normalizeDate_(row[0]);
    if (!date) continue;
    var items = [];
    for (var i = 0; i < 10; i++) {
      items.push(num_(row[1 + i]));
    }
    days[date] = {
      date: date,
      items: items,
      expenditure: num_(row[11]),
      updatedAt: row[12] ? String(row[12]) : '',
      updatedBy: row[13] ? String(row[13]) : ''
    };
  }
  return days;
}

function upsertDay_(day) {
  var sh = getSheet_();
  var date = normalizeDate_(day.date);
  if (!date) throw new Error('bad_date');
  var items = day.items || [];
  while (items.length < 10) items.push(0);
  items = items.slice(0, 10).map(num_);
  var expenditure = num_(day.expenditure);
  var updatedAt = day.updatedAt || new Date().toISOString();
  var updatedBy = day.updatedBy || '';

  var values = sh.getDataRange().getValues();
  var rowIndex = -1;
  for (var r = 1; r < values.length; r++) {
    if (normalizeDate_(values[r][0]) === date) {
      rowIndex = r + 1;
      break;
    }
  }
  var line = [date].concat(items).concat([expenditure, updatedAt, updatedBy]);
  if (rowIndex > 0) {
    sh.getRange(rowIndex, 1, 1, line.length).setValues([line]);
  } else {
    sh.appendRow(line);
  }
}

function num_(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  var n = parseFloat(String(v).replace(/,/g, ''));
  return isFinite(n) ? n : 0;
}

function normalizeDate_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) {
    return Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Tokyo', 'yyyy-MM-dd');
  }
  var s = String(v).trim();
  var m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
  if (m) {
    return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  }
  return '';
}

/* =====================================================================
 * nk-fix40: スプレッドシート1行目の見出しを、アプリで決めた商品名に合わせる
 *
 * - 商品リストは、アプリが特別な日付の行（2000-01-01）の「更新者」欄に
 *   nk37cfg:{...} として保存している。その内容を読んで見出しを書きかえる。
 * - 最初の10商品（B〜K列）は列の位置が決まっているので、その列の見出しだけ変える。
 * - あとから足した商品の金額は「更新者」欄（N列）の nk37:{...} の中にあるので、
 *   「更新者」列より右（O列以降）に、見るための列として書き出す（計算には使わない）。
 * - 売上データ（B〜N列）には一切書きこまない。見出しの書きかえに失敗しても、
 *   読み書きの返事は今までどおり返す（アプリ側は古いままでも動く）。
 * - 反映のしかた: 今のデプロイの URL はそのまま。「デプロイ」→「デプロイを管理」→
 *   鉛筆マーク → バージョン「新バージョン」→「デプロイ」で更新する。
 * ===================================================================== */
var CFG_DATE_40 = '2000-01-01';
var CFG_PREFIX_40 = 'nk37cfg:';
var EXTRA_PREFIX_40 = 'nk37:';
var LEGACY_IDS_40 = ['oil_diesel', 'oil_95', 'oil_92', 'banana', 'ice', 'fish', 'vending', 'haircut', 'taxi', 'japan_shop'];
var FIXED_COLS_40 = 14; /* 日付 + 10商品 + 経費 + 更新日時 + 更新者 */
var UNUSED_MARK_40 = '（使わない）';

function syncHeadersSafe_(days) {
  try {
    syncHeaders_(days);
  } catch (err) {
    /* 見出しの更新に失敗しても、売上の読み書きは止めない */
  }
}

function readItemCfg40_(days) {
  var row = days && days[CFG_DATE_40];
  if (!row || typeof row.updatedBy !== 'string' || row.updatedBy.indexOf(CFG_PREFIX_40) !== 0) return null;
  var o;
  try { o = JSON.parse(row.updatedBy.slice(CFG_PREFIX_40.length)); } catch (e) { return null; }
  if (!o || !Array.isArray(o.items)) return null;
  var items = [], seen = {};
  for (var i = 0; i < o.items.length; i++) {
    var it = o.items[i];
    if (!it || typeof it !== 'object') continue;
    var id = String(it.id == null ? '' : it.id);
    if (!/^[A-Za-z0-9_]{1,40}$/.test(id) || seen[id]) continue;
    seen[id] = true;
    var name = String(it.n == null ? '' : it.n).replace(/[\r\n\t]+/g, ' ').replace(/^\s+|\s+$/g, '');
    items.push({ id: id, n: name, unused: !!(it.h || it.d) });
  }
  return items.length ? items : null;
}

function headerText40_(name, unused) {
  var t = name || '（名前なし）';
  if (unused && t.indexOf(UNUSED_MARK_40) < 0) t += UNUSED_MARK_40;
  return t;
}

function extraAmounts40_(updatedBy) {
  if (typeof updatedBy !== 'string' || updatedBy.indexOf(EXTRA_PREFIX_40) !== 0) return null;
  try {
    var o = JSON.parse(updatedBy.slice(EXTRA_PREFIX_40.length));
    return (o && o.x && typeof o.x === 'object') ? o.x : null;
  } catch (e) {
    return null;
  }
}

function syncHeaders_(days) {
  var cfg = readItemCfg40_(days);
  if (!cfg) return; /* 商品リストがまだ無い（名前を変えていない）ときは、見出しを触らない */
  var sh = getSheet_();
  var byId = {};
  cfg.forEach(function (it) { byId[it.id] = it; });

  /* 1) 最初の10商品（B〜K列） */
  var legacyHeaders = [];
  for (var i = 0; i < 10; i++) {
    var it = byId[LEGACY_IDS_40[i]];
    legacyHeaders.push(it ? headerText40_(it.n || ITEM_HEADERS[i], it.unused) : ITEM_HEADERS[i]);
  }
  writeHeaderCells40_(sh, 2, legacyHeaders);

  /* 2) あとから足した商品（O列以降） */
  var extras = cfg.filter(function (x) { return LEGACY_IDS_40.indexOf(x.id) < 0 && !x.unused || (LEGACY_IDS_40.indexOf(x.id) < 0 && x.unused); });
  /* 完全に消した追加商品（d=1）も、金額が残っていなければ出さない。金額は下で判定する */
  var lastCol = Math.max(sh.getLastColumn(), FIXED_COLS_40);
  var oldExtraCols = lastCol - FIXED_COLS_40;
  var width = Math.max(extras.length, oldExtraCols);
  if (width <= 0) return;
  var need = FIXED_COLS_40 + width;
  if (sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());

  var values = sh.getDataRange().getValues();
  var keep = [];
  extras.forEach(function (x) {
    if (!x.unused) { keep.push(x); return; }
    /* 使わなくした追加商品は、どこかの日に金額が残っていれば「（使わない）」付きで出す */
    for (var r = 1; r < values.length; r++) {
      if (normalizeDate_(values[r][0]) === CFG_DATE_40) continue;
      var xa = extraAmounts40_(values[r][13]);
      if (xa && num_(xa[x.id])) { keep.push(x); return; }
    }
  });
  extras = keep;
  width = Math.max(extras.length, oldExtraCols);
  if (width <= 0) return;
  need = FIXED_COLS_40 + width;
  if (sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());

  var head = [], body = [];
  for (var c = 0; c < width; c++) head.push(c < extras.length ? headerText40_(extras[c].n, extras[c].unused) : '');
  for (var r2 = 1; r2 < values.length; r2++) {
    var date = normalizeDate_(values[r2][0]);
    var line = [];
    var xa2 = date && date !== CFG_DATE_40 ? extraAmounts40_(values[r2][13]) : null;
    for (var c2 = 0; c2 < width; c2++) {
      if (c2 >= extras.length || !date || date === CFG_DATE_40) { line.push(''); continue; }
      var v = xa2 ? num_(xa2[extras[c2].id]) : 0;
      line.push(v ? v : '');
    }
    body.push(line);
  }
  var hr = sh.getRange(1, FIXED_COLS_40 + 1, 1, width);
  hr.setNumberFormat('@');
  if (!sameRow40_(hr.getValues()[0], head)) hr.setValues([head]);
  if (body.length) {
    var br = sh.getRange(2, FIXED_COLS_40 + 1, body.length, width);
    var cur = br.getValues();
    var changed = false;
    for (var k = 0; k < body.length && !changed; k++) if (!sameRow40_(cur[k], body[k])) changed = true;
    if (changed) br.setValues(body);
  }
}

function sameRow40_(a, b) {
  if (!a || a.length !== b.length) return false;
  for (var i = 0; i < b.length; i++) if (String(a[i]) !== String(b[i])) return false;
  return true;
}

function writeHeaderCells40_(sh, startCol, headers) {
  var rng = sh.getRange(1, startCol, 1, headers.length);
  var cur = rng.getValues()[0];
  if (sameRow40_(cur, headers)) return;
  rng.setNumberFormat('@');
  rng.setValues([headers]);
}
