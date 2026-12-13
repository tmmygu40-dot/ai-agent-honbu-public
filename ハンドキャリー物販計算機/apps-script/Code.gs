/**
 * ハンドキャリー物販計算機 共有用 Google Apps Script（nk-fix30-share-invite）
 *
 * 【オーナーが一度だけやること】
 * 1. Google スプレッドシートを新しく作る（名前の例: ハンドキャリー共有）
 * 2. 拡張機能 → Apps Script を開き、最初の文字を全部消して、このファイルの内容をすべて貼り付けて保存
 * 3. 下の ACCESS_KEY を、関係者だけが知る長い合言葉に変える（例: 英数字20文字以上）
 * 4. デプロイ → 新しいデプロイ → 種類「ウェブアプリ」
 *    - 実行するユーザー: 自分
 *    - アクセスできるユーザー: 全員
 * 5. 出てきたウェブアプリ URL を、猫ポケ工場の「ハンドキャリー物販計算機」→「④ 共有」→「接続の設定」に
 *    合言葉と一緒に入れて「保存して接続テスト」
 * 6. つながったら「招待リンクを作る」で仲間に送る（URL と合言葉を手で伝える必要はありません）
 *
 * しくみ:
 * - 商品リストと「① 条件の設定」だけを保存します。写真は送りません（写真はそれぞれの端末にだけ残ります）。
 * - 商品ごとに id と更新時刻（ミリ秒）を持ち、新しいほうを残します。消した商品は「削除の印」として残し、仲間にも伝えます。
 * - 正しい ACCESS_KEY がないと読み書きできません。データは猫ポケ工場のサーバーではなく、このスプレッドシートにあります。
 * - 列は見出しの文字ではなく「列の位置」で読み書きします。1行目の見出しは書きかえても大丈夫です。
 *   A: id ／ B: 更新時刻（ミリ秒）／ C: 削除（1=削除）／ D: データ（JSON）／ E: 商品名（見る用）／ F: 更新日時 ／ G: 更新者
 */

var ACCESS_KEY = 'ここに関係者だけが知るキーを入れる';
var SHEET_NAME = 'handcarry_items';
var SETTINGS_ID = '__settings__';
var NCOL = 7;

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
    if (action === 'ping') {
      return json_({ ok: true, message: 'pong' });
    }
    if (action === 'pull') {
      return json_(snapshot_(readAll_()));
    }
    if (action === 'sync') {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        var rows = readAll_();
        var by = String(body.by || '').slice(0, 40);
        var items = Array.isArray(body.items) ? body.items : [];
        for (var i = 0; i < items.length; i++) {
          mergeOne_(rows, items[i], by, false);
        }
        if (body.settings && body.settings.data && typeof body.settings.data === 'object') {
          mergeOne_(rows, { id: SETTINGS_ID, updatedAt: body.settings.updatedAt, deleted: false, data: body.settings.data }, by, true);
        }
        writeChanged_(rows);
        return json_(snapshot_(rows));
      } finally {
        lock.releaseLock();
      }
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
    var headers = ['id', '更新時刻（ミリ秒）', '削除（1=削除）', 'データ（JSON）', '商品名', '更新日時', '更新者'];
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function readAll_() {
  var sh = getSheet_();
  var values = sh.getDataRange().getValues();
  var rows = { sheet: sh, order: [], map: {} };
  for (var r = 1; r < values.length; r++) {
    var v = values[r];
    var id = v[0] === null || v[0] === undefined ? '' : String(v[0]).trim();
    if (!id || rows.map[id]) continue;
    rows.order.push(id);
    rows.map[id] = {
      id: id,
      updatedAt: Number(v[1]) || 0,
      deleted: v[2] === 1 || v[2] === true || String(v[2]) === '1',
      data: v[3] ? String(v[3]) : '',
      name: v[4] ? String(v[4]) : '',
      at: v[5] ? String(v[5]) : '',
      by: v[6] ? String(v[6]) : '',
      row: r + 1,
      changed: false
    };
  }
  return rows;
}

function mergeOne_(rows, rec, by, isSettings) {
  if (!rec || typeof rec.id !== 'string') return false;
  var id = rec.id.trim();
  if (!id || id.length > 100) return false;
  if (id === SETTINGS_ID && !isSettings) return false;
  var t = Number(rec.updatedAt) || 0;
  var cur = rows.map[id];
  if (cur && !(t > cur.updatedAt)) return false;
  var del = !!rec.deleted;
  var data = '';
  if (!del) {
    data = JSON.stringify(rec.data && typeof rec.data === 'object' ? rec.data : {});
    if (data.length > 45000) return false;
  }
  var name = '';
  if (!del) name = isSettings ? '（条件の設定）' : String((rec.data && rec.data.name) || '').slice(0, 100);
  if (!cur) rows.order.push(id);
  rows.map[id] = {
    id: id,
    updatedAt: t,
    deleted: del,
    data: data,
    name: name,
    at: new Date().toISOString(),
    by: by,
    row: cur ? cur.row : 0,
    changed: true
  };
  return true;
}

function lineOf_(x) {
  return [x.id, x.updatedAt, x.deleted ? 1 : 0, x.data, x.name, x.at, x.by];
}

function writeChanged_(rows) {
  var sh = rows.sheet;
  var add = [];
  for (var i = 0; i < rows.order.length; i++) {
    var x = rows.map[rows.order[i]];
    if (!x.changed) continue;
    if (x.row > 0) {
      sh.getRange(x.row, 1, 1, NCOL).setValues([lineOf_(x)]);
    } else {
      add.push(lineOf_(x));
    }
    x.changed = false;
  }
  if (add.length) {
    var start = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(start, 1, add.length, NCOL).setValues(add);
    for (var j = 0; j < add.length; j++) {
      rows.map[add[j][0]].row = start + j;
    }
  }
}

function parse_(s) {
  if (!s) return null;
  try { return JSON.parse(s); } catch (err) { return null; }
}

function snapshot_(rows) {
  var items = [];
  var settings = null;
  for (var i = 0; i < rows.order.length; i++) {
    var x = rows.map[rows.order[i]];
    if (x.id === SETTINGS_ID) {
      var sd = parse_(x.data);
      if (sd) settings = { updatedAt: x.updatedAt, data: sd };
      continue;
    }
    if (x.deleted) {
      items.push({ id: x.id, updatedAt: x.updatedAt, deleted: true });
    } else {
      var d = parse_(x.data);
      if (d) items.push({ id: x.id, updatedAt: x.updatedAt, deleted: false, data: d });
    }
  }
  return { ok: true, items: items, settings: settings };
}
