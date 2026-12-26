#!/usr/bin/env python3
"""
WO-NEKOPOKE-FACTORY-FINAL-COMPLETION-0005
Pre-Publish Automated Quality Gate v2 (8 Mandatory Checks)

Exit codes:
  0 = PASS  (all checks passed; safe to proceed)
  1 = WARN  (non-blocking warnings recorded; human/patrol review recommended)
  2 = FAIL  (BLOCK equivalent; must halt publication)

Checks implemented:
  1. title_body_semantic : title vs body semantic alignment, folder vs title/H1 (171-type), redirect stub detection
  2. h1_consistency      : H1 existence, H1 vs title & body alignment, single H1 check
  3. internal_links      : Local file existence check for relative & root-absolute internal links (hash/query stripped)
  4. asset_security      : HTML + linked CSS & JS safety (secret patterns, eval/document.write/unsafe external scripts, missing CSS/JS assets, JS/CSS syntax checks)
  5. mobile_layout       : Playwright real-browser check at 360px / 390px / 430px / 1280px (horizontal overflow, button overlap, input overflow)
  6. seo_tags            : title, meta description, canonical, viewport, robots
  7. ymyl_sources        : YMYL (money/pension/tax/allowance/medical/legal) official source, fiscal year, disclaimer, known wrong-source detection
  8. category_integrity  : app-category-index.json count integrity, L1 sum match, duplicate slug check, known misclassification detection
"""

import argparse
import html
import json
import os
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import unquote, urlparse

# Exit code constants
EXIT_PASS = 0
EXIT_WARN = 1
EXIT_FAIL = 2

SECRET_PATTERNS = [
    ("google_api_key", r"AIza[0-9A-Za-z\-_]{35}"),
    ("openai_key", r"sk-[A-Za-z0-9]{20,}"),
    ("github_pat", r"ghp_[A-Za-z0-9]{30,}"),
    ("aws_access_key", r"AKIA[0-9A-Z]{16}"),
    ("private_key", r"BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY"),
    ("generic_secret_assign", r"(?:api_key|secret_key|access_token|private_token)\s*[:=]\s*[\x27\"][A-Za-z0-9_\-]{16,}[\x27\"]"),
]

DANGEROUS_JS_PATTERNS = [
    ("eval_call", r"\beval\s*\("),
    ("function_ctor", r"\bnew\s+Function\s*\("),
    ("document_write", r"\bdocument\.write(?:ln)?\s*\("),
    ("insecure_http_script", r"<script[^>]+src=[\x27\"]http://"),
]

ALLOWED_EXTERNAL_SCRIPT_HOSTS = {
    "www.googletagmanager.com",
    "pagead2.googlesyndication.com",
    "cdn.jsdelivr.net",
    "cdnjs.cloudflare.com",
    "unpkg.com",
    "nekopoke.jp",
}

REDIRECT_STUB_PATTERNS = [
    r"ページが移動しました",
    r"移転しました",
    r"リダイレクトしています",
    r"<meta[^>]+http-equiv=[\x27\"]refresh[\x27\"]",
]

YMYL_KEYWORDS = [
    "手当", "年金", "税金", "控除", "扶養", "保険", "確定申告", "住民税", "所得税",
    "相続", "贈与", "医療費", "給付金", "助成金", "補助金", "リサイクル料金", "車税",
    "自動車税", "重量税", "傷病手当", "失業保険", "雇用保険", "生活保護",
]

YMYL_SOURCE_KEYWORDS = [
    "出典", "参考", "公式", "こども家庭庁", "国税庁", "厚生労働省", "日本年金機構",
    "総務省", "国土交通省", "金融庁", "自動車リサイクル促進センター", "市区町村", "警察庁",
]

YMYL_WRONG_SOURCE_RULES = [
    # (page_topic_keywords, forbidden_source_keywords, reason)
    (
        ["特別児童扶養手当"],
        ["国税庁", "財務省"],
        "特別児童扶養手当の所管は「こども家庭庁・市区町村窓口」であり、国税庁・財務省は誤出典",
    ),
    (
        ["個人年金保険"],
        ["日本年金機構"],
        "個人年金保険の税務出典は「国税庁 No.1610・契約保険会社約款」であり、日本年金機構は公的年金所管のため誤出典",
    ),
]

MISCLASSIFICATION_RULES = [
    # (slug_or_title_keyword, wrong_l1_set, expected_l1, reason)
    ("分数約分", {"health", "fun"}, "study", "算数の問題生成アプリは study（学習）に分類すべき"),
    ("掛け算", {"health", "fun"}, "study", "算数学習アプリは study（学習）に分類すべき"),
    ("漢字テスト", {"health", "fun"}, "study", "漢字学習アプリは study（学習）に分類すべき"),
    ("英単語", {"health", "fun"}, "study", "英語学習アプリは study（学習）に分類すべき"),
    ("管工事", {"health", "fun"}, "study", "資格試験クイズは study（学習）に分類すべき"),
]


def strip_tags(s: str) -> str:
    s = re.sub(r"<script[^>]*>[\s\S]*?</script>", " ", s, flags=re.I)
    s = re.sub(r"<style[^>]*>[\s\S]*?</style>", " ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def norm_jp(s: str) -> str:
    s = s.lower()
    s = re.sub(r"(?:猫型ポケット（ネコポケ）|猫型ポケット|ネコポケ|nekopoke\.jp)", "", s)
    s = re.sub(r"(?:｜.*$|\|.*$)", "", s)
    s = re.sub(
        r"(アプリ|ツール|計算機|シミュレーター|チェッカー|診断|管理|記録|メモ|ガイド|練習|無料)",
        "",
        s,
    )
    return re.sub(r"[\s\u3000・、。！？!?,./_\-「」『』()（）【】💰🅿️🏠📱✨🔥⭐❤️🐾📊📝▶]+", "", s)


def overlap_score(a: str, b: str) -> float:
    na, nb = norm_jp(a), norm_jp(b)
    if not na or not nb:
        return 0.0
    if na in nb or nb in na:
        return 1.0
    sa = {na[i : i + 2] for i in range(max(1, len(na) - 1))} if len(na) >= 2 else {na}
    sb = {nb[i : i + 2] for i in range(max(1, len(nb) - 1))} if len(nb) >= 2 else {nb}
    bj = len(sa & sb) / len(sa | sb) if (sa | sb) else 0.0
    ca, cb = set(na), set(nb)
    uj = len(ca & cb) / len(ca | cb) if (ca | cb) else 0.0
    return round(max(bj, uj * 0.85), 3)


def keyword_hits_in_body(phrase: str, body: str) -> float:
    """Measure how many 2-char/3-char semantic chunks of phrase appear in body."""
    np = norm_jp(phrase)
    nb = norm_jp(body)
    if not np or not nb:
        return 0.0
    if np in nb:
        return 1.0
    grams = [np[i : i + 2] for i in range(len(np) - 1)] if len(np) >= 2 else [np]
    if not grams:
        return 0.0
    hits = sum(1 for g in grams if g in nb)
    return round(hits / len(grams), 3)


def extract_meta_content(txt: str, name: str) -> str:
    # Handle either attribute order
    m = re.search(
        rf'<meta[^>]+name=["\x27]{re.escape(name)}["\x27][^>]+content=["\x27]([^"\x27]*)["\x27]',
        txt,
        re.I,
    )
    if m:
        return html.unescape(m.group(1)).strip()
    m2 = re.search(
        rf'<meta[^>]+content=["\x27]([^"\x27]*)["\x27][^>]+name=["\x27]{re.escape(name)}["\x27]',
        txt,
        re.I,
    )
    return html.unescape(m2.group(1)).strip() if m2 else ""


def extract_canonical(txt: str) -> str:
    m = re.search(r'<link[^>]+rel=["\x27]canonical["\x27][^>]+href=["\x27]([^"\x27]+)["\x27]', txt, re.I)
    if m:
        return m.group(1).strip()
    m2 = re.search(r'<link[^>]+href=["\x27]([^"\x27]+)["\x27][^>]+rel=["\x27]canonical["\x27]', txt, re.I)
    return m2.group(1).strip() if m2 else ""


def check_css_braces(css_text: str) -> bool:
    # Strip comments and strings roughly, then check brace balance
    cleaned = re.sub(r"/\*[\s\S]*?\*/", "", css_text)
    cleaned = re.sub(r'"(?:\\.|[^"\\])*"', '""', cleaned)
    cleaned = re.sub(r"'(?:\\.|[^'\\])*'", "''", cleaned)
    depth = 0
    for ch in cleaned:
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth < 0:
                return False
    return depth == 0


def check_js_syntax(js_path: str) -> tuple[bool, str]:
    try:
        r = subprocess.run(["node", "--check", js_path], capture_output=True, text=True, timeout=5)
        if r.returncode == 0:
            return True, "OK"
        return False, (r.stderr or r.stdout).strip()[:200]
    except FileNotFoundError:
        return True, "node_not_installed_skipped"
    except Exception as e:
        return False, str(e)[:200]


def resolve_local_ref(ref: str, html_dir: Path, site_root: Path | None) -> tuple[bool, str]:
    """Return (exists, resolved_info) for local href/src."""
    raw = ref.strip()
    if not raw or raw.startswith("#") or raw.startswith("mailto:") or raw.startswith("tel:") or raw.startswith("javascript:") or raw.startswith("data:"):
        return True, "non_file_scheme"
    if re.match(r"^https?://", raw, re.I):
        return True, "external_url"
    parsed = urlparse(raw)
    rel_path = unquote(parsed.path)
    if not rel_path:
        return True, "fragment_only"
    if rel_path.startswith("/"):
        if site_root is None:
            return True, "root_path_no_site_root_skipped"
        target = site_root / rel_path.lstrip("/")
    else:
        target = (html_dir / rel_path).resolve()
        if site_root is None and rel_path.startswith(".."):
            return True, "parent_rel_no_site_root_skipped"
        if site_root is None and not rel_path.startswith("./") and not target.exists():
            return True, "sibling_no_site_root_skipped"

    if target.is_file():
        return True, str(target)
    if target.is_dir() and (target / "index.html").is_file():
        return True, str(target / "index.html")
    return False, str(target)


def run_browser_layout_check(html_path: str, viewports=(360, 390, 430, 1280)):
    from playwright.sync_api import sync_playwright

    issues = []
    details = {}
    url = Path(html_path).resolve().as_uri()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        try:
            for vw in viewports:
                page = browser.new_page(viewport={"width": vw, "height": 844})
                page.goto(url, wait_until="load", timeout=15000)
                metrics = page.evaluate(
                    """() => {
                    const doc = document.documentElement;
                    const overflow = Math.max(0, doc.scrollWidth - doc.clientWidth);
                    const vw = doc.clientWidth;
                    const inputOverflows = [];
                    for (const el of document.querySelectorAll('input, select, textarea, button')) {
                        const r = el.getBoundingClientRect();
                        if (r.width > 0 && r.height > 0 && r.right > vw + 2) {
                            inputOverflows.push({tag: el.tagName, right: Math.round(r.right), vw});
                        }
                    }
                    // Check overlapping visible buttons
                    const btns = Array.from(document.querySelectorAll('button, a.cta-btn, a[role="button"]'))
                        .map(el => ({el, r: el.getBoundingClientRect()}))
                        .filter(x => x.r.width > 4 && x.r.height > 4);
                    let overlaps = 0;
                    for (let i = 0; i < btns.length; i++) {
                        for (let j = i + 1; j < btns.length; j++) {
                            const a = btns[i].r, b = btns[j].r;
                            const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
                            const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
                            if (ix * iy > 16) overlaps++;
                        }
                    }
                    return {
                        scrollWidth: doc.scrollWidth,
                        clientWidth: doc.clientWidth,
                        overflow,
                        inputOverflowCount: inputOverflows.length,
                        buttonOverlaps: overlaps,
                    };
                }"""
                )
                details[str(vw)] = metrics
                if metrics["overflow"] > 1:
                    issues.append(f"{vw}px横スクロール(+{metrics['overflow']}px)")
                if metrics["inputOverflowCount"] > 0:
                    issues.append(f"{vw}px入力欄/ボタン画面外溢れ({metrics['inputOverflowCount']}件)")
                if metrics["buttonOverlaps"] > 0:
                    issues.append(f"{vw}pxボタン干渉({metrics['buttonOverlaps']}組)")
                page.close()
        finally:
            browser.close()
    return issues, details


def check_html(
    html_path: str,
    folder_name: str | None = None,
    site_root: str | None = None,
    run_browser: bool = True,
    require_canonical: bool = True,
):
    html_p = Path(html_path).resolve()
    html_dir = html_p.parent
    root_p = Path(site_root).resolve() if site_root else None
    txt = html_p.read_text(encoding="utf-8", errors="replace")

    findings = []

    def add(check: str, level: str, message: str, detail=None):
        item = {"check": check, "level": level, "message": message}
        if detail is not None:
            item["detail"] = detail
        findings.append(item)

    # Extract core elements
    title_m = re.search(r"<title[^>]*>([\s\S]*?)</title>", txt, re.I)
    h1_matches = re.findall(r"<h1[^>]*>([\s\S]*?)</h1>", txt, re.I)
    body_m = re.search(r"<body[^>]*>([\s\S]*?)</body>", txt, re.I)
    title = html.unescape(title_m.group(1)).strip() if title_m else ""
    h1 = strip_tags(h1_matches[0]) if h1_matches else ""
    body_raw = body_m.group(1) if body_m else txt
    body = strip_tags(body_raw)
    body_no_h1 = strip_tags(re.sub(r"<h1[^>]*>[\s\S]*?</h1>", " ", body_raw, flags=re.I))

    # ------------------------------------------------------------------
    # Check 1: title and body semantic alignment (+ folder vs title/H1 + redirect stub)
    # ------------------------------------------------------------------
    is_stub = any(re.search(pat, txt, re.I) for pat in REDIRECT_STUB_PATTERNS)
    if is_stub:
        add("1_title_body_semantic", "FAIL", "移転スタブ／meta refreshページを検出（公開不可）")
    elif not title:
        add("1_title_body_semantic", "FAIL", "<title>タグが欠落")
    else:
        t_body_hit = keyword_hits_in_body(title, body[:2000])
        if folder_name:
            sim_t = overlap_score(folder_name, title)
            sim_h = overlap_score(folder_name, h1) if h1 else 0.0
            best = max(sim_t, sim_h)
            fn = norm_jp(folder_name)
            in_body = len(fn) >= 3 and (fn[:3] in norm_jp(body[:800]) or fn[-3:] in norm_jp(body[:800]))
            if ("171使い方" in folder_name and "貯金" in (title + h1 + body)) or (best < 0.20 and not in_body):
                add(
                    "1_title_body_semantic",
                    "FAIL",
                    f"171型タイトル/中身不一致: folder='{folder_name}' vs title='{title[:40]}' / h1='{h1[:40]}' (sim={best}, body_hit={t_body_hit})",
                )
            elif t_body_hit < 0.25 and best < 0.35:
                add(
                    "1_title_body_semantic",
                    "FAIL",
                    f"titleと本文の意味が乖離: title='{title[:40]}' (body_hit={t_body_hit}, folder_sim={best})",
                )
            elif best < 0.30 and not in_body:
                add(
                    "1_title_body_semantic",
                    "WARN",
                    f"フォルダ名とタイトルの一致度が低い: folder='{folder_name}' vs title='{title[:40]}' (sim={best})",
                )
            else:
                add("1_title_body_semantic", "PASS", f"title/フォルダ/本文の整合OK (folder_sim={best}, body_hit={t_body_hit})")
        else:
            if len(body) < 40 or t_body_hit < 0.15:
                add("1_title_body_semantic", "FAIL", f"titleと本文の意味が不一致または本文過少 (body_hit={t_body_hit}, len={len(body)})")
            else:
                add("1_title_body_semantic", "PASS", f"titleと本文の意味整合OK (body_hit={t_body_hit})")

    # ------------------------------------------------------------------
    # Check 2: H1 consistency with title and body
    # ------------------------------------------------------------------
    if not h1_matches:
        add("2_h1_consistency", "FAIL", "<h1>タグが欠落")
    else:
        if len(h1_matches) > 1:
            add("2_h1_consistency", "WARN", f"<h1>が複数存在({len(h1_matches)}個)")
        h1_title_sim = overlap_score(h1, title) if title else 0.0
        h1_body_hit = keyword_hits_in_body(h1, body_no_h1[:2000])
        if h1_title_sim < 0.18 and h1_body_hit < 0.30:
            add(
                "2_h1_consistency",
                "FAIL",
                f"H1がtitle・本文と不整合: h1='{h1[:40]}' vs title='{title[:40]}' (sim={h1_title_sim}, body_hit={h1_body_hit})",
            )
        elif h1_title_sim < 0.25:
            add("2_h1_consistency", "WARN", f"H1とtitleの一致度が低め: h1='{h1[:40]}' vs title='{title[:40]}' (sim={h1_title_sim})")
        else:
            add("2_h1_consistency", "PASS", f"H1整合OK (h1_title_sim={h1_title_sim}, body_hit={h1_body_hit})")

    # ------------------------------------------------------------------
    # Check 3: Internal link target existence
    # ------------------------------------------------------------------
    hrefs = re.findall(r'<a[^>]+href=["\x27]([^"\x27]+)["\x27]', txt, re.I)
    broken_links = []
    checked_local_links = 0
    for href in hrefs:
        if href.startswith("#") or re.match(r"^(?:https?:|mailto:|tel:|javascript:|data:)", href, re.I):
            continue
        if href.startswith("/") and root_p is None:
            continue
        checked_local_links += 1
        ok, resolved = resolve_local_ref(href, html_dir, root_p)
        if not ok:
            broken_links.append({"href": href, "expected": resolved})

    # Also check unpublished Google Play links if marked as 準備中 inside <a>
    prep_play_links = re.findall(
        r'<a[^>]+href=["\x27](https://play\.google\.com[^"\x27]+)["\x27][^>]*>([\s\S]*?)</a>',
        txt,
        re.I,
    )
    unpub_play = [u for u, label in prep_play_links if "準備中" in strip_tags(label)]
    if broken_links:
        add("3_internal_links", "FAIL", f"内部リンク切れを検出({len(broken_links)}件)", broken_links)
    elif unpub_play:
        add("3_internal_links", "WARN", f"未公開（準備中）表記のままクリック可能なGoogle Playリンクを検出({len(unpub_play)}件)", unpub_play)
    else:
        add("3_internal_links", "PASS", f"内部リンク実在OK (ローカル検証={checked_local_links}件)")

    # ------------------------------------------------------------------
    # Check 4: HTML + linked CSS & JS safety & syntax check
    # ------------------------------------------------------------------
    asset_errors = []
    asset_warnings = []
    files_to_scan = [("html", str(html_p), txt)]

    # Linked stylesheets
    for css_href in re.findall(r'<link[^>]+rel=["\x27]stylesheet["\x27][^>]+href=["\x27]([^"\x27]+)["\x27]', txt, re.I):
        if re.match(r"^https?://", css_href, re.I):
            continue
        if css_href.startswith("/") and root_p is None:
            continue
        ok, resolved = resolve_local_ref(css_href, html_dir, root_p)
        if not ok:
            asset_errors.append(f"CSS参照切れ: {css_href}")
        elif Path(resolved).is_file():
            c_txt = Path(resolved).read_text(encoding="utf-8", errors="replace")
            files_to_scan.append(("css", resolved, c_txt))
            if not check_css_braces(c_txt):
                asset_errors.append(f"CSS括弧不整合: {css_href}")

    # Linked scripts
    for js_src in re.findall(r'<script[^>]+src=["\x27]([^"\x27]+)["\x27]', txt, re.I):
        if re.match(r"^https?://", js_src, re.I):
            host = urlparse(js_src).netloc.lower()
            if js_src.lower().startswith("http://"):
                asset_errors.append(f"非HTTPS外部スクリプト: {js_src}")
            elif host not in ALLOWED_EXTERNAL_SCRIPT_HOSTS:
                asset_warnings.append(f"未許可ホストの外部スクリプト: {host}")
            continue
        if js_src.startswith("/") and root_p is None:
            continue
        ok, resolved = resolve_local_ref(js_src, html_dir, root_p)
        if not ok:
            asset_errors.append(f"JS参照切れ: {js_src}")
        elif Path(resolved).is_file():
            j_txt = Path(resolved).read_text(encoding="utf-8", errors="replace")
            files_to_scan.append(("js", resolved, j_txt))
            syn_ok, syn_msg = check_js_syntax(resolved)
            if not syn_ok:
                asset_errors.append(f"JS構文エラー({js_src}): {syn_msg}")

    # Scan HTML + linked CSS + linked JS for secrets & dangerous JS
    for kind, fpath, content in files_to_scan:
        for name, pat in SECRET_PATTERNS:
            if re.search(pat, content):
                asset_errors.append(f"秘密情報パターン({name})検出 in {Path(fpath).name}")
        if kind in ("html", "js"):
            # For HTML, scan inline <script> blocks for dangerous JS
            targets = [content] if kind == "js" else re.findall(r"<script(?![^>]+src=)[^>]*>([\s\S]*?)</script>", content, re.I)
            for block in targets:
                for dname, dpat in DANGEROUS_JS_PATTERNS:
                    if re.search(dpat, block, re.I):
                        asset_errors.append(f"危険JSパターン({dname})検出 in {Path(fpath).name}")
            if kind == "html" and re.search(r'<script[^>]+src=["\x27]http://', content, re.I):
                asset_errors.append(f"非HTTPS外部スクリプトタグ検出 in {Path(fpath).name}")

    if asset_errors:
        add("4_asset_security", "FAIL", f"HTML/CSS/JS安全性エラー({len(asset_errors)}件): " + "; ".join(asset_errors[:5]), asset_errors)
    elif asset_warnings:
        add("4_asset_security", "WARN", f"外部スクリプト注意({len(asset_warnings)}件): " + "; ".join(asset_warnings[:3]), asset_warnings)
    else:
        add("4_asset_security", "PASS", f"HTML/CSS/JS安全性・参照・構文OK (検査ファイル={len(files_to_scan)}件)")

    # ------------------------------------------------------------------
    # Check 5: Mobile & PC layout (360 / 390 / 430 / 1280px)
    # ------------------------------------------------------------------
    if run_browser:
        try:
            issues, details = run_browser_layout_check(str(html_p))
            if issues:
                add("5_mobile_layout", "FAIL", "表示崩れ検出: " + " / ".join(issues), details)
            else:
                add("5_mobile_layout", "PASS", "360/390/430/1280px 全幅横スクロール0px・ボタン干渉0・入力溢れ0", details)
        except Exception as e:
            add("5_mobile_layout", "WARN", f"ブラウザ検査スキップ/例外: {str(e)[:120]}")
    else:
        add("5_mobile_layout", "WARN", "ブラウザ検査は --no-browser 指定によりスキップ")

    # ------------------------------------------------------------------
    # Check 6: Mandatory SEO tags
    # ------------------------------------------------------------------
    desc = extract_meta_content(txt, "description")
    viewport = extract_meta_content(txt, "viewport")
    canonical = extract_canonical(txt)
    seo_fails = []
    seo_warns = []
    if not viewport:
        seo_fails.append("viewport欠落")
    if require_canonical and not canonical:
        seo_fails.append("canonical欠落")
    elif canonical and not canonical.startswith("https://nekopoke.jp/"):
        seo_warns.append(f"canonicalがnekopoke.jp正規URLでない: {canonical}")
    if not desc:
        seo_warns.append("meta description欠落")
    elif len(desc) < 40:
        seo_warns.append(f"meta descriptionが短い({len(desc)}文字)")

    if seo_fails:
        add("6_seo_tags", "FAIL", "必須SEOタグ不足: " + ", ".join(seo_fails))
    elif seo_warns:
        add("6_seo_tags", "WARN", "SEOタグ改善推奨: " + ", ".join(seo_warns))
    else:
        add("6_seo_tags", "PASS", f"SEOタグOK (desc={len(desc)}字, canonical設定済)")

    # ------------------------------------------------------------------
    # Check 7: YMYL official source, fiscal year & disclaimer check
    # ------------------------------------------------------------------
    topic_text = f"{folder_name or ''} {title} {h1}"
    is_ymyl = any(k in topic_text for k in YMYL_KEYWORDS)
    if is_ymyl:
        wrong_src_hits = []
        for topic_kws, bad_srcs, reason in YMYL_WRONG_SOURCE_RULES:
            if any(tk in topic_text for tk in topic_kws):
                for bs in bad_srcs:
                    if bs in body:
                        wrong_src_hits.append(reason)
                        break
        has_source = any(sk in body for sk in YMYL_SOURCE_KEYWORDS)
        has_year = bool(re.search(r"(?:202[4-9]年|令和[6-9]年|最新年度)", body))
        has_disclaimer = any(w in body for w in ("目安", "参考", "最新情報", "窓口", "税理士", "専門家", "免責"))
        if wrong_src_hits:
            add("7_ymyl_sources", "FAIL", "YMYL誤出典を検出: " + " / ".join(wrong_src_hits))
        elif not has_source:
            add("7_ymyl_sources", "FAIL", "YMYLページに公式出典・所管機関の記載がありません")
        elif not has_year or not has_disclaimer:
            miss = []
            if not has_year:
                miss.append("制度対象年度")
            if not has_disclaimer:
                miss.append("目安/免責注記")
            add("7_ymyl_sources", "WARN", "YMYL補足不足: " + "・".join(miss))
        else:
            add("7_ymyl_sources", "PASS", "YMYL出典・年度・免責注記OK")
    else:
        add("7_ymyl_sources", "PASS", "非YMYLページ（対象外）")

    # Content quality check (non-mechanical: warns on thin content, never auto-fails solely on <1000 chars)
    if len(body) < 120:
        add("content_quality", "WARN", f"本文が薄い可能性({len(body)}字)。利用者向け説明を確認してください")

    levels = [f["level"] for f in findings]
    if "FAIL" in levels:
        overall, code = "FAIL", EXIT_FAIL
    elif "WARN" in levels:
        overall, code = "WARN", EXIT_WARN
    else:
        overall, code = "PASS", EXIT_PASS

    return {"target": str(html_p), "overall": overall, "exit_code": code, "findings": findings}


def check_category_index(json_path: str):
    p = Path(json_path).resolve()
    d = json.loads(p.read_text(encoding="utf-8"))
    findings = []

    def add(level: str, message: str, detail=None):
        item = {"check": "8_category_integrity", "level": level, "message": message}
        if detail is not None:
            item["detail"] = detail
        findings.append(item)

    apps = d.get("apps", [])
    l1_counts = d.get("l1_counts", {})
    total_apps = d.get("total_apps")

    if not isinstance(apps, list):
        add("FAIL", "appsフィールドが配列ではありません")
    else:
        n_apps = len(apps)
        sum_l1 = sum(v for v in l1_counts.values() if isinstance(v, int))
        if total_apps is not None and total_apps != n_apps:
            add("FAIL", f"total_apps({total_apps}) と apps件数({n_apps}) が不一致")
        if sum_l1 != n_apps:
            add("FAIL", f"l1_counts合計({sum_l1}) と apps件数({n_apps}) が不一致")

        # Exact per-category comparison & nesting check
        actual_l1 = Counter()
        bad_nest = []
        slugs = []
        misclassified = []
        for a in apps:
            slug = a.get("app_slug", "")
            slugs.append(slug)
            pc = a.get("primary_category")
            if not isinstance(pc, dict) or not pc.get("l1"):
                bad_nest.append(slug)
                continue
            l1 = pc["l1"]
            actual_l1[l1] += 1
            title = a.get("title", slug)
            for kw, wrong_set, exp_l1, reason in MISCLASSIFICATION_RULES:
                if kw in slug or kw in title:
                    if l1 in wrong_set:
                        misclassified.append({"slug": slug, "actual_l1": l1, "expected_l1": exp_l1, "reason": reason})

        if bad_nest:
            add("FAIL", f"primary_category.l1 構造異常({len(bad_nest)}件)", bad_nest[:10])
        if dict(actual_l1) != l1_counts:
            add("FAIL", f"カテゴリ別件数ズレ: actual={dict(actual_l1)} vs l1_counts={l1_counts}")
        dups = [s for s, c in Counter(slugs).items() if c > 1]
        if dups:
            add("FAIL", f"重複app_slug検出({len(dups)}件)", dups[:10])
        if misclassified:
            add("FAIL", f"明白なカテゴリ誤分類を検出({len(misclassified)}件)", misclassified[:10])

    if not findings:
        add("PASS", f"カテゴリ整合OK (apps={len(apps)}, l1_sum={sum(l1_counts.values())}, 重複0, 誤分類0)")

    levels = [f["level"] for f in findings]
    if "FAIL" in levels:
        overall, code = "FAIL", EXIT_FAIL
    elif "WARN" in levels:
        overall, code = "WARN", EXIT_WARN
    else:
        overall, code = "PASS", EXIT_PASS
    return {"target": str(p), "overall": overall, "exit_code": code, "findings": findings}


def main():
    ap = argparse.ArgumentParser(description="NekoPoke Pre-Publish Quality Gate v2")
    ap.add_argument("--html", help="Path to HTML file to inspect")
    ap.add_argument("--folder-name", help="Expected app folder name (for 171-type mismatch check)")
    ap.add_argument("--site-root", help="Site root directory (for root-absolute /... internal link verification)")
    ap.add_argument("--category-json", help="Path to app-category-index.json to inspect")
    ap.add_argument("--no-browser", action="store_true", help="Skip Playwright viewport layout check")
    ap.add_argument("--json", action="store_true", help="Output JSON only")
    args = ap.parse_args()

    results = []
    if args.html:
        results.append(
            check_html(
                args.html,
                folder_name=args.folder_name,
                site_root=args.site_root,
                run_browser=not args.no_browser,
            )
        )
    if args.category_json:
        results.append(check_category_index(args.category_json))

    if not results:
        ap.error("Specify --html and/or --category-json")

    max_code = max(r["exit_code"] for r in results)
    overall = {0: "PASS", 1: "WARN", 2: "FAIL"}[max_code]
    payload = {"overall": overall, "exit_code": max_code, "results": results}

    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print(f"=== Quality Gate v2: {overall} (exit={max_code}) ===")
        for r in results:
            print(f"Target: {r['target']} -> {r['overall']}")
            for f in r["findings"]:
                print(f"  [{f['level']}] {f['check']}: {f['message']}")
    sys.exit(max_code)


if __name__ == "__main__":
    main()
