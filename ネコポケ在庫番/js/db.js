// 端末の中のデータベース (IndexedDB)。電波がなくても全部ここに記録する。
// ?device=shop のように付けると、同じスマホで「別の端末」をまねできる（同期のデモ用）。
const DB = (() => {
  const params = new URLSearchParams(location.search);
  const device = (params.get('device') || 'main').replace(/[^\w-]/g, '') || 'main';
  const NAME = 'nkinv_' + device;
  const STORES = ['items', 'costs', 'lots', 'moves', 'shipments', 'settings', 'outbox'];
  const ALL = STORES.concat(['backups']); // backups = 毎日の自動バックアップ（端末の中）
  let db;
  function open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(NAME, 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        for (const s of ALL) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: s === 'settings' ? 'key' : 'id' });
      };
      r.onsuccess = () => { db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  }
  function run(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const st = t.objectStore(store);
      let out;
      const r = fn(st);
      if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  return {
    device, NAME, STORES, open,
    all: s => run(s, 'readonly', st => st.getAll()),
    get: (s, k) => run(s, 'readonly', st => st.get(k)),
    put: (s, v) => run(s, 'readwrite', st => st.put(v)),
    del: (s, k) => run(s, 'readwrite', st => st.delete(k)),
    clear: s => run(s, 'readwrite', st => st.clear()),
    putMany: (s, arr) => run(s, 'readwrite', st => { for (const v of arr) st.put(v); }),
  };
})();
