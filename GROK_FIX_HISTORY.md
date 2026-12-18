## fix-56: 日本生活の知恵アプリ4本 新規制作（2026-12-18）
- **ブランチ / コミット**: `grok-fix56-japan-life-guides-4apps` (`de9b8a0763923ea37b49ffa73b149356c12a74ab`)、ベース origin/main `b4fedda3c1b72dbe788329ccf4364b179b75530d`（fix-55・fix-54b 反映済み）。当初コミット `094557df3`（ベース `745cde065`）を最新 main に `git rebase` で載せ替え（衝突なし）
- **バックアップ**: `/workspace/nekopoke-fixes/hc56/backup/`（`app-category-index.json`, `sitemap.xml`, `index.html.before_fix56_count`）
- **変更ファイル**:
  - `日本のゴミ出し・分別ガイドアプリ/index.html`（75,960 bytes・新規）
  - `病院・薬局で使える指さし会話アプリ/index.html`（67,192 bytes・新規）
  - `日本の電車・バス乗り方ガイドアプリ/index.html`（53,503 bytes・新規）
  - `日本の緊急時・防災行動マニュアルアプリ/index.html`（57,596 bytes・新規）
  - `app-category-index.json`（4件追加、`total_apps: 1161` → `1165`。ゴミ出し・病院・電車バス＝health、防災＝safety/disaster-prep。l1/l2/intent/risk の件数も整合）
  - `sitemap.xml`（4URL追加、`lastmod: 2026-12-18`）
  - `index.html`（トップの件数表示を 1,161 → 1,165 に変更：title・meta description・og/twitter・説明文・検索欄と一覧リンクの件数・`var count=1161` → `1165`。fix-52 と同じく app-category-index.json の total_apps に整合。fix-52 の `.np-living` と fix-55 の特集部分は変更なし）
- **内容**:
  1. ゴミ出し・分別ガイド：分別辞典123品目（検索＝品目名・別名・ひらがな読み・カタカナ対応、11カテゴリ絞り込み）、よくある失敗とルール6項目、ごみの種類別の基本、リサイクルマーク、ゴミ出し前チェックリスト12項目（localStorage保存）、ミニクイズ20問（答え合わせ・解説・最高記録保存）。自治体差の注意書きあり。
  2. 病院・薬局 指さし会話：125フレーズ（受付・問診診察・症状・アレルギー/持病/妊娠・会計薬局・お願い）を大きな日本語＋ふりがな＋アイコンで表示。タップで全画面拡大（相手に見せるモード）、Web Speech API 読み上げ（非対応でもエラーにならない）、マイカード登録（保存）、問診メモ作成（症状・いつから・つらさ・熱・薬・アレルギー・持病・妊娠授乳・伝えたいこと、自動保存・大きく表示・読み上げ）。
  3. 電車・バス乗り方ガイド：切符の買い方、ICカード、改札、バスの後ろ乗り/前乗りと整理券、運賃表示板、車内マナー8項目、遅延証明書・乗り過ごし・改札トラブル・忘れ物、困ったときの指さしフレーズ20（拡大・読み上げ）、ミニクイズ20問。
  4. 緊急時・防災行動マニュアル：110番・119番のタップ発信ボタンとかけ方、通報テンプレート3種、緊急用メモ（住所・近くの目印・名前・電話番号を localStorage に事前登録しテンプレートへ自動反映、SOSタブで大きく表示）、地震・津波・台風/大雨・火災の行動ガイド（発生直後・避難時・その後）、防災持ち出しチェックリスト18項目（進捗保存）、指さしSOSカード20枚（拡大・読み上げ）。
- **共通部品**: AdSense `ca-pub-2840085836089282`、`/assets/js/analytics.js`（共通15言語翻訳ボタン・fix-53共通シェアボタンと自動連携）、`../related-widget.js`（※ `/assets/js/related-widget.js` は存在せず、既存アプリと同じサイトルートの `related-widget.js` を使用）、canonical、meta description、noindexなし、最終更新 2026年12月18日、独自翻訳ボタンなし。相手に見せる日本語（拡大カード・テンプレート・問診メモ・自分の情報）は `notranslate` で保護。
- **制作中に見つけて直したこと**: 防災アプリの電話番号欄を `type="tel"` にすると、共通の `neko-num-sanitize.js`（related-widget.js が読み込む）がハイフン付き番号（090-1234-5678）を数値でないと判断して欄を空にしていた。→ `type="text" inputmode="tel"` に変更して解消（共通スクリプトは変更していない）。
- **検証結果**:
  - 静的チェック（AdSense・analytics.js・related-widget.js・canonical・description・noindexなし・更新日・HTML構造・ID重複なし・JS構文・JSON-LD・クイズ20問×2の形式と正解整合）すべてPASS。JSON/XMLパースOK。
  - 載せ替え後（main b4fedda3c 上）の Playwright（Chromium 1280x800・390x844 × 4アプリ＝8パターン）すべてPASS：JSエラー0・横スクロール0、タブ・検索・カテゴリ・クイズ・チェックリスト保存・拡大カード・マイカード・問診メモ・緊急メモ（ハイフン付き電話番号の保存とテンプレート反映）の動作を確認。
  - トップページ（1280x800・390x844）：見出し「1,165個の無料Webアプリ・ツール」、件数表示「1,165件」、`.np-living` と看板3リンク、fix-55 の特集24件・最近/お気に入りバーが表示、JSエラー0・横スクロール0。
