/* nk-app-banner: ページ内容に合うネコポケのスマホアプリ（Android）を、ページ下部に控えめに案内する共通バナー。
   analytics.js から読み込まれる。マーカー: #nk-app-banner / window.__nkAppBanner（二重表示防止）。
   合うアプリがないページには何も出さない。 */
(function () {
  'use strict';
  if (window.__nkAppBanner) return;
  window.__nkAppBanner = true;

  var PLAY = 'https://play.google.com/store/apps/details?id=';
  var APPS = {
    oshiquiz:   { name: '推しクイズ出ちゃう〜っ', desc: '推し活とアニメのクイズ500問', url: PLAY + 'jp.nekopoke.oshiquiz' },
    oshikatsu:  { name: '推し活アプリ', desc: '推しの記録・診断・運勢', url: PLAY + 'jp.nekopoke.oshikatsu' },
    tsuyaku:    { name: 'さくら通訳', desc: '40か国語の音声通訳。無料で始められます', url: PLAY + 'jp.nekopoke.tsuyaku' },
    kazokubin:  { name: '家族の便 見守りアプリ', desc: '家族の飛行機を地図で見守る', url: PLAY + 'jp.nekopoke.kazokubin' },
    karaoke:    { name: 'ミャンマーカラオケ', desc: '歌を100点満点で採点', url: PLAY + 'jp.nekopoke.karaoke' },
    sampler:    { name: 'サンプラー効果音', desc: 'レゲエ・ダンスホールの効果音パッド', url: PLAY + 'jp.nekopoke.sampler' },
    saitou:     { name: 'サイトウさん', desc: '声だけで知らない人と話せる。翻訳字幕つき', url: PLAY + 'jp.nekopoke.saitou' },
    homoapp:    { name: 'ホモだち', desc: '男性同士の仲間探し。正確な場所は出ません', url: PLAY + 'jp.nekopoke.homoapp' },
    fieldcalc:  { name: '現場計算機 Pro', desc: '現場で使う計算を携帯ですぐ', url: PLAY + 'jp.nekopoke.fieldcalcpro' },
    allcert:    { name: '資格ナビQ', desc: '資格勉強クイズ全45コース', url: PLAY + 'jp.nekopoke.allcertquiz' },
    fieldcad:   { name: 'CAD Japan', desc: 'CADを携帯で扱うアプリ', url: PLAY + 'jp.nekopoke.fieldcadpro' }
  };

  /* キーワードで振り分け（最初に合ったルールだけ、最大2本）。text は小文字化済みを想定 */
  function pickApps(text) {
    var has = function (words) {
      for (var i = 0; i < words.length; i++) { if (text.indexOf(words[i]) !== -1) return true; }
      return false;
    };
    // 資格・試験の内容がはっきりしているページは、工事等の言葉より資格ナビQを先にする
    if (has(['資格', '検定', '試験', '免許', '施工管理技士', '電気工事士', '建築士']) && has(['クイズ', '試験', '検定', '資格', '問題', '受験'])) return ['allcert', 'oshiquiz'];
    // CAD・設計・開発ツール → CAD Japan
    if (has(['cad', '設計', '製図', '図面作成', '開発ツール', 'プログラミング', 'コーディング'])) return ['fieldcad'];
    // 建設・現場・DIY・リフォーム・図形・面積 → 現場計算機 Pro ＋ CAD Japan
    if (has(['建設', '現場', 'diy', 'リフォーム', '図形', '面積', '体積', '土木', '測量', '工事', '大工', '塗装', '屋根', '床材', 'コンクリート', 'construction'])) return ['fieldcalc', 'fieldcad'];
    // 推し活・アニメ・マンガ → 推し活アプリ ＋ 推しクイズ
    if (has(['推し', 'アニメ', 'マンガ', '漫画', 'アイドル', 'k-pop', 'kpop', 'anime', 'oshi', 'ジャニーズ', '声優', 'vtuber'])) return ['oshikatsu', 'oshiquiz'];
    // カラオケ・音楽・ライブ・イベント → ミャンマーカラオケ ＋ サンプラー
    if (has(['カラオケ', '音楽', 'ライブ', 'イベント', 'コンサート', '歌', 'music', 'karaoke', 'live-event', 'dj', 'レゲエ', 'バンド', '楽器', '作曲'])) return ['karaoke', 'sampler'];
    // 翻訳・通訳・語学・外国語・英語・海外コミュニケーション → さくら通訳
    if (has(['翻訳', '通訳', '語学', '外国語', '英語', '多言語', '翻訳アプリ', 'translation', 'english', 'language'])) return ['tsuyaku'];
    // 旅行・おでかけ・航空券・飛行機・出張 → 家族の便 ＋ さくら通訳
    if (has(['旅行', 'おでかけ', 'お出かけ', '航空券', '飛行機', '出張', '観光', 'ホテル', '旅', 'travel', 'flight', '空港', '新幹線', 'ドライブ', 'キャンプ', '登山'])) return ['kazokubin', 'tsuyaku'];
    // 介護・見守り・家族 → 家族の便
    if (has(['介護', '見守り', '家族', '高齢', 'シニア', '認知症', '介護保険', 'care'])) return ['kazokubin'];
    // SNS・メッセージ・コミュニケーション → サイトウさん
    if (has(['sns', 'メッセージ', 'コミュニケーション', 'チャット', '通話', 'line', 'instagram', 'tiktok', 'twitter', '投稿'])) return ['saitou'];
    // 友人・人脈・恋愛 → ホモだち（控えめに1つだけ）
    if (has(['友人', '友達', '人脈', '恋愛', '出会い', 'マッチング', '婚活'])) return ['homoapp'];
    // クイズ・資格・試験・勉強・学習・検定 → 資格寄りなら資格ナビQを先に、どちらも出す
    if (has(['クイズ', '資格', '試験', '勉強', '学習', '検定', '受験', 'quiz', 'exam', 'study', 'テスト', '暗記', '単語', '漢字', '免許'])) {
      if (has(['資格', '検定', '試験', '国家', '級', '士', '免許', '受験', '宅建', '簿記', 'fp', '介護福祉', '保育士', '看護', '薬剤', '建築士', '電気工事'])) return ['allcert', 'oshiquiz'];
      return ['oshiquiz', 'allcert'];
    }
    return [];
  }

  // Node等のテスト用に公開（ブラウザでは使わない）
  if (typeof module !== 'undefined' && module.exports) { module.exports = { pickApps: pickApps, APPS: APPS }; return; }

  function render() {
    try {
      if (document.getElementById('nk-app-banner')) return; // マーカー: 二重に入れない
      var path = '/';
      try { path = decodeURIComponent(location.pathname); } catch (e) { path = location.pathname; }
      // トップとスマホアプリ一覧には既に全アプリのコーナーがあるので出さない
      if (path === '/' || path === '/index.html' || path === '/apps.html') return;
      var meta = '';
      var md = document.querySelector('meta[name="description"]');
      if (md) meta = md.getAttribute('content') || '';
      var h1 = '';
      var h1el = document.querySelector('h1');
      if (h1el) h1 = h1el.textContent || '';
      var text = (path + ' ' + document.title + ' ' + meta + ' ' + h1).toLowerCase();
      var keys = pickApps(text);
      if (!keys.length) return;

      var wrap = document.createElement('div');
      wrap.id = 'nk-app-banner'; // マーカー
      wrap.setAttribute('data-nk-marker', 'app-banner-v1');
      wrap.style.cssText = 'max-width:960px;margin:1.5rem auto;padding:1rem 1.1rem;background:#fff;border:1.5px solid #f5a623;border-radius:14px;box-sizing:border-box;';
      var html = '<p style="margin:0 0 0.6rem;font-size:0.9rem;font-weight:700;color:#888;">📱 合うスマホアプリもあります（Android）</p>';
      for (var i = 0; i < keys.length; i++) {
        var a = APPS[keys[i]];
        html += '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.4rem 0.8rem;padding:0.45rem 0;border-top:1px solid #f3ead8;">'
          + '<span style="font-size:1rem;font-weight:700;color:#333;">' + a.name + '</span>'
          + '<span style="font-size:0.88rem;color:#555;">' + a.desc + '</span>'
          + '<a href="' + a.url + '" target="_blank" rel="noopener" style="font-size:0.88rem;font-weight:700;color:#a06000;text-decoration:none;">Google Playで見る →</a>'
          + '</div>';
      }
      html += '<p style="margin:0.6rem 0 0;font-size:0.82rem;color:#888;">携帯で開いている人は、アプリ版が便利です。無料で始められます。<a href="/apps.html" style="color:#a06000;font-weight:700;">スマホアプリ一覧 →</a></p>';
      wrap.innerHTML = html;
      var footer = document.querySelector('footer');
      if (footer && footer.parentNode) { footer.parentNode.insertBefore(wrap, footer); }
      else if (document.body) { document.body.appendChild(wrap); }
    } catch (e) {}
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', render); }
  else { render(); }
})();
