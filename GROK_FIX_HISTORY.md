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

### 2026-12-18 fix-57：運転・重機・船舶 総合免許600問クイズ拡充（既存URL・道路標識SVG40種・結果シェア維持）

- 対象ファイル（2ファイル）：
  - `普通自動車免許200問クイズアプリ/index.html`
  - `app-category-index.json`（対象1件のタイトル・タグ・説明のみ更新、総件数 1,165件は不変）
- ベース（origin/main）：`3005d60b5c342d176531c23bf0ef7238f9f19996`（PR #70 取り込み後）
- コミット：`6faf1b5f4fcb86d993426e3473cca33cb8a438c3`（ブランチ `grok-fix57-license-quiz-600`）
- 変更前バックアップ：
  - `/workspace/nekopoke-fixes/hc57/backup/index.html.before`
  - `/workspace/nekopoke-fixes/hc57/backup/app-category-index.json.before`
- 変更内容：
  - URL（`https://nekopoke.jp/普通自動車免許200問クイズアプリ/`）、既存 localStorage キー（`nekopoke_driver200_v1`）、道路標識SVGイラスト40種、仮免50問模擬テスト、および fix-54b の結果シェア機能（`.np-rs-btn[hidden]{display:none !important}` を含む）をすべて維持。
  - 5ジャンル専門タブ（計600問・重複0・全問に短い解説つき）へ拡充：
    1. 普通自動車（仮免・本免・道路標識SVG40種）：200問（既存10分野×20問を維持）
    2. 大型・中型・二種（トラック・バス・タクシー・けん引）：100問（4分野×25問）
    3. 原付・バイク（二輪）：100問（4分野×25問）
    4. 小型船舶（1級・2級・特殊＝水上バイク）：100問（4分野×25問）
    5. 重機・作業資格（車両系建設機械バックホー/整地・フォークリフト・小型移動式クレーン・玉掛け）：100問（4分野×25問）
  - ジャンル別ランダム10問・全ジャンル混合ランダム10問（5ジャンルから2問ずつ計10問）・全体＆ジャンル別弱点復習モード・600問キーワード＆ジャンル検索を追加。
  - タイトル・description・OGP・JSON-LD・見出し・早見表・FAQを総合版に更新。外部ライブラリ追加なし（約420KB）。
- 検証（Playwright Chromium、ローカル配信、テスト：`/workspace/nekopoke-fixes/hc57/test/test57.py`、結果：`/workspace/nekopoke-fixes/hc57/test/result57.json`）：
  - 静的集計：全600問（200/100/100/100/100）、重複0、道路標識SVG40種。
  - PC（1280×800・navigator.share 削除）：全5ジャンル×10問完走、全ジャンル混合10問、弱点復習、標識図鑑40種、600問検索を通過。結果シェアで「📱 端末で共有」は hidden 属性あり・`display:none` で非表示、Facebook/LINE/WhatsAppリンクにスコアと公開URLが入ることを確認。横スクロール0px、JSエラー（pageerror）0件。
  - モバイル（390×844・iPhone UA・navigator.share スタブ）：全5ジャンル×10問完走。結果シェアで「📱 端末で共有」が表示（`display:flex`）され、押下時にスコア入り payload が渡ることを確認。横スクロール0px、JSエラー0件。

### 2026-12-18 fix-57b：総合免許600問クイズで消えた共通タグ（AdSense・analytics.js 等）を復元

- 対象ファイル：`普通自動車免許200問クイズアプリ/index.html`（1ファイル）
- ベース（origin/main）：`29448f20f5a20d62f467af2042dac870590fcdfd`
- コミット：`c04edef117e6e526c72bb2db7f70770828ab9ea1`（ブランチ `grok-fix57b-restore-common-tags`）
- 変更前バックアップ：`/workspace/nekopoke-fixes/hc57/backup/index.html.before57b`（公開中の fix-57 版）、比較元 `backup/index.html.before`（fix-57 変更前）
- なぜ：fix-57 は index.html を作り直したため <head> の共通タグが引き継がれず、AdSense script と `/assets/js/analytics.js` が消えた。analytics.js が読み込む共通15言語ボタン・共通シェアバー・GA が表示されなくなっていた。
- どう直した：
  - AdSense script（ca-pub-2840085836089282）と `/assets/js/analytics.js` を JSON-LD の直後（変更前と同じ位置）に復元。
  - `theme-color` を復元。canonical / og:url を変更前のパーセントエンコード表記へ、og:image をマスコット画像へ、twitter:card を summary へ、favicon を `../favicon.ico` へ戻した。
  - fix-57 で追加された直接 gtag（G-J16927101X）と、404 の /og-image.png を指す twitter:image を除去。
  - 本文・600問データ・結果シェア（fix-54b）は変更なし。
- 検証（Playwright Chromium、ローカル配信、テスト `/workspace/nekopoke-fixes/hc57/test57b/test57b.py`、結果 `test57b/result57b.json`）：
  - 再発防止チェック：fix-57 変更前にあった共通タグが修正後にすべて存在（欠落0）。公開中 fix-57 版では欠落を検出。日本生活1000問クイズアプリの共通タグ（analytics.js・adsbygoogle・canonical・JSON-LD・icon）とも一致。
  - PC 1280x800 / 390x844：analytics.js・lang-switcher.js・share-bar.js が読み込まれ、右上の言語ボタンと右下の共通共有ボタンが表示。AdSense タグが DOM に存在。
  - 5ジャンル×ランダム10問完走、全ジャンル混合10問。結果シェアの「端末で共有」は PC で非表示、モバイル（navigator.share スタブ）で表示されスコア入り。
  - 全600問・重複0・標識SVG40種。横スクロール0px、JSエラー0件。

### 2026-12-18 fix-58：AdSense申請前の仕上げ（共通シェアボタンのスマホ調整・利用規約ページの共通タグ追加・壊れたCSS参照の削除）

- 対象ファイル（8ファイル）：
  - `share-bar.js`
  - `terms.html`
  - `アイメイク手順ガイドアプリ/index.html`、`店内BGMプレイリストメモアプリ/index.html`、`文房具コレクション整理メモアプリ/index.html`、`督促文書作成アシストアプリ/index.html`、`農業者温室管理記録アプリ/index.html`、`顧客接触頻度自動アラートアプリ/index.html`（一覧外・noindex の旧ページ）
- ベース（origin/main）：`91bd8bde1f6ccad073b7480494638f265f1657d4`
- コミット：`60b7fa073aee029413cd84d66244c90be756f7a9`（ブランチ `grok-fix58-adsense-precheck`）
- 変更前バックアップ：`/workspace/nekopoke-fixes/hc58/backup/`（share-bar.js.before58、terms.html.before58、各ページの *_index.html.before58）
- なぜ：スマホで右下の共通共有ボタンがページ内のボタンやフッターのリンクに重なっていた。terms.html だけ AdSense script と analytics.js が無かった。旧ページ6件が存在しない CSS を読み込んで 404 になっていた。
- どう直した：
  - share-bar.js：スマホ幅（〜600px）では右下の丸いアイコンのみ（44px・文字なし・aria-label="共有"）、スクロール中は半透明（opacity .35、止まって約1秒で戻す）、body 下に余白76pxを追加。PC は変更なし。ボタンを空き位置へ動かす処理は入れていない。
  - terms.html：AdSense script と `/assets/js/analytics.js` を privacy.html 等と同じ形で追加。
  - 旧ページ6件：存在しない CSS を参照する `<link rel="stylesheet">` を削除（表示の変化なし）。
  - ads.txt・工場リポジトリ・入れ子コピーのフォルダ・その他の旧ページは変更なし。
- 点検：公開アプリ1,165本は AdSense・analytics.js 欠落0、noindex 0、title/description 欠落0、壊れた内部リンク0。
- 検証（Playwright Chromium、ローカル配信、`/workspace/nekopoke-fixes/hc58/test/bottom.py`、結果 `result58.json`）：代表20ページ×1280/390/360px の60通りで、最下部で共有ボタンに隠れる押せる要素0件（変更前は390pxで20ページ中11ページ）、スマホのボタンは44×44pxのアイコンのみ、共有メニューはタップで開く、横スクロール0、JSエラー0、言語ボタン表示。


### 2026-12-18 fix-59：内容の薄いアプリ68本の充実（使い方・よくある質問の追記）と督促文書作成アシストの横スクロール修正

- 対象ファイル（69ファイル）：本文（スクリプト除く）が800字未満だった公開アプリ68本の `index.html` と、一覧外の旧ページ `督促文書作成アシストアプリ/index.html`
  - 68本の一覧と変更前後の字数：同梱 `textlen_before_after_fix59.tsv`
- ベース（origin/main）：`1322b134d1ea6e2ebea1851eae41f4757390a24d`
- コミット：`bd468ffd95486076a9d7c91c627fba0ed4c5ac12`（ブランチ `grok-fix59-thin68`）
- 変更前バックアップ：`/workspace/nekopoke-fixes/hc59/backup/`（69ページの index.html）
- なぜ：AdSense申請前の仕上げとして、説明が短く内容が薄いアプリ68本（275〜799字）を充実させるため。あわせて旧ページ「督促文書作成アシスト」がスマホ幅390pxで約13px横にずれる問題を直すため。
- どう直した：
  - 68本：ページは作り直さず、既存の本文の後ろ（「最終更新」の直前、公務員試験対策進捗アプリはフッターの直前）に、アプリごとの新しいセクションを追加。マーカー `<!-- nk-fix59:start -->` 〜 `<!-- nk-fix59:end -->`。中身は「このアプリについて」「使い方（くわしい手順）」「活用のヒント」「よくある質問（くわしく）」（5問）。各アプリの入力欄・ボタン・計算方法・保存のしかたを HTML/JS から確かめて書いた。既存の使い方・FAQ・アプリの動き・タイトル・URLは変更なし。
  - 公務員試験対策進捗アプリ：既存の「使い方」が汎用文（「上の欄に内容を入れる」など）で内容と合っていなかったため、実際の機能（科目・進捗・今週の勉強時間の記録）に合わせて書き換えた。head 内の twitter:description、SoftwareApplication の説明、FAQPage 構造化データに残っていた古い「給与手取り額の試算」の内容を、実際のアプリに合わせて修正した（指示による説明文の修正。AdSense・analytics.js などの共通タグは変更なし）。
  - 督促文書作成アシストアプリ：入力欄・テキスト欄が `width:100%` に padding と枠線が足されて、画面幅より約13px広くなっていた。`.input-group input, .input-group textarea` に `box-sizing: border-box` を追加。390px・1280px とも横スクロールがなくなった。
  - ads.txt・sitemap.xml・工場リポジトリ・backup リポジトリは変更なし。
- 結果：本文の字数（script/style を除き空白なしで数える）は、変更前 275〜799字（中央値776字）→ 変更後 1,285〜1,671字（中央値1,542字）。1,000字未満 0本。
- 検証：
  - 共通タグ（AdSense・analytics.js・goatcounter・canonical・lang-switcher）は69ファイルすべてで変更前後が一致。タイトルも変更なし。
  - 変更69ファイルの内部リンク・参照846件、壊れ0。
  - Playwright Chromium、ローカル配信、390px と 1280px で69ページ×2：変更後は横スクロール0、JSエラー0、読み込み失敗0、新しいセクションの表示OK、ボタンを押した後も横スクロール0。督促ページは変更前 390px で幅403px、1280px で幅1293px → 変更後はどちらも画面幅と同じ。
- 記録の下書き: `/workspace/nekopoke-fixes/hc59/pkg/GROK_FIX_HISTORY_entry_fix59_DRAFT.md`

### 2026-12-21 fix-60：アプリフォルダの中に重複して残っていたコピーフォルダ29個の片付け

- 対象：fix-58 で見つかった入れ子コピーのフォルダ29個（`/workspace/nekopoke-fixes/hc58/pkg/nested_copy_folders.txt`）。アプリフォルダの中に同じ名前のフォルダがあり、古い版の同じアプリ（noindex、本文が短い）が入っていた。
  - 一覧：
    - FC採算チェッカー/FC採算チェッカー/
    - カード利用枠管理アプリ/カード利用枠管理アプリ/
    - ギフト管理アプリ/ギフト管理アプリ/
    - クーポン管理アプリ/クーポン管理アプリ/
    - コインパーキング計算アプリ/コインパーキング計算アプリ/
    - コーデアドバイスアプリ/コーデアドバイスアプリ/
    - ゴルフスコア管理アプリ/ゴルフスコア管理アプリ/
    - サイズメモアプリ/サイズメモアプリ/
    - サブスク管理アプリ/サブスク管理アプリ/
    - スキルマップアプリ/スキルマップアプリ/
    - スキンケア日記アプリ/スキンケア日記アプリ/
    - 仕入れ判断アプリ/仕入れ判断アプリ/
    - 助成金逆引きアプリ/助成金逆引きアプリ/
    - 必要売上シミュレーター/必要売上シミュレーター/
    - 教育費シミュレーター/教育費シミュレーター/
    - 敬語フレーズ逆引きアプリ/敬語フレーズ逆引きアプリ/
    - 業務マニュアルジェネレーター/業務マニュアルジェネレーター/
    - 業務引き継ぎチェックリストジェネレーター/業務引き継ぎチェックリストジェネレーター/
    - 業務引き継ぎ書ジェネレーター/業務引き継ぎ書ジェネレーター/
    - 献立レシピ逆引きアプリ/献立レシピ逆引きアプリ/
    - 経営危険度診断アプリ/経営危険度診断アプリ/
    - 経費科目逆引きアプリ/経費科目逆引きアプリ/
    - 給与明細チェッカー/給与明細チェッカー/
    - 緊急仕入れ判断アプリ/緊急仕入れ判断アプリ/
    - 繰り上げ返済効果シミュレーター/繰り上げ返済効果シミュレーター/
    - 資材高騰影響チェッカー/資材高騰影響チェッカー/
    - 車検費用相場シミュレーター/車検費用相場シミュレーター/
    - 退職金税金チェッカー/退職金税金チェッカー/
    - 防災バッグ診断アプリ/防災バッグ診断アプリ/
- きっかけ：2026-12-21 兄貴が「同じコピーのフォルダの片付け、それはやっといて」と承認。
- ベース（origin/main）：`55a3d8ecf`（PR #78 マージ）
- コミット：`5c9435a32b7f71ad75c1a9fde02d138020e6ccb6`（ブランチ `grok-fix60-nested-copies`）
- 変更前バックアップ：`/workspace/nekopoke-fixes/hc60/backup/`（nested/ に29フォルダ53ファイル、`nested_copies_fix60_before.tar.gz`、sitemap.xml）
- 事前確認：29個すべてが「親アプリフォルダの中の同じ名前のフォルダ」で、親アプリの index.html は別に存在。リポジトリ全体（HTML・JSON・XML・JS・sitemap.xml・ai-site-index.json・app-category-index.json）から入れ子のパスへの参照は0件。sitemap.xml に入れ子のURLは0件。29個とも削除して問題なしと判断（スキップ0件）。
- どう直した：29フォルダ（53ファイル）を `git rm -r` で明示パス指定して削除。親アプリのファイル、sitemap.xml、ads.txt、工場リポジトリ、backup リポジトリは変更なし。
- 検証（公開前）：
  - 親アプリ29本すべて存在。analytics.js・canonical・viewport は全29本にあり。AdSense タグは給与明細チェッカー以外の28本にはもともと無い（noindex のアプリ。今回の変更とは関係なし、ファイル自体は未変更）。
  - 親アプリ29本＋トップの内部リンク・参照 1,886件、壊れ0。サイト全体で削除した入れ子パスへの参照0件。
  - Playwright Chromium（ローカル配信、外部通信はブロック）、390px と 1280px、親アプリ29本＋トップ×2：全ページ200、JSエラー0、読み込み失敗0、見出しとアプリの操作欄の表示OK。横スクロールは「コインパーキング計算アプリ」の390pxだけあり（ページ幅550px）。変更前（origin/main）でも同じ550pxなので、以前からの問題で今回の削除とは関係なし。
  - 入れ子のURL29件はローカルで404。
- 公開結果：（公開後に記入）

### 2026-12-26 kankoji-2quiz-privacy.html の新規追加

- `kankoji-2quiz-privacy.html` を2級管工事 合格クイズ（jp.nekopoke.kankoji2quiz）のGoogle Play公開用プライバシーポリシーとして新規追加（兄貴の承認済み）
- 対象ファイル：`kankoji-2quiz-privacy.html`（新規）
- ベース（origin/main）：`4151453e3562d276f80d404b524576161878a43c`
- ads.txt、既存アプリ、その他のファイルは変更なし。

### 2026-12-26 privacy.html への資格ナビQ追記

- `privacy.html` にAndroidアプリ『資格ナビQ』（jp.nekopoke.allcertquiz）用のプライバシーポリシー追記セクションを追加し、最終更新日を 2026-12-26 に更新（既存のWebサイト向け文面は維持・兄貴承認済み）
- 対象ファイル：`privacy.html`
- ベース（origin/main）：`388d4a0e695d6a013afeb2687426bc31d4cc46c5`
- ads.txt、既存アプリ、その他のファイルは変更なし。


### 2026-12-26 WO-0005 第1弾本番反映（公開側既知バグ5点・看板TOP15・YMYL公式単価修正・2級管工事Webお試しクイズ公開）

- きっかけ：2026-12-26 WO-0005最終総仕上げ完了報告に対し、兄貴から1番・2番・5番の本番反映承認を受領。
- ベース（origin/main）：`87c36614be1ea434e8f62ca4e31be62b9c0f4818`（ブランチ `fix/wo0005-batch1-publish`）
- 変更前バックアップ：`/workspace/nekopoke-fixes/wo0005-publish-backup/`（既存21ファイル原本を保全）
- 変更ファイル（計22ファイル・明示対象のみ）：
  1. 公開側既知バグ修正（5ファイル）
     - `コインパーキング計算アプリ/style.css`：390pxスマホ幅で発生していた横スクロール（550px溢れ）を解消（360/390/430/1280pxすべて横スクロール0px）
     - `about.html` / `contact.html` / `tools.html`：欠落していた正規URL指定（`<link rel="canonical">`）を追加
     - `app-category-index.json`：`l1_counts`集計ズレ（1,164→1,165）とネスト異常を修正し、`分数約分問題生成アプリ`ほか明白な誤分類6件を適正カテゴリへ移動
  2. 看板アプリTOP15改善＆YMYL公式単価点検・修正（15ファイル）
     - `特別児童扶養手当支給額アプリ/index.html`：誤出典（国税庁・財務省）を「こども家庭庁・市区町村窓口」へ修正。さらに令和8年（2026年）4月改定の公式支給月額（1級：58,450円／2級：38,930円）へ単価を更新し、月額を12で割っていた計算バグおよび対象年齢（20歳未満）・所得制限限度額目安（扶養親族等に応じた支給停止判定）を修正
     - `個人年金保険受取額シミュレーター/index.html`：誤出典（日本年金機構）を「国税庁 No.1610・契約保険会社約款」へ修正（令和8年分の雑所得・10.21%源泉徴収ロジックは国税庁No.1610と一致確認）。あわせて積立総額表示が複利後受取総額と重複していた箇所を実払込総額（`monthlyPremium * accumPeriod * 12`）へ修正
     - `公的年金等控除額計算アプリ/index.html`：出典「国税庁 No.1600」と所得区分例外を明記（令和8年4月1日現在法令等の速算表とJS計算ロジックの一致を確認）
     - `自動車リサイクル料金アプリ/index.html`：出典「自動車リサイクル促進センター（JARC）」と概算目安・公式照会案内を明記
     - その他看板11アプリ（`釣銭準備金管理アプリ`, `分数約分問題生成アプリ`, `推し活ライブ会場座席記録アプリ`, `推し相性占いアプリ`, `野球球速簡易計測補助アプリ`, `今日の人間関係運おみくじアプリ`, `握力記録アプリ`, `今日のラッキーフード診断アプリ`, `スマホ依存チェッカー`, `仕入れ値から売価を逆算するアプリ`, `普通自動車免許200問クイズアプリ`）：検索タイトル・description・説明文・FAQ・スマホ表示品質を改善
  3. Android連携Webお試し版（1ファイル・新規）
     - `kankoji-2quiz-trial/index.html`：2級管工事 合格クイズ（`jp.nekopoke.kankoji2quiz`）向け無料Webお試し10問クイズ（安全版v2）を公開。未公開のGoogle PlayストアURLは非クリックの「準備中」表記を維持
  4. 履歴記録（1ファイル）
     - `GROK_FIX_HISTORY.md`（本追記）
- 対象外保護：`ads.txt`、`sitemap.xml`、`robots.txt`、旧8,982ページ、および上記以外の既存アプリは一切変更なし。
---

## 2026-12-26（WO-0005 第2弾：旧ページ安全整理・移転案内バナー＆正規URL反映・品質ゲートv2正式配置）
- 承認根拠：兄貴の最終承認（「3・4・5番も全部進めて、終わったらしばらくストップ」）
- 変更前バックアップ：`/workspace/nekopoke-fixes/wo0005-batch2-backup/` に全対象原本（29ファイル）を保存済み
- 実施内容：
  1. 3番（実測済み不一致13件の安全整理・修正）
     - A分類タイトル修正（2ファイル）：
       - `ECヤマト佐川日本郵便比較アプリ/index.html`：`<title>`・`<h1>` に固有名称（ヤマト・佐川・日本郵便）を明記
       - `戸籍抄本必要枚数早見アプリ/index.html`：`<title>`・`<h1>` を「戸籍謄本・戸籍抄本 必要枚数早見アプリ」へ整合修正
     - D分類削除（2ファイル・アクセス完全ゼロ GA4=0/GSC=0 かつ真のAIバグ／空の移動スタブのみ）：
       - `あおり運転対処法ガイド/index.html`（HTTP 200で「ページが移動しました」空スタブのみだったため削除）
       - `ECライン公式アカウント月額アプリ/index.html`（フォルダ名と中身が「ECサイト月額利益診断」で完全別物のAI量産バグだったため削除）
     - 保護維持（9件・削除せず温存）：`171使い方練習アプリ`（GA4=3のためアクセス実績保護ルールにより絶対保護）、および中身確認の結果実質一致・要目視の8件
  2. 4番（実測済み移転候補66件への「案内バナー＋正規URL（canonical）」反映・DNS非変更の安全方式）
     - 66件全件を精査し、移転先が現行1,165アプリに実在し意味的にも同一テーマ・上位互換と確認できた **24件** に `<!-- np-move-banner -->`（スマホ390px横スクロール0px対応）と `<link rel="canonical">` を適用
     - 移転先が別テーマだった **42件** は無関係ページ転送防止ルールに従い安全のためスキップ
  3. 5番（品質ゲートv2・全体レート制御検証スクリプトv2・単一正本の正式配置）
     - `scripts/prepublish_quality_gate_v2.py`（新規配置）
     - `scripts/verify_legacy_pages_v2.py`（新規配置）
     - `scripts/QUALITY_GATE_SSOT.md`（新規配置）
     - 自宅PC（taiki）展開用1ファイルパック `/workspace/nekopoke-final-0005/taiki_factory_gate_pack.zip` を作成
  4. 履歴記録（1ファイル）
     - `GROK_FIX_HISTORY.md`（本追記）
- 対象外保護：`ads.txt`、`robots.txt`、`sitemap.xml`、公開中の現行1,165アプリ、未確認旧ページ8,533件、アクセス実績あり4,961件の削除は一切なし。

### 2027-01-01 furima-dentaku-privacy.html の新規追加

- `furima-dentaku-privacy.html` をフリマ電卓（jp.nekopoke.furimadentaku）のGoogle Play公開用プライバシーポリシーとして新規追加
- 対象ファイル：`furima-dentaku-privacy.html`（新規）
- ベース（origin/main）：`de5721520f781b6d9fc51ffd869f503f826d2e75`
- ads.txt、既存アプリ、sitemap.xml、robots.txt、その他のファイルは変更なし。
