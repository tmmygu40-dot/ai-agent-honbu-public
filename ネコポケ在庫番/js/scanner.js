// バーコード読み取り。
// 1) ブラウザ内蔵の BarcodeDetector があればそれを使う（Android の Chrome など）
// 2) なければ同梱の ZXing（vendor/zxing.min.js）を使う（iPhone の Safari など）
// 3) どちらもダメなら手入力
const Scanner = (() => {
  let stream = null, timer = null, reader = null, last = '', lastAt = 0;
  const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];
  function loadZXing() {
    if (window.ZXing) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'vendor/zxing.min.js';
      s.onload = res; s.onerror = () => rej(new Error('ZXingを読めません')); document.head.appendChild(s);
    });
  }
  function hit(code, cb) {
    const now = Date.now();
    if (code === last && now - lastAt < 1500) return; // 同じ商品を連続で読まない
    last = code; lastAt = now;
    try { navigator.vibrate && navigator.vibrate(60); } catch (e) {}
    beep(); cb(code);
  }
  function beep() {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(); const g = ac.createGain();
      o.frequency.value = 1200; g.gain.value = 0.08; o.connect(g); g.connect(ac.destination);
      o.start(); setTimeout(() => { o.stop(); ac.close(); }, 90);
    } catch (e) {}
  }
  async function start(video, onCode, onInfo) {
    stop();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('このブラウザではカメラが使えません（手入力してください）');
    let native = false, ok = [];
    if ('BarcodeDetector' in window) {
      try {
        ok = await BarcodeDetector.getSupportedFormats();
        native = FORMATS.some(f => ok.includes(f));
      } catch (e) { native = false; }
    }
    if (native) {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      video.srcObject = stream; video.setAttribute('playsinline', ''); await video.play();
      const det = new BarcodeDetector({ formats: FORMATS.filter(f => ok.includes(f)) });
      onInfo && onInfo('内蔵の読み取り機能を使っています');
      const loop = async () => {
        if (!stream) return;
        try { const r = await det.detect(video); if (r && r[0]) hit(r[0].rawValue, onCode); } catch (e) {}
        timer = setTimeout(loop, 180);
      };
      loop();
    } else {
      await loadZXing();
      reader = new ZXing.BrowserMultiFormatReader();
      onInfo && onInfo('予備の読み取り機能(ZXing)を使っています');
      await reader.decodeFromConstraints({ video: { facingMode: 'environment' }, audio: false }, video, (res) => {
        if (res) hit(res.getText(), onCode);
      });
    }
  }
  function stop() {
    if (timer) clearTimeout(timer); timer = null;
    if (reader) { try { reader.reset(); } catch (e) {} reader = null; }
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  }
  return { start, stop, loadZXing };
})();
