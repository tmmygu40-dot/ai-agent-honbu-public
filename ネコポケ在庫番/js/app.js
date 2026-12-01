// ネコポケ在庫番（1台の端末用）本体
const ROLES = {
  owner:   { label: 'オーナー', seeCost: true,  seeWholesale: true,  editItems: true,  editSettings: true },
  manager: { label: '店長',             seeCost: false, seeWholesale: true,  editItems: true,  editSettings: true },
  staff:   { label: '店員',             seeCost: false, seeWholesale: false, editItems: false, editSettings: false, csv: false },
};
const DEFAULTS = {
  role: 'owner', userName: 'わたし', shopName: 'お店',
  currency: 'MMK', currencyLabel: 'チャット', rate: 14, // 1円 = 何チャット
  warnDays: 30, defaultMin: 5, lastSeq: 0, lastSyncAt: 0,
};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const num = v => { const n = Number(String(v ?? '').replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : 0; };
const todayStr = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const daysUntil = ymd => ymd ? Math.round((new Date(ymd + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 86400000) : null;

const App = {
  S: { items: new Map(), costs: new Map(), lots: new Map(), moves: [], shipments: new Map(), settings: {}, lotQty: new Map(), itemQty: new Map() },
  tab: 'home', stockView: 'items', stockFilter: 'all', stockSort: 'name', search: '', rankDays: 30,
  scanMode: 'sale', cart: [],
  get role() { return ROLES[this.S.settings.role] || ROLES.staff; },

  // ---------- 読み込み ----------
  async init() {
    await DB.open();
    await this.loadAll();
    if (!this.S.settings.deviceId) await this.setSetting('deviceId', DB.device + '-' + uid().slice(0, 8));
    document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => this.go(b.dataset.tab));
    $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') this.closeSheet(); });
    window.addEventListener('online', () => this.syncNow(true));
    window.addEventListener('offline', () => this.renderStatus());
    window.addEventListener('hashchange', () => this.checkHash());
    setInterval(() => this.syncNow(true), 15000);
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
    await this.dailyBackup();
    setInterval(() => this.dailyBackup(), 60000); // 開いたまま日付が変わった時も
    this.go('home');
    this.checkHash();
    this.syncNow(true);
  },
  async loadAll() {
    const S = this.S;
    const [items, costs, lots, moves, ships, sets] = await Promise.all(['items', 'costs', 'lots', 'moves', 'shipments', 'settings'].map(s => DB.all(s)));
    S.items = new Map(items.map(x => [x.id, x])); S.costs = new Map(costs.map(x => [x.id, x]));
    S.lots = new Map(lots.map(x => [x.id, x])); S.moves = moves.sort((a, b) => a.at - b.at);
    S.shipments = new Map(ships.map(x => [x.id, x]));
    S.settings = { ...DEFAULTS, ...Object.fromEntries(sets.map(x => [x.key, x.value])) };
    this.recompute();
  },
  recompute() {
    const S = this.S; S.lotQty = new Map(); S.itemQty = new Map();
    S.voids = S.moves.filter(m => m.type === 'restore' && m.from).map(m => [m.from, m.at]);
    for (const m of S.moves) {
      if (!m.lotId) continue;
      S.lotQty.set(m.lotId, (S.lotQty.get(m.lotId) || 0) + m.delta);
      S.itemQty.set(m.itemId, (S.itemQty.get(m.itemId) || 0) + m.delta);
    }
  },
  async setSetting(key, value) { this.S.settings[key] = value; await DB.put('settings', { key, value }); },

  // ---------- 保存（端末に記録 → 送信待ちに積む） ----------
  async save(store, rec) {
    rec.updatedAt = Date.now(); rec.deviceId = this.S.settings.deviceId; rec.updatedBy = this.S.settings.userName;
    await DB.put(store, rec);
    await DB.put('outbox', { id: store + ':' + rec.id, store, recId: rec.id, at: Date.now() });
    const S = this.S;
    if (store === 'moves') { S.moves.push(rec); this.recompute(); }
    else S[store].set(rec.id, rec);
    clearTimeout(this._st); this._st = setTimeout(() => this.syncNow(true), 800);
  },
  async syncNow(quiet) {
    try {
      const r = await Sync.run(this);
      if (r.skipped) { if (!quiet) this.toast('この端末に保存しています'); }
      else {
        if (r.pulled) { await this.loadAll(); this.render(); }
        if (!quiet) this.toast('この端末に保存しました');
      }
    } catch (e) { if (!quiet) this.toast('保存に失敗: ' + e.message); }
    this.renderStatus();
  },
  async renderStatus() {
    const n = (await DB.all('outbox')).length;
    const el = $('#status');
    if (!Sync.online()) { el.className = 'pill off'; el.textContent = '📴 オフライン（この端末に保存）'; }
    else { el.className = 'pill ok'; el.textContent = '✅ この端末に保存済み'; }
    el.onclick = () => this.syncNow(false);
  },

  // ---------- 計算 ----------
  // 「前の日に戻す」で取り消された期間の売上は、売上・ランキングに数えない
  isSale(m) { return m.type === 'sale' && !this.S.voids.some(([a, b]) => m.at >= a && m.at < b); },
  qty(itemId) { return this.S.itemQty.get(itemId) || 0; },
  lotsOf(itemId) {
    return [...this.S.lots.values()].filter(l => l.itemId === itemId && !l.deleted)
      .map(l => ({ ...l, qty: this.S.lotQty.get(l.id) || 0 }))
      .sort((a, b) => (a.expiry || '9999') < (b.expiry || '9999') ? -1 : (a.expiry || '9999') > (b.expiry || '9999') ? 1 : a.receivedAt - b.receivedAt);
  },
  nearestExpiry(itemId) { const l = this.lotsOf(itemId).find(l => l.qty > 0 && l.expiry); return l ? l.expiry : null; },
  items() { return [...this.S.items.values()].filter(i => !i.deleted); },
  minOf(i) { return i.minStock ?? this.S.settings.defaultMin; },
  lowItems() { return this.items().filter(i => this.qty(i.id) <= this.minOf(i)).sort((a, b) => this.qty(a.id) - this.qty(b.id)); },
  expiringLots() {
    const w = num(this.S.settings.warnDays);
    return this.allLots().filter(l => l.qty > 0 && l.expiry && daysUntil(l.expiry) <= w);
  },
  allLots() {
    return [...this.S.lots.values()].filter(l => !l.deleted && this.S.items.has(l.itemId) && !this.S.items.get(l.itemId).deleted)
      .map(l => ({ ...l, qty: this.S.lotQty.get(l.id) || 0, item: this.S.items.get(l.itemId) }))
      .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'));
  },
  findByCode(code) { code = String(code).trim(); return this.items().find(i => i.barcode && i.barcode === code); },
  yen: v => '¥' + Math.round(v).toLocaleString('ja-JP'),
  loc(v) { return Math.round(v).toLocaleString('ja-JP') + ' ' + esc(this.S.settings.currencyLabel || this.S.settings.currency); },
  expBadge(ymd) {
    if (!ymd) return '<span class="badge gray">期限なし</span>';
    const d = daysUntil(ymd);
    if (d < 0) return `<span class="badge red">期限切れ ${esc(ymd)}</span>`;
    if (d <= num(this.S.settings.warnDays)) return `<span class="badge orange">あと${d}日 ${esc(ymd)}</span>`;
    return `<span class="badge gray">${esc(ymd)}</span>`;
  },

  // ---------- 記録する操作 ----------
  async addItem(data) {
    const it = { id: uid(), name: data.name, barcode: data.barcode || '', category: data.category || '', unit: data.unit || '個',
      priceLocal: num(data.priceLocal), wholesaleJpy: num(data.wholesaleJpy), minStock: data.minStock === '' || data.minStock == null ? null : num(data.minStock), createdAt: Date.now() };
    await this.save('items', it);
    if (this.role.seeCost && data.costJpy !== undefined && data.costJpy !== '') await this.save('costs', { id: it.id, costJpy: num(data.costJpy) });
    return it;
  },
  async stockIn(itemId, qty, lotNo, expiry, note) {
    const item = this.S.items.get(itemId); qty = num(qty);
    if (!item || qty <= 0) throw new Error('数を入れてください');
    lotNo = (lotNo || '').trim() || todayStr().replace(/-/g, '');
    let lot = [...this.S.lots.values()].find(l => l.itemId === itemId && l.lotNo === lotNo && (l.expiry || '') === (expiry || '') && !l.deleted);
    if (!lot) { lot = { id: uid(), itemId, lotNo, expiry: expiry || '', receivedAt: Date.now() }; await this.save('lots', lot); }
    await this.save('moves', { id: uid(), type: 'in', itemId, lotId: lot.id, delta: qty, wholesaleJpy: item.wholesaleJpy, rate: num(this.S.settings.rate), at: Date.now(), by: this.S.settings.userName, note: note || '' });
    return lot;
  },
  // 売るときは期限が近いロットから自動で減らす（先入れ先出し）
  async sell(itemId, qty, priceLocal) {
    const item = this.S.items.get(itemId); qty = num(qty);
    let rest = qty; const lots = this.lotsOf(itemId).filter(l => l.qty > 0);
    const sid = uid(); let short = false;
    for (const l of lots) {
      if (rest <= 0) break;
      const n = Math.min(rest, l.qty);
      await this.save('moves', this.saleMove(sid, item, l.id, n, priceLocal)); rest -= n;
    }
    if (rest > 0) { // 在庫が足りなくても売れた事実は記録する（マイナス在庫として表示）
      short = true;
      let lot = this.lotsOf(itemId)[0];
      if (!lot) { lot = { id: uid(), itemId, lotNo: '在庫なしで販売', expiry: '', receivedAt: Date.now() }; await this.save('lots', lot); }
      await this.save('moves', this.saleMove(sid, item, lot.id, rest, priceLocal));
    }
    return { short };
  },
  saleMove(sid, item, lotId, n, priceLocal) {
    return { id: uid(), saleId: sid, type: 'sale', itemId: item.id, lotId, delta: -n, priceLocal: num(priceLocal ?? item.priceLocal), wholesaleJpy: item.wholesaleJpy, rate: num(this.S.settings.rate), at: Date.now(), by: this.S.settings.userName };
  },
  async adjustLot(lotId, newQty, type, note) {
    const lot = this.S.lots.get(lotId); const cur = this.S.lotQty.get(lotId) || 0;
    const delta = type === 'waste' ? -Math.abs(num(newQty)) : num(newQty) - cur;
    if (!delta) return;
    await this.save('moves', { id: uid(), type, itemId: lot.itemId, lotId, delta, rate: num(this.S.settings.rate), at: Date.now(), by: this.S.settings.userName, note: note || '' });
  },

  // ---------- 画面 ----------
  go(tab) {
    if (this.tab === 'scan' && tab !== 'scan') Scanner.stop();
    this.tab = tab;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    this.render(); window.scrollTo(0, 0);
  },
  render() {
    const v = $('#view');
    const f = { home: this.vHome, stock: this.vStock, scan: this.vScan, rank: this.vRank, settings: this.vSettings }[this.tab];
    v.innerHTML = f.call(this);
    if (this.tab === 'scan') this.afterScanRender();
    this.renderStatus();
  },
  vHome() {
    const S = this.S, low = this.lowItems(), exp = this.expiringLots();
    const t0 = new Date(todayStr() + 'T00:00:00').getTime();
    const sales = S.moves.filter(m => this.isSale(m) && m.at >= t0);
    const cnt = sales.reduce((a, m) => a - m.delta, 0), amt = sales.reduce((a, m) => a - m.delta * m.priceLocal, 0);
    const pend = [...S.shipments.values()].filter(s => s.status === 'pending' && !s.deleted);
    return `
    <div class="hello">${esc(S.settings.shopName)}<br><small>いまの人: ${esc(S.settings.userName)}（${esc(this.role.label)}）</small></div>
    <div class="bigbtns">
      <button class="big sale" onclick="App.scanMode='sale';App.go('scan')">🧾<br>売れた</button>
      <button class="big in" onclick="App.scanMode='in';App.go('scan')">📥<br>入荷した</button>
    </div>
    <div class="card"><h3>今日の売上</h3><div class="kpi">${cnt}点・${this.loc(amt)}</div>
      <small>（約${this.yen(amt / (num(S.settings.rate) || 1))}）</small></div>
    ${pend.length ? `<div class="card warn"><h3>📦 入荷予定 ${pend.length}件</h3>${pend.map(s => `<div class="row" onclick="App.openShipment('${s.id}')"><b>${esc(s.title)}</b><span>${s.lines.reduce((a, l) => a + num(l.qty), 0)}点 ›</span></div>`).join('')}</div>` : ''}
    <div class="card ${low.length ? 'alert' : ''}"><h3>⚠️ 残りが少ない ${low.length}件</h3>
      ${low.length ? low.slice(0, 6).map(i => `<div class="row" onclick="App.openItem('${i.id}')"><span>${esc(i.name)}</span><b class="${this.qty(i.id) <= 0 ? 'red' : ''}">残り${this.qty(i.id)}${esc(i.unit)}</b></div>`).join('') : '<p class="muted">少ない商品はありません</p>'}
      ${low.length > 6 ? `<button class="link" onclick="App.stockFilter='low';App.go('stock')">ぜんぶ見る</button>` : ''}</div>
    <div class="card ${exp.length ? 'alert' : ''}"><h3>⏰ 賞味期限が近い（${esc(S.settings.warnDays)}日以内） ${exp.length}件</h3>
      ${exp.length ? exp.slice(0, 6).map(l => `<div class="row" onclick="App.openItem('${l.itemId}')"><span>${esc(l.item.name)}<br><small>ロット ${esc(l.lotNo)}・${l.qty}${esc(l.item.unit)}</small></span>${this.expBadge(l.expiry)}</div>`).join('') : '<p class="muted">期限が近い商品はありません</p>'}
      ${exp.length > 6 ? `<button class="link" onclick="App.stockView='lots';App.go('stock')">ぜんぶ見る</button>` : ''}</div>
    ${this.items().length ? '' : `<div class="card"><h3>はじめに</h3><p>まだ商品がありません。「設定」→「お試しデータを入れる」で動きを試せます。</p><button class="btn" onclick="App.loadSample()">お試しデータを入れる</button></div>`}`;
  },
  vStock() {
    const q = this.search.toLowerCase();
    const seg = `<div class="seg"><button class="${this.stockView === 'items' ? 'on' : ''}" onclick="App.stockView='items';App.render()">商品ごと</button><button class="${this.stockView === 'lots' ? 'on' : ''}" onclick="App.stockView='lots';App.render()">期限・ロット順</button></div>`;
    const sbox = `<input class="search" id="q" placeholder="🔍 商品名・バーコードで探す" value="${esc(this.search)}" oninput="App.search=this.value;App.renderList()">`;
    if (this.stockView === 'lots') return seg + sbox + `<div id="list">${this.lotsList(q)}</div>`;
    const chips = [['all', 'ぜんぶ'], ['low', '少ない'], ['exp', '期限近い']].map(([k, l]) => `<button class="chip ${this.stockFilter === k ? 'on' : ''}" onclick="App.stockFilter='${k}';App.render()">${l}</button>`).join('');
    const sorts = [['name', '名前順'], ['qty', '少ない順'], ['exp', '期限が近い順'], ['sold', '売れてる順']].map(([k, l]) => `<option value="${k}" ${this.stockSort === k ? 'selected' : ''}>${l}</option>`).join('');
    return seg + sbox + `<div class="chips">${chips}<select onchange="App.stockSort=this.value;App.render()">${sorts}</select></div>
      <button class="btn wide" onclick="App.openItemForm()">＋ 商品を登録</button>
      <div id="list">${this.itemsList(q)}</div>`;
  },
  renderList() { const el = $('#list'); if (el) el.innerHTML = this.stockView === 'lots' ? this.lotsList(this.search.toLowerCase()) : this.itemsList(this.search.toLowerCase()); },
  itemsList(q) {
    const w = num(this.S.settings.warnDays);
    let list = this.items().filter(i => !q || i.name.toLowerCase().includes(q) || (i.barcode || '').includes(q) || (i.category || '').toLowerCase().includes(q));
    if (this.stockFilter === 'low') list = list.filter(i => this.qty(i.id) <= this.minOf(i));
    if (this.stockFilter === 'exp') list = list.filter(i => { const e = this.nearestExpiry(i.id); return e && daysUntil(e) <= w; });
    const sold = this.soldMap(30);
    const key = { name: (a, b) => a.name.localeCompare(b.name, 'ja'), qty: (a, b) => this.qty(a.id) - this.qty(b.id),
      exp: (a, b) => (this.nearestExpiry(a.id) || '9999').localeCompare(this.nearestExpiry(b.id) || '9999'),
      sold: (a, b) => (sold.get(b.id)?.qty || 0) - (sold.get(a.id)?.qty || 0) }[this.stockSort];
    list.sort(key);
    if (!list.length) return '<p class="muted center">該当する商品がありません</p>';
    return list.map(i => { const qn = this.qty(i.id), low = qn <= this.minOf(i);
      return `<div class="item" onclick="App.openItem('${i.id}')"><div><b>${esc(i.name)}</b><br><small>${esc(i.category)} ${esc(i.barcode)}</small><br>${this.expBadge(this.nearestExpiry(i.id))}</div>
      <div class="qty ${qn <= 0 ? 'red' : low ? 'orange' : ''}">${qn}<small>${esc(i.unit)}</small>${low ? '<br><small>少ない</small>' : ''}</div></div>`; }).join('');
  },
  lotsList(q) {
    const lots = this.allLots().filter(l => l.qty !== 0 && (!q || l.item.name.toLowerCase().includes(q) || (l.item.barcode || '').includes(q)));
    if (!lots.length) return '<p class="muted center">在庫のあるロットがありません</p>';
    return '<p class="muted">賞味期限が近い順です。上から先に売りましょう。</p>' + lots.map(l => `<div class="item" onclick="App.openItem('${l.itemId}')"><div><b>${esc(l.item.name)}</b><br><small>ロット ${esc(l.lotNo)}</small><br>${this.expBadge(l.expiry)}</div><div class="qty ${l.qty < 0 ? 'red' : ''}">${l.qty}<small>${esc(l.item.unit)}</small></div></div>`).join('');
  },
  vScan() {
    const sale = this.scanMode === 'sale';
    const total = this.cart.reduce((a, c) => a + c.qty * c.price, 0);
    return `<div class="seg big2"><button class="${sale ? 'on sale' : ''}" onclick="App.setScanMode('sale')">🧾 売る</button><button class="${!sale ? 'on in' : ''}" onclick="App.setScanMode('in')">📥 入荷する</button></div>
    <div class="cam hidden" id="camBox"><video id="video" muted playsinline></video><div id="camInfo" class="caminfo">下のボタンでカメラを起動</div></div>
    <div class="row2"><button class="btn" id="camBtn" onclick="App.toggleCam()">📷 カメラで読む</button></div>
    <div class="row2"><input id="code" inputmode="numeric" placeholder="バーコードを手で入力 / 商品名" onkeydown="if(event.key==='Enter')App.manualCode()"><button class="btn sm" onclick="App.manualCode()">決定</button></div>
    <div id="suggest"></div>
    ${sale ? `<div class="card"><h3>お会計</h3>${this.cart.length ? this.cart.map((c, k) => `<div class="cartrow"><span>${esc(c.name)}<br><small>${this.loc(c.price)}</small></span>
      <span class="stepper"><button onclick="App.cartAdd(${k},-1)">−</button><b>${c.qty}</b><button onclick="App.cartAdd(${k},1)">＋</button></span></div>`).join('') +
      `<div class="total">合計 ${this.loc(total)}<br><small>約${this.yen(total / (num(this.S.settings.rate) || 1))}</small></div>
      <button class="btn wide sale" onclick="App.checkout()">✅ 売れたとして記録</button><button class="link" onclick="App.cart=[];App.render()">カートを空にする</button>`
      : '<p class="muted">商品のバーコードを読むと、ここに入ります</p>'}</div>` :
      '<p class="muted center">入荷する商品のバーコードを読むか、名前で探してください</p>'}`;
  },
  setScanMode(m) { this.scanMode = m; Scanner.stop(); this.render(); },
  afterScanRender() {
    const inp = $('#code'); if (inp) inp.oninput = () => this.suggest(inp.value);
  },
  suggest(v) {
    const el = $('#suggest'); v = v.trim().toLowerCase();
    if (!v || /^\d{6,}$/.test(v)) { el.innerHTML = ''; return; }
    const hits = this.items().filter(i => i.name.toLowerCase().includes(v)).slice(0, 6);
    el.innerHTML = hits.map(i => `<div class="row sug" onclick="App.pick('${i.id}')"><span>${esc(i.name)}</span><span>残り${this.qty(i.id)} ›</span></div>`).join('');
  },
  async toggleCam() {
    const btn = $('#camBtn');
    if (btn.dataset.on) { Scanner.stop(); btn.dataset.on = ''; btn.textContent = '📷 カメラで読む'; $('#camBox').classList.add('hidden'); return; }
    try {
      btn.dataset.on = '1'; btn.textContent = '⏹ カメラを止める'; $('#camBox').classList.remove('hidden');
      await Scanner.start($('#video'), code => this.onCode(code), msg => { $('#camInfo').textContent = msg; });
    } catch (e) { btn.dataset.on = ''; btn.textContent = '📷 カメラで読む'; $('#camInfo').textContent = 'カメラが使えません: ' + e.message; }
  },
  manualCode() { const v = $('#code').value.trim(); if (!v) return; const it = this.findByCode(v) || this.items().find(i => i.name === v); if (it) this.pick(it.id); else this.onCode(v); $('#code').value = ''; $('#suggest').innerHTML = ''; },
  onCode(code) {
    const it = this.findByCode(code);
    if (!it) { this.openItemForm(null, code); this.toast('まだ登録されていない商品です。登録してください'); return; }
    this.pick(it.id);
  },
  pick(id) {
    const it = this.S.items.get(id); if (!it) return;
    if (this.scanMode === 'sale') {
      const c = this.cart.find(c => c.itemId === id);
      if (c) c.qty++; else this.cart.push({ itemId: id, name: it.name, price: it.priceLocal, qty: 1 });
      this.toast(`${it.name} を追加`);
      const on = $('#camBtn')?.dataset.on; this.renderCartOnly(on);
    } else this.openStockIn(id);
  },
  renderCartOnly(camOn) {
    if (camOn) { // カメラを止めずに会計欄だけ更新
      const tmp = document.createElement('div'); tmp.innerHTML = this.vScan();
      const cards = tmp.querySelectorAll('.card'); const cur = document.querySelectorAll('#view .card');
      if (cards.length && cur.length) cur[cur.length - 1].replaceWith(cards[cards.length - 1]);
    } else this.render();
  },
  cartAdd(k, d) { const c = this.cart[k]; c.qty += d; if (c.qty <= 0) this.cart.splice(k, 1); this.renderCartOnly($('#camBtn')?.dataset.on); },
  async checkout() {
    let short = [];
    for (const c of this.cart) { const r = await this.sell(c.itemId, c.qty, c.price); if (r.short) short.push(c.name); }
    const n = this.cart.reduce((a, c) => a + c.qty, 0); this.cart = [];
    this.toast(`${n}点の売上を記録しました` + (short.length ? `（在庫より多く売れた: ${short.join('、')}）` : ''));
    this.render();
  },
  vRank() {
    const S = this.S, d = this.rankDays, since = d ? Date.now() - d * 86400000 : 0;
    const map = this.soldMap(d);
    const rows = [...map.values()].sort((a, b) => b.qty - a.qty);
    const sales = S.moves.filter(m => this.isSale(m) && m.at >= since);
    const rev = sales.reduce((a, m) => a - m.delta * m.priceLocal, 0);
    const revJpy = sales.reduce((a, m) => a - m.delta * m.priceLocal / (m.rate || 1), 0);
    const buyLoc = sales.reduce((a, m) => a - m.delta * (m.wholesaleJpy || 0) * (m.rate || 0), 0);
    const ins = S.moves.filter(m => m.type === 'in' && m.at >= since);
    const ownerProfit = ins.reduce((a, m) => a + m.delta * ((m.wholesaleJpy || 0) - (S.costs.get(m.itemId)?.costJpy || 0)), 0);
    const chips = [[7, '7日'], [30, '30日'], [90, '90日'], [0, 'ぜんぶ']].map(([k, l]) => `<button class="chip ${d === k ? 'on' : ''}" onclick="App.rankDays=${k};App.render()">${l}</button>`).join('');
    return `<div class="chips">${chips}</div>
    <div class="card"><h3>売上のまとめ</h3>
      <div class="row"><span>売上</span><b>${this.loc(rev)}</b></div>
      <div class="row"><span>円にすると（売った日のレート）</span><b>${this.yen(revJpy)}</b></div>
      ${this.role.seeWholesale ? `<div class="row"><span>お店のもうけ（売上−買取額）</span><b>${this.loc(rev - buyLoc)}</b></div><div class="row"><span>　円にすると</span><b>${this.yen(revJpy - sales.reduce((a, m) => a - m.delta * (m.wholesaleJpy || 0), 0))}</b></div>` : ''}
      ${this.role.seeCost ? `<div class="row"><span>仕入れとの差額（卸値−仕入れ値×入荷数）</span><b>${this.yen(ownerProfit)}</b></div>` : ''}
    </div>
    <h3 class="pad">🏆 売れ筋ランキング</h3>
    ${rows.length ? rows.map((r, k) => `<div class="item" onclick="App.openItem('${r.id}')"><div><span class="rank r${k + 1}">${k + 1}</span><b>${esc(r.name)}</b><br><small>${this.loc(r.rev)}・残り${this.qty(r.id)}</small></div><div class="qty">${r.qty}<small>個</small></div></div>`).join('') : '<p class="muted center">この期間の売上はまだありません</p>'}`;
  },
  soldMap(days) {
    const since = days ? Date.now() - days * 86400000 : 0, map = new Map();
    for (const m of this.S.moves) {
      if (!this.isSale(m) || m.at < since) continue;
      const it = this.S.items.get(m.itemId); if (!it || it.deleted) continue;
      const r = map.get(m.itemId) || { id: m.itemId, name: it.name, qty: 0, rev: 0 };
      r.qty -= m.delta; r.rev -= m.delta * m.priceLocal; map.set(m.itemId, r);
    }
    return map;
  },
  vSettings() {
    const S = this.S.settings, r = this.role, dis = r.editSettings ? '' : 'disabled';
    return `<div class="card"><h3>👤 この端末の利用者</h3>
      <p class="muted">いまは1台のスマートフォン（このブラウザ）だけで動きます。記録・仕入れ値・バックアップは、すべてこの端末の中に保存されます。同じデータを他の人の端末から隠したり、ネット上で共有したりする機能は、まだ付いていません。</p>
      <label>名前<input value="${esc(S.userName)}" onchange="App.setSetting('userName',this.value)"></label></div>
    <div class="card"><h3>💱 お金とレート</h3>
      <label>お店の名前<input ${dis} value="${esc(S.shopName)}" onchange="App.setSetting('shopName',this.value)"></label>
      <label>現地のお金（記号）<input ${dis} value="${esc(S.currency)}" onchange="App.setSetting('currency',this.value)"></label>
      <label>呼び方<input ${dis} value="${esc(S.currencyLabel)}" onchange="App.setSetting('currencyLabel',this.value)"></label>
      <label>レート：1円 ＝<input ${dis} type="number" step="0.01" value="${esc(S.rate)}" onchange="App.setSetting('rate',Number(this.value));App.toast('レートを変えました。これからの記録に使います')"> ${esc(S.currencyLabel)}</label>
      <p class="muted">売った時のレートは記録ごとに残るので、あとでレートを変えても過去のもうけは変わりません。</p></div>
    <div class="card"><h3>🔔 お知らせの基準</h3>
      <label>賞味期限が何日前から知らせる<input ${dis} type="number" value="${esc(S.warnDays)}" onchange="App.setSetting('warnDays',Number(this.value))"></label>
      <label>「少ない」とする数（商品ごとに決めていない時）<input ${dis} type="number" value="${esc(S.defaultMin)}" onchange="App.setSetting('defaultMin',Number(this.value))"></label></div>
    <div class="card"><h3>💾 この端末への保存</h3>
      <p>記録は、このスマートフォン（ブラウザ）の中に保存されます。今は他の端末やネット上の口座へ送る機能はありません。あとから複数端末の同期を足せるよう、保存の形だけ揃えてあります。<br>保存先: ${esc(Sync.backend.name)}<br>この端末: ${esc(DB.device)}</p>
      <button class="btn wide" onclick="App.syncNow(false)">🔄 保存を確認する</button></div>
    ${r.editSettings ? `<div class="card"><h3>🛟 前の日に戻す</h3>
      <p>毎日、自動でバックアップを取っています（30日分）。まちがえて消した・数がおかしくなった時に、前の日の状態に戻せます。</p>
      <button class="btn wide" onclick="App.openBackups()">🛟 前の日に戻す</button></div>` : ''}
    <div class="card"><h3>🧪 お試し</h3>
      <button class="btn wide" onclick="App.loadSample()">お試しデータを入れる</button>
      <button class="btn wide danger" onclick="App.wipe()">この端末のデータを全部消す</button></div>
    <p class="muted center">ネコポケ在庫番 試作版 v0.1・猫ポケ工場</p>`;
  },

  // ---------- シート（下から出る画面） ----------
  sheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').classList.remove('hidden'); },
  closeSheet() { $('#sheet').classList.add('hidden'); },
  toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.add('hidden'), 2600); },
  openItem(id) {
    const i = this.S.items.get(id), r = this.role; if (!i) return;
    const cost = this.S.costs.get(id)?.costJpy, rate = num(this.S.settings.rate) || 1;
    const lots = this.lotsOf(id).filter(l => l.qty !== 0);
    const hist = this.S.moves.filter(m => m.itemId === id && m.delta).slice(-8).reverse();
    const T = { in: '入荷', sale: '販売', adjust: '数を直す', waste: '廃棄', restore: '前の日に戻す' };
    this.sheet(`<h2>${esc(i.name)}</h2><p class="muted">${esc(i.category)} ${esc(i.barcode)}</p>
      <div class="qtybig">在庫 ${this.qty(id)}${esc(i.unit)}<small>（少ない基準 ${this.minOf(i)}）</small></div>
      <div class="card"><div class="row"><span>売値</span><b>${this.loc(i.priceLocal)}（約${this.yen(i.priceLocal / rate)}）</b></div>
      ${r.seeWholesale ? `<div class="row"><span>お店の買取額（卸値）</span><b>${this.yen(i.wholesaleJpy)}</b></div><div class="row"><span>お店のもうけ/1個</span><b>${this.loc(i.priceLocal - i.wholesaleJpy * rate)}</b></div>` : ''}
      ${r.seeCost ? `<div class="row"><span>仕入れ値（円・この端末に保存）</span><b>${cost != null ? this.yen(cost) : '未入力'}</b></div><div class="row"><span>仕入れとの差額/1個</span><b>${cost != null ? this.yen(i.wholesaleJpy - cost) : '-'}</b></div>` : ''}</div>
      <h3>ロット（期限が近い順）</h3>${lots.length ? lots.map(l => `<div class="lot"><div>${this.expBadge(l.expiry)}<br><small>ロット ${esc(l.lotNo)}</small></div><b>${l.qty}</b>
        <span><button class="btn sm" onclick="App.askAdjust('${l.id}')">数を直す</button><button class="btn sm danger" onclick="App.askWaste('${l.id}')">廃棄</button></span></div>`).join('') : '<p class="muted">在庫なし</p>'}
      <div class="row2"><button class="btn in" onclick="App.openStockIn('${id}')">📥 入荷</button><button class="btn sale" onclick="App.quickSale('${id}')">🧾 1個売れた</button></div>
      ${r.editItems ? `<button class="btn wide" onclick="App.openItemForm('${id}')">✏️ 商品の情報を直す</button>` : ''}
      <h3>最近の記録</h3>${hist.map(m => `<div class="row"><span>${new Date(m.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} ${T[m.type] || m.type}<br><small>${esc(m.by || '')}</small></span><b>${m.delta > 0 ? '+' : ''}${m.delta}</b></div>`).join('') || '<p class="muted">なし</p>'}
      <button class="btn wide ghost" onclick="App.closeSheet()">閉じる</button>`);
  },
  async quickSale(id) { const r = await this.sell(id, 1); this.toast('1個売れたと記録しました' + (r.short ? '（在庫がマイナスです）' : '')); this.openItem(id); this.render(); },
  async askAdjust(lotId) { const v = prompt('実際に数えた数を入れてください', this.S.lotQty.get(lotId) || 0); if (v === null) return; await this.adjustLot(lotId, v, 'adjust', '棚卸し'); const l = this.S.lots.get(lotId); this.openItem(l.itemId); this.render(); this.toast('数を直しました'); },
  async askWaste(lotId) { const v = prompt('廃棄する数（期限切れ・破損など）', 1); if (v === null) return; await this.adjustLot(lotId, v, 'waste', '廃棄'); const l = this.S.lots.get(lotId); this.openItem(l.itemId); this.render(); this.toast('廃棄を記録しました'); },
  openItemForm(id, barcode) {
    const i = id ? this.S.items.get(id) : null, r = this.role;
    if (i && !r.editItems) return this.toast('店員さんは商品の情報を直せません');
    const cost = i ? this.S.costs.get(i.id)?.costJpy : '';
    const rate = num(this.S.settings.rate) || 1;
    this.sheet(`<h2>${i ? '商品を直す' : '商品を登録'}</h2>
      <label>商品名 *<input id="f_name" value="${esc(i?.name || '')}" placeholder="例: 焼き海苔 全形10枚"></label>
      <label>バーコード<div class="row2"><input id="f_barcode" inputmode="numeric" value="${esc(i?.barcode || barcode || '')}"></div></label>
      <label>分類<input id="f_category" value="${esc(i?.category || '')}" placeholder="例: 海苔・ふりかけ" list="cats"></label>
      <datalist id="cats">${[...new Set(this.items().map(x => x.category).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      <label>単位<input id="f_unit" value="${esc(i?.unit || '個')}"></label>
      <label>売値（${esc(this.S.settings.currencyLabel)}）<input id="f_priceLocal" type="number" value="${esc(i?.priceLocal ?? '')}" placeholder="例: ${300 * rate}"></label>
      ${r.seeWholesale ? `<label>お店の買取額・卸値（円）<input id="f_wholesaleJpy" type="number" value="${esc(i?.wholesaleJpy ?? '')}" placeholder="例: 200"></label>` : ''}
      ${r.seeCost ? `<label>仕入れ値（円・この端末に保存）<input id="f_costJpy" type="number" value="${esc(cost ?? '')}" placeholder="例: 100"></label>` : ''}
      <label>「少ない」と知らせる数（空なら${this.S.settings.defaultMin}）<input id="f_minStock" type="number" value="${esc(i?.minStock ?? '')}"></label>
      ${!i ? `<h3>最初の在庫（なければ空のまま）</h3><label>数<input id="f_qty" type="number"></label><label>賞味期限<input id="f_expiry" type="date"></label><label>ロット番号<input id="f_lot" placeholder="空なら今日の日付"></label>` : ''}
      <button class="btn wide in" onclick="App.submitItem(${i ? `'${i.id}'` : 'null'})">保存</button>
      <button type="button" class="btn wide ghost btn-np-clear" data-np-clear="v1" data-np-clear-scope="#sheet">入力をクリア</button>
      ${i ? `<button class="btn wide danger" onclick="App.deleteItem('${i.id}')">この商品を消す</button>` : ''}
      <button class="btn wide ghost" onclick="App.closeSheet()">やめる</button>`);
  },
  async submitItem(id) {
    const g = k => { const e = $('#f_' + k); return e ? e.value.trim() : undefined; };
    const name = g('name'); if (!name) return this.toast('商品名を入れてください');
    const bc = g('barcode'); const dup = bc && this.findByCode(bc);
    if (dup && dup.id !== id) return this.toast('このバーコードはもう「' + dup.name + '」で登録されています');
    if (id) {
      const i = { ...this.S.items.get(id), name, barcode: bc, category: g('category'), unit: g('unit') || '個', priceLocal: num(g('priceLocal')), minStock: g('minStock') === '' ? null : num(g('minStock')) };
      if (g('wholesaleJpy') !== undefined) i.wholesaleJpy = num(g('wholesaleJpy'));
      await this.save('items', i);
      if (this.role.seeCost && g('costJpy') !== undefined && g('costJpy') !== '') await this.save('costs', { id, costJpy: num(g('costJpy')) });
      this.toast('保存しました'); this.openItem(id);
    } else {
      const it = await this.addItem({ name, barcode: bc, category: g('category'), unit: g('unit'), priceLocal: g('priceLocal'), wholesaleJpy: g('wholesaleJpy'), costJpy: g('costJpy'), minStock: g('minStock') });
      if (num(g('qty')) > 0) await this.stockIn(it.id, g('qty'), g('lot'), g('expiry'));
      this.toast('登録しました'); this.closeSheet();
      if (this.tab === 'scan') { this.pick(it.id); }
    }
    this.render();
  },
  async deleteItem(id) { if (!confirm('この商品を消しますか？（記録は残ります）')) return; await this.save('items', { ...this.S.items.get(id), deleted: true }); this.closeSheet(); this.render(); this.toast('消しました'); },
  openStockIn(id) {
    const i = this.S.items.get(id);
    this.sheet(`<h2>📥 入荷: ${esc(i.name)}</h2><p>いまの在庫 ${this.qty(id)}${esc(i.unit)}</p>
      <label>入荷した数 *<div class="stepper big"><button onclick="App.step('#in_qty',-1)">−</button><input id="in_qty" type="number" value="1" inputmode="numeric"><button onclick="App.step('#in_qty',1)">＋</button><button onclick="App.step('#in_qty',10)">+10</button></div></label>
      <label>賞味期限<input id="in_exp" type="date"></label>
      <label>ロット番号（空なら今日の日付）<input id="in_lot"></label>
      <button class="btn wide in" onclick="App.submitStockIn('${id}')">入荷を記録</button>
      <button type="button" class="btn wide ghost btn-np-clear" data-np-clear="v1" data-np-clear-scope="#sheet">入力をクリア</button>
      <button class="btn wide ghost" onclick="App.closeSheet()">やめる</button>`);
  },
  step(sel, d) { const e = $(sel); e.value = Math.max(0, num(e.value) + d); },
  async submitStockIn(id) {
    try { await this.stockIn(id, $('#in_qty').value, $('#in_lot').value, $('#in_exp').value); this.closeSheet(); this.toast('入荷を記録しました'); this.render(); }
    catch (e) { this.toast(e.message); }
  },
  async switchRole(k) {
    while (Sync.busy) await new Promise(r => setTimeout(r, 50));
    await this.syncNow(true);
    await this.setSetting('role', k);
    await this.setSetting('userName', { owner: 'わたし', manager: '店長', staff: '店員' }[k] || this.S.settings.userName);
    // 1台運用では仕入れ値を消さない（他の端末から隠せるわけではない）
    this.cart = []; this.render(); this.toast('名前の表示を変えました');
  },

  // ---------- 運び屋計算機との連携 ----------
  // 形式: DESIGN.md「運び屋計算機との連携」参照（nekopoke-carry-v1）
  parseCarry(text) {
    text = text.trim();
    if (text.startsWith('{')) {
      const j = JSON.parse(text);
      if (j.format !== 'nekopoke-carry-v1') throw new Error('形式が違います（nekopoke-carry-v1 ではありません）');
      return { title: j.title || `運び屋 ${j.date || todayStr()}`, date: j.date || todayStr(), rate: j.rate, lines: (j.items || []).map(x => ({ barcode: String(x.barcode || ''), name: x.name, qty: num(x.qty), costJpy: x.cost_jpy, wholesaleJpy: x.wholesale_jpy, priceLocal: x.price_local, lotNo: x.lot || '', expiry: x.expiry || '' })) };
    }
    throw new Error('形式が違います');
  },
  async importCarryText(text) {
    try {
      const c = this.parseCarry(text);
      if (!c.lines.length) throw new Error('商品が入っていません');
      await this.snapshot('before', '運び屋リストを取り込む前');
      // 仕入れ値は入荷予定には残さず、オーナーの costs にだけ入れる
      const lines = [];
      for (const l of c.lines) {
        let it = (l.barcode && this.findByCode(l.barcode)) || this.items().find(i => i.name === l.name);
        if (!it) it = await this.addItem({ name: l.name, barcode: l.barcode, priceLocal: l.priceLocal, wholesaleJpy: l.wholesaleJpy, costJpy: l.costJpy });
        else if (this.role.seeCost && l.costJpy != null && l.costJpy !== '') await this.save('costs', { id: it.id, costJpy: num(l.costJpy) });
        lines.push({ itemId: it.id, name: l.name, qty: l.qty, lotNo: l.lotNo, expiry: l.expiry });
      }
      const s = { id: uid(), title: c.title, date: c.date, lines, status: 'pending', source: 'carry-calculator' };
      await this.save('shipments', s);
      location.hash = ''; this.toast('入荷予定に入れました。お店に届いたら「入荷する」を押してください');
      this.go('home'); this.openShipment(s.id);
    } catch (e) { this.toast('取り込めません: ' + e.message); }
  },
  checkHash() {
    const h = location.hash;
    if (h.startsWith('#carry=')) {
      try { const b = h.slice(7).replace(/-/g, '+').replace(/_/g, '/'); const txt = new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0))); this.importCarryText(txt); }
      catch (e) { this.toast('リンクの中身が読めません'); }
    }
  },
  openShipment(id) {
    const s = this.S.shipments.get(id);
    this.sheet(`<h2>📦 ${esc(s.title)}</h2><p class="muted">${s.status === 'pending' ? 'まだ入荷していません' : '入荷ずみ'}</p>
      ${s.lines.map(l => `<div class="row"><span>${esc(l.name)}<br><small>${l.expiry ? '期限 ' + esc(l.expiry) : ''} ${l.lotNo ? 'ロット ' + esc(l.lotNo) : ''}</small></span><b>${l.qty}</b></div>`).join('')}
      ${s.status === 'pending' ? `<button class="btn wide in" onclick="App.receiveShipment('${id}')">✅ お店に届いた（全部入荷する）</button><button class="btn wide danger" onclick="App.cancelShipment('${id}')">この予定を消す</button>` : ''}
      <button class="btn wide ghost" onclick="App.closeSheet()">閉じる</button>`);
  },
  async receiveShipment(id) {
    const s = this.S.shipments.get(id);
    await this.snapshot('before', '「' + s.title + '」を入荷する前');
    for (const l of s.lines) if (l.qty > 0) await this.stockIn(l.itemId, l.qty, l.lotNo, l.expiry, s.title);
    await this.save('shipments', { ...s, status: 'received', receivedAt: Date.now() });
    this.closeSheet(); this.render(); this.toast('入荷しました');
  },
  async cancelShipment(id) { if (!confirm('消しますか？')) return; await this.save('shipments', { ...this.S.shipments.get(id), deleted: true, status: 'cancelled' }); this.closeSheet(); this.render(); },


  // ---------- 毎日の自動バックアップ と 前の日に戻す ----------
  KEEP_DAYS: 30,
  async snapshot(kind, label) {
    const data = {};
    for (const st of ['items', 'costs', 'lots', 'moves', 'shipments']) data[st] = await DB.all(st);
    const id = kind === 'daily' ? 'daily-' + todayStr() : 'before-' + Date.now();
    const b = { id, kind, label, at: Date.now(), day: todayStr(), itemCount: data.items.filter(i => !i.deleted).length,
      stock: data.moves.filter(m => m.lotId).reduce((a, m) => a + m.delta, 0), data };
    await DB.put('backups', b); await this.pruneBackups(); return b;
  },
  async pruneBackups() {
    const all = await DB.all('backups'); const limit = todayStr(new Date(Date.now() - this.KEEP_DAYS * 86400000));
    const befores = all.filter(b => b.kind !== 'daily').sort((a, b) => b.at - a.at);
    for (const b of all) if (b.day < limit || (b.kind !== 'daily' && befores.indexOf(b) >= 20)) await DB.del('backups', b.id);
  },
  async dailyBackup() { if (!(await DB.get('backups', 'daily-' + todayStr()))) await this.snapshot('daily', 'その日の朝（自動）'); },
  async openBackups() {
    const list = (await DB.all('backups')).sort((a, b) => b.at - a.at);
    const W = '日月火水木金土';
    const when = b => { const d = new Date(b.at); return `${d.getMonth() + 1}月${d.getDate()}日（${W[d.getDay()]}）` + (b.kind === 'daily' ? '' : ' ' + d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })); };
    this.sheet(`<h2>🛟 前の日に戻す</h2>
      <p>戻したい日を選んでください。商品と在庫の数が、その時の状態に戻ります。</p>
      <p class="muted">・戻す前の今の状態も自動で残すので、まちがえても元に戻せます。<br>・毎日のバックアップは30日分あります。</p>
      ${list.map(b => `<div class="lot"><div><b>${when(b)}</b><br><small>${esc(b.label)}・商品${b.itemCount}種・在庫${b.stock}個</small></div>
        <button class="btn sm in" onclick="App.askRestore('${b.id}')">この日に戻す</button></div>`).join('') || '<p class="muted">まだバックアップがありません</p>'}
      <button class="btn wide ghost" onclick="App.closeSheet()">閉じる</button>`);
  },
  async askRestore(id) {
    const b = await DB.get('backups', id);
    if (!confirm(`${new Date(b.at).toLocaleString('ja-JP')} の状態に戻します。よいですか？\n（今の状態も自動で残します）`)) return;
    await this.restore(id); this.closeSheet(); this.render(); this.toast('戻しました');
  },
  // 戻し方: データを丸ごと上書きせず「差分を新しい記録として足す」。
  // こうすると他の端末やクラウドにも同じように伝わり、同期でまた元に戻ってしまうことがない。
  async restore(id) {
    const b = await DB.get('backups', id), d = b.data;
    await this.snapshot('before', '前の日に戻す前');
    const strip = o => { const { updatedAt, deviceId, updatedBy, ...r } = o; return JSON.stringify(r); };
    const put = async (st, list, curMap) => {
      const snap = new Map(list.map(x => [x.id, x]));
      for (const cur of curMap.values()) if (!snap.has(cur.id) && !cur.deleted && st !== 'costs') await this.save(st, { ...cur, deleted: true, ...(st === 'shipments' ? { status: 'cancelled' } : {}) });
      for (const x of list) { const cur = curMap.get(x.id); if (!cur || strip(cur) !== strip(x)) await this.save(st, { ...x }); }
    };
    await put('items', d.items, this.S.items);
    await put('lots', d.lots, this.S.lots);
    await put('shipments', d.shipments, this.S.shipments);
    if (this.role.seeCost) await put('costs', d.costs, this.S.costs);
    const snapQty = new Map(); for (const m of d.moves) if (m.lotId) snapQty.set(m.lotId, (snapQty.get(m.lotId) || 0) + m.delta);
    const now = Date.now(), lotIds = new Set([...snapQty.keys(), ...this.S.lotQty.keys()]);
    for (const lotId of lotIds) {
      const lot = this.S.lots.get(lotId); if (!lot) continue;
      const delta = (snapQty.get(lotId) || 0) - (this.S.lotQty.get(lotId) || 0);
      if (delta) await this.save('moves', { id: uid(), type: 'restore', itemId: lot.itemId, lotId, delta, from: b.at, at: now, by: this.S.settings.userName, note: '前の日に戻す' });
    }
    // 取り消した期間の目印（売上の集計から外すため）
    await this.save('moves', { id: uid(), type: 'restore', itemId: null, lotId: null, delta: 0, from: b.at, at: now, by: this.S.settings.userName, note: '前の日に戻す' });
  },

  // ---------- お試しデータ ----------
  async loadSample() {
    await this.snapshot('before', 'お試しデータを入れる前');
    const rate = num(this.S.settings.rate) || 14, d = n => todayStr(new Date(Date.now() + n * 86400000));
    const list = [
      ['4901234500013', '焼き海苔 全形10枚', '海苔', 300, 100, 200, 5, [[24, 120], [6, 12]]],
      ['4901234500020', '味付け海苔 8切48枚', '海苔', 280, 90, 180, 5, [[3, 60]]],
      ['4901234500037', 'のりたま ふりかけ', 'ふりかけ', 250, 80, 160, 8, [[30, 200], [10, 25]]],
      ['4901234500044', 'ゆかり（赤しそ）', 'ふりかけ', 250, 85, 170, 5, [[12, 300]]],
      ['4901234500051', '鮭ふりかけ', 'ふりかけ', 300, 110, 220, 5, [[4, -2]]],
      ['4901234500068', 'インスタント味噌汁 10食', '汁物', 450, 150, 300, 6, [[18, 150]]],
      ['4901234500075', 'カレールウ 中辛', '調味料', 500, 180, 350, 4, [[9, 400]]],
    ];
    for (const [bc, name, cat, yen, cost, wh, min, lots] of list) {
      let it = this.findByCode(bc);
      if (!it) it = await this.addItem({ name, barcode: bc, category: cat, priceLocal: yen * rate, wholesaleJpy: wh, costJpy: cost, minStock: min });
      for (const [q, ex] of lots) await this.stockIn(it.id, q, 'L' + d(ex).replace(/-/g, '').slice(2), d(ex), 'お試し');
    }
    // 過去30日の売上を少し作る（売れ筋ランキング用）
    const pattern = { '4901234500037': 14, '4901234500013': 9, '4901234500068': 7, '4901234500044': 4, '4901234500020': 2 };
    for (const [bc, n] of Object.entries(pattern)) {
      const it = this.findByCode(bc);
      for (let k = 0; k < n; k++) {
        const lot = this.lotsOf(it.id).find(l => l.qty > 0); if (!lot) break;
        const m = this.saleMove(uid(), it, lot.id, 1, it.priceLocal); m.at = Date.now() - (k * 2 + 1) * 3600000 * 9;
        await this.save('moves', m);
      }
    }
    this.toast('お試しデータを入れました'); this.render();
  },
  async wipe() {
    if (!confirm('この端末のデータを全部消します。バックアップ（前の日に戻す用）は残ります。よいですか？')) return;
    await this.snapshot('before', '全部消す前');
    for (const s of DB.STORES) if (s !== 'settings') await DB.clear(s); // バックアップは消さない
    await this.setSetting('lastSeq', 0); MockCloud.reset(); await this.loadAll(); this.render(); this.toast('消しました');
  },
};
App.init();
