/* ネコポケ 資格100問クイズ 共通エンジン v1
 * 保存するもの（この端末のブラウザの localStorage だけ。外部には送りません）
 *   - 各問題の正解数・不正解数・最後の結果
 *   - 苦手リスト（最後に間違えた問題）
 *   - 毎日10問の最終実施日・連続日数・最高連続日数
 *   - 模試の結果（直近10回）
 *   - 解いている途中の問題セット（つづきから再開用）
 */
(function () {
  'use strict';
  var C = window.NP_QUIZ;
  if (!C || !C.questions) { return; }
  var KEY = 'np-quiz100-' + C.id + '-v1';
  var Q = C.questions;
  var byId = {};
  Q.forEach(function (q) { byId[q.id] = q; });
  var root = document.getElementById('quiz-app');

  // ---------- 保存 ----------
  var storageOK = true;
  function blank() {
    return { v: 1, stats: {}, wrong: [], daily: { last: '', streak: 0, best: 0 }, mocks: [], session: null };
  }
  function load() {
    try {
      var s = window.localStorage.getItem(KEY);
      if (!s) return blank();
      var d = JSON.parse(s);
      if (!d || d.v !== 1) return blank();
      var b = blank();
      for (var k in b) { if (d[k] === undefined) d[k] = b[k]; }
      d.wrong = d.wrong.filter(function (id) { return byId[id]; });
      if (d.session && !(d.session.ids || []).every(function (id) { return byId[id]; })) d.session = null;
      return d;
    } catch (e) { storageOK = false; return blank(); }
  }
  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(D)); storageOK = true; }
    catch (e) { storageOK = false; }
  }
  var D = load();

  // ---------- 便利関数 ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function today(offset) {
    var d = new Date(); if (offset) d.setDate(d.getDate() + offset);
    var m = d.getMonth() + 1, dd = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
  }
  function pct(a, b) { return b ? Math.round(a * 100 / b) : 0; }
  function fmtTime(sec) { sec = Math.max(0, Math.round(sec)); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function fieldNames() { return C.fields.map(function (f) { return f.name; }); }
  function idsOfField(name) { return Q.filter(function (q) { return q.f === name; }).map(function (q) { return q.id; }); }
  function stat(id) { return D.stats[id] || [0, 0, -1]; }

  function record(id, ok) {
    var s = stat(id).slice();
    if (ok) s[0]++; else s[1]++;
    s[2] = ok ? 1 : 0;
    D.stats[id] = s;
    var i = D.wrong.indexOf(id);
    if (ok && i >= 0) D.wrong.splice(i, 1);
    if (!ok && i < 0) D.wrong.push(id);
  }

  function totals() {
    var answered = 0, lastOk = 0;
    Q.forEach(function (q) { var s = D.stats[q.id]; if (s && s[2] >= 0) { answered++; if (s[2] === 1) lastOk++; } });
    return { answered: answered, lastOk: lastOk };
  }

  // 模試：分野の問題数の比率で出題数を配分
  function mockIds(n) {
    if (n >= Q.length) return shuffle(Q.map(function (q) { return q.id; }));
    var names = fieldNames();
    var alloc = names.map(function (nm) { var c = idsOfField(nm).length; return { nm: nm, exact: n * c / Q.length }; });
    alloc.forEach(function (a) { a.k = Math.floor(a.exact); });
    var rest = n - alloc.reduce(function (s, a) { return s + a.k; }, 0);
    alloc.slice().sort(function (x, y) { return (y.exact - y.k) - (x.exact - x.k); }).slice(0, rest).forEach(function (a) { a.k++; });
    var ids = [];
    alloc.forEach(function (a) { ids = ids.concat(shuffle(idsOfField(a.nm)).slice(0, a.k)); });
    return shuffle(ids);
  }
  // 毎日10問：まだ解いていない問題 → 苦手 → それ以外 の順に優先
  function dailyIds() {
    var un = [], wr = [], ot = [];
    Q.forEach(function (q) { var s = D.stats[q.id]; if (!s || s[2] < 0) un.push(q.id); else if (s[2] === 0) wr.push(q.id); else ot.push(q.id); });
    return shuffle(shuffle(un).concat(shuffle(wr), shuffle(ot)).slice(0, 10));
  }

  // ---------- 合格ラインの判定 ----------
  function judge(answers) {
    var total = answers.length, ok = answers.filter(function (a) { return a.ok; }).length;
    var per = {};
    answers.forEach(function (a) { var f = byId[a.q].f; per[f] = per[f] || [0, 0]; per[f][1]++; if (a.ok) per[f][0]++; });
    var p = C.pass, pass = true, reasons = [];
    if (p.total && ok / total < p.total) { pass = false; reasons.push('全体の正答率が' + Math.round(p.total * 100) + '％に届いていません'); }
    if (p.each) {
      Object.keys(per).forEach(function (f) {
        if (per[f][0] / per[f][1] < p.each) { pass = false; reasons.push('「' + f + '」が' + Math.round(p.each * 100) + '％に届いていません'); }
      });
    }
    return { total: total, ok: ok, per: per, pass: pass, reasons: reasons };
  }

  // ---------- セッション ----------
  var timerId = null;
  function startSession(mode, ids, label) {
    var order = {};
    ids.forEach(function (id) { order[id] = shuffle([0, 1, 2, 3]); });
    D.session = { mode: mode, label: label, ids: ids, idx: 0, answers: [], order: order, picked: null };
    if (mode === 'mock') { D.session.timeLeft = C.secPerQ * ids.length; D.session.timeTotal = D.session.timeLeft; }
    save();
    renderQuestion();
  }
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
  function startTimer() {
    stopTimer();
    var S = D.session; if (!S || S.mode !== 'mock') return;
    var last = Date.now();
    timerId = setInterval(function () {
      var now = Date.now(); S.timeLeft -= (now - last) / 1000; last = now;
      var el = document.getElementById('np-timer');
      if (el) { el.textContent = '残り ' + fmtTime(S.timeLeft); if (S.timeLeft < 60) el.className = 'np-timer np-timer-low'; }
      if (Math.round(S.timeLeft) % 5 === 0) save();
      if (S.timeLeft <= 0) { S.timeLeft = 0; stopTimer(); finishSession(true); }
    }, 500);
  }

  // ---------- 画面：ホーム ----------
  function renderHome() {
    stopTimer();
    var t = totals();
    var dailyDone = D.daily.last === today();
    var streakAlive = D.daily.last === today() || D.daily.last === today(-1);
    var streak = streakAlive ? D.daily.streak : 0;
    var S = D.session;
    var h = '';
    if (!storageOK) h += '<p class="np-warn">この端末・ブラウザでは記録を保存できない設定になっています（プライベートモードなど）。問題は解けますが、ページを閉じると記録は残りません。</p>';
    h += '<div class="np-stats">' +
      '<div><b>' + t.answered + '</b><span>/ ' + Q.length + '問<br>解いた</span></div>' +
      '<div><b>' + pct(t.lastOk, t.answered) + '％</b><span>最後の回答の<br>正答率</span></div>' +
      '<div><b>' + D.wrong.length + '</b><span>苦手<br>（要復習）</span></div>' +
      '<div><b>' + streak + '日</b><span>毎日10問<br>連続（最高' + D.daily.best + '日）</span></div></div>';
    if (S && S.idx < S.ids.length) {
      h += '<button class="np-btn np-btn-resume" data-act="resume">▶ つづきから（' + esc(S.label) + '・' + (S.idx + 1) + '問目）</button>';
    }
    h += '<div class="np-menu">' +
      '<button class="np-btn np-btn-main" data-act="daily">🐾 毎日10問' + (dailyDone ? '（今日はクリア済み・もう一回もOK）' : '') + '</button>' +
      '<button class="np-btn" data-act="all">1問ずつ練習（全' + Q.length + '問ランダム）</button>' +
      '<button class="np-btn" data-act="wrong"' + (D.wrong.length ? '' : ' disabled') + '>苦手だけやり直す（' + D.wrong.length + '問）</button>' +
      '</div>';
    h += '<h3 class="np-h3">分野別に解く</h3><div class="np-fields">';
    C.fields.forEach(function (f, i) {
      var ids = idsOfField(f.name), a = 0, o = 0;
      ids.forEach(function (id) { var s = D.stats[id]; if (s && s[2] >= 0) { a++; if (s[2] === 1) o++; } });
      h += '<button class="np-btn np-btn-field" data-act="field" data-i="' + i + '"><span>' + esc(f.name) + '</span><small>' + ids.length + '問・解いた' + a + '・正答率' + pct(o, a) + '％</small></button>';
    });
    h += '</div>';
    h += '<h3 class="np-h3">模試（時間制限あり）</h3><div class="np-mock">';
    [10, 30, 100].forEach(function (n) {
      h += '<button class="np-btn np-btn-mock" data-act="mock" data-n="' + n + '">' + n + '問<small>' + fmtTime(C.secPerQ * n) + '</small></button>';
    });
    h += '</div><p class="np-note">' + esc(C.passNote) + '</p>';
    if (D.mocks.length) {
      h += '<h3 class="np-h3">模試の記録（直近' + D.mocks.length + '回）</h3><ul class="np-hist">';
      D.mocks.slice().reverse().forEach(function (m) {
        h += '<li>' + esc(m.d) + '　' + m.n + '問中' + m.c + '問（' + pct(m.c, m.n) + '％）' + (m.pass ? '<span class="np-ok">合格ライン到達</span>' : '<span class="np-ng">あと少し</span>') + '</li>';
      });
      h += '</ul>';
    }
    h += '<button class="np-btn np-btn-reset" data-act="reset">記録をリセットする</button>';
    root.innerHTML = h;
  }

  // ---------- 画面：問題 ----------
  function renderQuestion() {
    var S = D.session;
    if (!S) return renderHome();
    if (S.idx >= S.ids.length) return finishSession(false);
    var q = byId[S.ids[S.idx]], ord = S.order[q.id];
    var h = '<div class="np-qhead"><span>' + esc(S.label) + '　' + (S.idx + 1) + ' / ' + S.ids.length + '</span>';
    if (S.mode === 'mock') h += '<span id="np-timer" class="np-timer">残り ' + fmtTime(S.timeLeft) + '</span>';
    h += '</div><div class="np-bar"><i style="width:' + pct(S.idx, S.ids.length) + '%"></i></div>';
    h += '<div class="np-card"><p class="np-tag">' + esc(q.f) + '</p><p class="np-q">' + esc(q.q) + '</p><div class="np-choices">';
    ord.forEach(function (ci, k) {
      h += '<button class="np-choice" data-act="pick" data-c="' + ci + '"><b>' + 'ABCD'[k] + '</b><span>' + esc(q.c[ci]) + '</span></button>';
    });
    h += '</div><div id="np-feedback"></div></div>';
    h += '<div class="np-qfoot"><button class="np-link" data-act="quit">中断してメニューへ（つづきは保存されます）</button>';
    if (S.mode === 'mock') h += '<button class="np-link" data-act="finish">ここで終了して採点</button>';
    h += '</div>';
    root.innerHTML = h;
    if (S.mode === 'mock') startTimer();
    if (S.picked !== null && S.picked !== undefined && S.mode !== 'mock') showFeedback(S.picked, true);
    var top = document.getElementById('quiz-app'); if (top && top.scrollIntoView && S.idx > 0) top.scrollIntoView({ block: 'start' });
  }

  function pick(ci) {
    var S = D.session; if (!S) return;
    var q = byId[S.ids[S.idx]];
    if (S.picked !== null && S.picked !== undefined) return;
    var ok = ci === q.a;
    S.answers.push({ q: q.id, pick: ci, ok: ok });
    record(q.id, ok);
    if (S.mode === 'mock') { S.idx++; S.picked = null; save(); renderQuestion(); return; }
    S.picked = ci; save();
    showFeedback(ci, false);
  }

  function showFeedback(ci, restoring) {
    var S = D.session, q = byId[S.ids[S.idx]];
    var ok = ci === q.a;
    var btns = root.querySelectorAll('.np-choice');
    for (var i = 0; i < btns.length; i++) {
      var c = +btns[i].getAttribute('data-c'); btns[i].disabled = true;
      if (c === q.a) btns[i].className += ' np-correct';
      else if (c === ci) btns[i].className += ' np-wrong';
    }
    var last = S.idx + 1 >= S.ids.length;
    document.getElementById('np-feedback').innerHTML =
      '<div class="np-fb ' + (ok ? 'np-fb-ok' : 'np-fb-ng') + '"><p class="np-fb-title">' + (ok ? '⭕ 正解！' : '❌ 不正解… 正解は「' + esc(q.c[q.a]) + '」') + '</p>' +
      '<p>' + esc(q.e) + '</p><p class="np-src">根拠：' + esc(q.s) + '</p></div>' +
      '<button class="np-btn np-btn-main" data-act="next">' + (last ? '結果を見る' : '次の問題へ') + '</button>';
    if (!restoring) { var fb = document.getElementById('np-feedback'); if (fb.scrollIntoView) fb.scrollIntoView({ block: 'nearest' }); }
  }

  function next() {
    var S = D.session; if (!S) return;
    S.idx++; S.picked = null; save();
    renderQuestion();
  }

  // ---------- 画面：結果 ----------
  function finishSession(timeUp) {
    stopTimer();
    var S = D.session; if (!S) return renderHome();
    var answered = {}; S.answers.forEach(function (a) { answered[a.q] = 1; });
    var all = S.answers.slice();
    if (S.mode === 'mock') S.ids.forEach(function (id) { if (!answered[id]) all.push({ q: id, pick: -1, ok: false }); });
    if (!all.length) { D.session = null; save(); return renderHome(); }
    var J = judge(all);
    if (S.mode === 'daily' && S.answers.length >= S.ids.length) {
      var t = today();
      if (D.daily.last !== t) {
        D.daily.streak = D.daily.last === today(-1) ? D.daily.streak + 1 : 1;
        D.daily.last = t;
        if (D.daily.streak > D.daily.best) D.daily.best = D.daily.streak;
      }
    }
    if (S.mode === 'mock') {
      D.mocks.push({ d: today(), n: J.total, c: J.ok, pass: J.pass, sec: Math.round(S.timeTotal - S.timeLeft) });
      if (D.mocks.length > 10) D.mocks = D.mocks.slice(-10);
    }
    var done = { mode: S.mode, label: S.label, all: all, J: J, timeUp: timeUp, n: S.ids.length };
    lastDone = done;
    D.session = null; save();
    renderResult(done);
  }

  // nk-fix25-again: 結果画面の「もう一度やる」。同じモードで問題を選び直す（fix-25）
  var lastDone = null;
  function again() {
    var R = lastDone;
    if (!R) return renderHome();
    if (R.mode === 'daily') return startSession('daily', shuffle(dailyIds().slice()), '毎日10問');
    if (R.mode === 'practice') return startSession('practice', shuffle(Q.map(function (q) { return q.id; })), '全問練習');
    if (R.mode === 'wrong') { var w = shuffle(D.wrong.slice()); return w.length ? startSession('wrong', w, '苦手やり直し') : startSession('daily', dailyIds(), '毎日10問'); }
    if (R.mode === 'field') { var ids = shuffle(idsOfField(R.label)); return ids.length ? startSession('field', ids, R.label) : renderHome(); }
    if (R.mode === 'mock') return startSession('mock', mockIds(R.n), '模試' + R.n + '問');
    renderHome();
  }

  function renderResult(R) {
    var J = R.J, h = '<div class="np-card np-result">';
    if (R.timeUp) h += '<p class="np-warn">時間切れです。答えていない問題は不正解として数えています。</p>';
    h += '<p class="np-result-label">' + esc(R.label) + 'の結果</p><p class="np-result-score">' + J.ok + ' / ' + J.total + '問<small>（' + pct(J.ok, J.total) + '％）</small></p>';
    if (R.mode === 'mock') {
      h += J.pass ? '<p class="np-pass">🎉 合格ラインに届きました（このアプリの目安）</p>' : '<p class="np-fail">合格ラインまであと少し！</p>';
      if (J.reasons.length) h += '<ul class="np-reasons">' + J.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>';
      h += '<p class="np-note">' + esc(C.passNote) + '</p>';
    }
    if (R.mode === 'daily' && R.all.length >= 10) h += '<p class="np-pass">🐾 毎日10問クリア！ 連続 ' + D.daily.streak + '日</p>';
    h += '<table class="np-table"><tr><th>分野</th><th>正解</th></tr>';
    fieldNames().forEach(function (f) { if (J.per[f]) h += '<tr><td>' + esc(f) + '</td><td>' + J.per[f][0] + ' / ' + J.per[f][1] + '</td></tr>'; });
    h += '</table>';
    var text = '【' + C.name + ' 100問】' + R.label + 'で' + J.total + '問中' + J.ok + '問正解（' + pct(J.ok, J.total) + '％）でした！ #ネコポケ #' + C.hashtag;
    var url = 'https://x.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(C.url);
    h += '<a class="np-btn np-btn-x" href="' + esc(url) + '" target="_blank" rel="noopener">𝕏 結果をポストする</a>';
    h += '<div class="nk25-retry"><button class="np-btn np-btn-main" data-act="again">🔄 もう一度やる</button>';
    h += '<button class="np-btn" data-act="home">メニューへ</button></div></div>';
    var wrongs = R.all.filter(function (a) { return !a.ok; });
    if (wrongs.length) {
      h += '<h3 class="np-h3">間違えた問題の見直し（' + wrongs.length + '問）</h3>';
      wrongs.forEach(function (a) {
        var q = byId[a.q];
        h += '<div class="np-card np-review"><p class="np-tag">' + esc(q.f) + '</p><p class="np-q">' + esc(q.q) + '</p>' +
          '<p class="np-your">あなたの答え：' + (a.pick >= 0 ? esc(q.c[a.pick]) : '（未回答）') + '</p>' +
          '<p class="np-right">正解：' + esc(q.c[q.a]) + '</p><p>' + esc(q.e) + '</p><p class="np-src">根拠：' + esc(q.s) + '</p></div>';
      });
    }
    root.innerHTML = h;
    if (root.scrollIntoView) root.scrollIntoView({ block: 'start' });
  }

  // ---------- 操作 ----------
  root.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el || el.disabled) return;
    var act = el.getAttribute('data-act');
    if (act === 'daily') startSession('daily', dailyIds(), '毎日10問');
    else if (act === 'all') startSession('practice', shuffle(Q.map(function (q) { return q.id; })), '全問練習');
    else if (act === 'wrong') startSession('wrong', shuffle(D.wrong.slice()), '苦手やり直し');
    else if (act === 'field') { var f = C.fields[+el.getAttribute('data-i')]; startSession('field', shuffle(idsOfField(f.name)), f.name); }
    else if (act === 'mock') { var n = +el.getAttribute('data-n'); startSession('mock', mockIds(n), '模試' + n + '問'); }
    else if (act === 'resume') renderQuestion();
    else if (act === 'pick') pick(+el.getAttribute('data-c'));
    else if (act === 'next') next();
    else if (act === 'quit') { save(); renderHome(); }
    else if (act === 'finish') { if (window.confirm('ここで終了して採点しますか？（答えていない問題は不正解になります）')) finishSession(false); }
    else if (act === 'home') renderHome();
    else if (act === 'again') again();
    else if (act === 'reset') {
      if (window.confirm('この資格の記録（正解数・苦手リスト・連続日数・模試の記録・途中の問題）をすべて消します。元に戻せません。よろしいですか？')) {
        try { window.localStorage.removeItem(KEY); } catch (e) { }
        D = blank(); renderHome();
      }
    }
  });
  window.addEventListener('pagehide', save);
  renderHome();
  window.__npQuiz = { get data() { return D; }, key: KEY };
})();
