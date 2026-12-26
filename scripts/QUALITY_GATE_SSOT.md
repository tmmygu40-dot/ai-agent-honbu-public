# QUALITY_GATE_SSOT.md（ネコポケ工場 公開前品質ゲート単一正本 v2）

- 制定日: 2026-12-26（WO-NEKOPOKE-FACTORY-FINAL-COMPLETION-0005）
- 正本位置づけ: 既存の `WORKER_PROMPT_COMMON_RULES.md`（§0〜§22）を壊さず、§23 から参照する**公開前自動品質ゲート v2 の唯一の定義元（SSOT）**。
- 実行スクリプト正本: `prepublish_quality_gate_v2.py`
- ルール重複禁止: 制作マン・巡回マン・公開マン・学習ログ・preflight には判定基準本文を複製せず、本書および `prepublish_quality_gate_v2.py` への参照1行のみを記載する。

---

## 1. 判定レベルと終了コード（厳格統一）

| 判定 | 終了コード | 公開パイプラインでの扱い | 記録先 |
|---|---:|---|---|
| **PASS** | `0` | 公開工程へ進行可能 | `gate_log.jsonl` |
| **WARN** | `1` | 警告理由を記録（進行時は巡回マン/人間確認を推奨） | `gate_log.jsonl` + `dashboard` |
| **FAIL**（BLOCK相当） | `2` | **公開を強制停止（fail-closed）**。修正・再テスト通過まで進行不可 | `gate_log.jsonl` + `BROTHER_TODO_INBOX.md`（重大時） |

---

## 2. 必須検査 8項目（すべて `prepublish_quality_gate_v2.py` に実装済み）

1. **`1_title_body_semantic`（title・フォルダ・本文の意味一致）**
   - 171型不一致（例：フォルダ名「171使い方練習アプリ」に対し中身が「171万円貯金目標達成シミュレーター」）および移転スタブ（`ページが移動しました` / `meta refresh`）を即 **FAIL**。
2. **`2_h1_consistency`（H1整合性）**
   - `<h1>` 欠落、または `<h1>` が `<title>`・本文（H1除く）と意味乖離している場合は **FAIL**。複数H1は **WARN**。
3. **`3_internal_links`（内部リンク実在確認）**
   - 相対パス・ルート絶対パス（`--site-root`指定時）のファイル実在を確認。リンク切れは **FAIL**。
   - 未公開（準備中）表記のままクリック可能な `https://play.google.com/...` リンクが残っている場合は **WARN**（未公開ストアURLは非クリック `<span role="status" aria-disabled="true">` とし、Google Play HTTP 200 実測後に有効化）。
4. **`4_asset_security`（HTML＋関連CSS・JS安全性検査）**
   - HTML本体だけでなく、リンクされた外部 CSS / JS も再帰スキャン。
   - 秘密情報パターン（APIキー・トークン・秘密鍵）、危険なJS（`eval` / `new Function` / `document.write` / 非HTTPS外部スクリプト）、CSS/JS参照切れ、CSS括弧不整合、`node --check` によるJS構文エラーを **FAIL**。
5. **`5_mobile_layout`（実ブラウザ表示崩れ検査）**
   - Playwright で `360px / 390px / 430px / 1280px` の4幅を実測。横スクロール（>1px）・入力欄/ボタンの画面外溢れ・ボタン干渉を **FAIL**。
6. **`6_seo_tags`（必須SEOタグ）**
   - `viewport`・`canonical` 欠落は **FAIL**。`meta description` 欠落・短すぎ（<40字）・非正規canonicalは **WARN**。
7. **`7_ymyl_sources`（YMYL出典・年度・免責検査）**
   - お金・年金・税金・手当・保険・車税・医療/法律系アプリを対象。
   - 既知の誤出典（例：特別児童扶養手当に国税庁・財務省、個人年金保険に日本年金機構）および公式出典欠落は **FAIL**。制度年度または目安/免責注記の欠落は **WARN**。
   - 1,000字未満を機械的にFAILとしない（本文<120字のみWARN）。
8. **`8_category_integrity`（カテゴリ集計・誤分類検査）**
   - `app-category-index.json` の `total_apps`・`len(apps)`・`l1_counts` 各値の一致、`primary_category.l1` 構造、重複slug、明白な誤分類（例：分数約分問題生成アプリが `health` に分類される等）を **FAIL**。

---

## 3. 旧8,982ページ安全保護ルール（`verify_legacy_pages_v2.py`）

- **一括削除・一括301・一括noindex 禁止**。
- **保護対象（GA4閲覧>0 または GSCクリック>0 または GSC表示>0：計5,407件／うちGA4閲覧あり4,961件）** はコードレベルで `404/410候補` への分類を禁止（`enforce_protection`）。
- **未確認（8,533件）** を確認済み扱いしない（`実測済み` / `未確認` / `取得失敗` を厳格分離）。
- 継続実測は必ず **`GlobalRateLimiter`**（プロセス全体共有ロック＋最小間隔＋トークンバケット＋429/5xx全体バックオフ）経由で実行する。workerごとの `sleep` のみでの低負荷主張は禁止。
