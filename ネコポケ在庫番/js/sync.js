// 保存の差し替え口。アプリ本体は Backend の push / pull だけを使う。
// 今は LocalBackend（この端末の中だけ）。あとから FirebaseBackend 等に差し替えられる。
//
// Backend の約束:
//   push(records, ctx) -> { accepted:[{store,id}], rejected:[{store,id,reason}] }
//   pull(sinceSeq, ctx) -> { seq, records:[{store, rec}] }
//   ctx = { role, user, deviceId }
//   records = [{ store, rec }]  rec は必ず id / updatedAt / deviceId を持つ
const LocalBackend = (() => {
  const KEY = 'nkinv_mockcloud';
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"seq":0,"data":{}}');
  const save = c => localStorage.setItem(KEY, JSON.stringify(c));
  // 今は1台の端末だけなので、読み書きの制限はかけない（権限はクラウド接続時に付ける）
  const canRead = (store, role) => true;
  const canWrite = (store, role) => true;
  return {
    name: 'この端末の中（あとから複数端末の同期を足せます）',
    async push(records, ctx) {
      const c = load(); const accepted = [], rejected = [];
      for (const { store, rec } of records) {
        if (!canWrite(store, ctx.role)) { rejected.push({ store, id: rec.id, reason: '権限なし' }); continue; }
        c.data[store] = c.data[store] || {};
        const cur = c.data[store][rec.id];
        if (store === 'moves') {
          // 売上・入荷の記録は「足すだけ」。同じ記録は二重に入らない
          if (!cur) { c.seq++; c.data[store][rec.id] = { ...rec, _seq: c.seq }; }
        } else if (!cur || Sync.newer(rec, cur)) {
          c.seq++; c.data[store][rec.id] = { ...rec, _seq: c.seq };
        }
        accepted.push({ store, id: rec.id });
      }
      save(c); return { accepted, rejected };
    },
    async pull(since, ctx) {
      const c = load(); const records = [];
      for (const store of Object.keys(c.data)) {
        if (!canRead(store, ctx.role)) continue;
        for (const rec of Object.values(c.data[store])) if (rec._seq > since) records.push({ store, rec });
      }
      return { seq: c.seq, records };
    },
    reset() { localStorage.removeItem(KEY); }
  };
})();

const Sync = {
  backend: LocalBackend,
  fakeOffline: false,
  busy: false,
  // 新しい方を勝ちにする（同じ時刻なら端末IDで決める＝どの端末でも同じ結果になる）
  newer(a, b) {
    if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
    return String(a.deviceId) > String(b.deviceId);
  },
  online() { return navigator.onLine && !this.fakeOffline; },
  // 端末で記録 → 送信待ち(outbox)へ。つながったら run() で送る
  async run(app) {
    if (this.busy || !this.online()) return { skipped: true };
    this.busy = true;
    try {
      const ctx = { role: app.S.settings.role, user: app.S.settings.userName, deviceId: app.S.settings.deviceId };
      const box = await DB.all('outbox');
      let pushed = 0, rejected = [];
      if (box.length) {
        const records = [];
        for (const o of box) {
          const rec = await DB.get(o.store, o.recId);
          if (rec) records.push({ store: o.store, rec });
        }
        const r = await this.backend.push(records, ctx);
        pushed = r.accepted.length; rejected = r.rejected;
        for (const o of box) await DB.del('outbox', o.id);
      }
      const since = app.S.settings.lastSeq || 0;
      const p = await this.backend.pull(since, ctx);
      let pulled = 0;
      for (const { store, rec } of p.records) {
        const clean = { ...rec }; delete clean._seq;
        const local = await DB.get(store, rec.id);
        if (store === 'moves' ? !local : (!local || this.newer(clean, local))) {
          await DB.put(store, clean); pulled++;
        }
      }
      await app.setSetting('lastSeq', p.seq);
      await app.setSetting('lastSyncAt', Date.now());
      return { pushed, pulled, rejected };
    } finally { this.busy = false; }
  }
};

const MockCloud = LocalBackend; // 互換（reset など）
