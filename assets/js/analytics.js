(function(){
  // nk-lang-switcher: 全ページ共通の15言語切り替えボタンを読み込む（計測とは無関係。失敗しても計測に影響しない）
  try {
    if (!window.__nkLangSwitcher && !document.querySelector('script[src="/lang-switcher.js"]')) {
      var ls = document.createElement('script');
      ls.src = '/lang-switcher.js';
      ls.defer = true;
      (document.head || document.documentElement).appendChild(ls);
    }
  } catch (e) {}
  // nk-share-bar: 全ページ共通のシェアボタン（Facebook / LINE / WhatsApp / URLコピー / 端末の共有）を読み込む（fix-53。計測とは無関係。失敗しても計測に影響しない）
  try {
    if (!window.__nkShareBar && !document.querySelector('script[src="/share-bar.js"]')) {
      var sb = document.createElement('script');
      sb.src = '/share-bar.js';
      sb.defer = true;
      (document.head || document.documentElement).appendChild(sb);
    }
  } catch (e) {}
  // nk-app-banner: ページに合うスマホアプリ案内バナーを読み込む（計測とは無関係。失敗しても計測に影響しない）
  try {
    if (!window.__nkAppBanner && !document.querySelector('script[src="/app-banner.js"]')) {
      var ab = document.createElement('script');
      ab.src = '/app-banner.js';
      ab.defer = true;
      (document.head || document.documentElement).appendChild(ab);
    }
  } catch (e) {}
  // nk-fix38: 本番ドメイン以外（ローカル確認・テスト）では計測しない
  var h = location.hostname;
  if (h !== 'nekopoke.jp' && h !== 'www.nekopoke.jp') return;
  var GA_ID = 'G-N185HTL838';
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', GA_ID);
})();
