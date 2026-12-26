#!/usr/bin/env python3
"""
WO-NEKOPOKE-FACTORY-FINAL-COMPLETION-0005
Legacy 8,982-Page Low-Load Verification Script v2
With Thread-Safe GlobalRateLimiter (Process-Wide Rate Control + Token Bucket + 429/5xx Global Backoff)

Design guarantees:
  1. Never relies on per-worker sleep alone: all workers share a single GlobalRateLimiter lock.
  2. Global minimum interval + token bucket prevent bursts even under multi-worker concurrency.
  3. On HTTP 429 or 5xx, all workers observe a shared global backoff window.
  4. Never treats unverified rows (8,533 remaining) as verified: status is strictly one of
     {"実測済み", "未確認", "取得失敗"}.
  5. Code-level protection guard: any row with ga4_views>0, gsc_clicks>0, or gsc_impressions>0
     is strictly protected and cannot be classified into 404/410候補.
"""

import argparse
import csv
import html
import json
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path


class GlobalRateLimiter:
    """
    Process-wide thread-safe rate limiter combining:
      - Global minimum interval between ANY two requests across all workers
      - Token bucket cap to prevent burst spikes
      - Global backoff triggered on HTTP 429 / 5xx responses
    """

    def __init__(
        self,
        min_interval_sec: float = 0.35,
        burst_capacity: float = 1.0,
        refill_per_sec: float | None = None,
        backoff_base_sec: float = 2.0,
        max_backoff_sec: float = 30.0,
    ):
        if min_interval_sec <= 0:
            raise ValueError("min_interval_sec must be > 0")
        self.min_interval_sec = float(min_interval_sec)
        self.burst_capacity = float(max(1.0, burst_capacity))
        self.refill_per_sec = float(refill_per_sec) if refill_per_sec else (1.0 / self.min_interval_sec)
        self.backoff_base_sec = float(backoff_base_sec)
        self.max_backoff_sec = float(max_backoff_sec)

        self._lock = threading.Lock()
        self._tokens = self.burst_capacity
        self._last_refill = time.monotonic()
        self._last_dispatch = 0.0
        self._backoff_until = 0.0
        self._consecutive_errors = 0
        self.total_acquired = 0
        self.total_backoffs = 0

    def acquire(self) -> float:
        """Block until a global request slot is available. Returns monotonic dispatch timestamp."""
        while True:
            wait_sec = 0.0
            with self._lock:
                now = time.monotonic()
                # 1. Refill token bucket
                elapsed = max(0.0, now - self._last_refill)
                self._tokens = min(self.burst_capacity, self._tokens + elapsed * self.refill_per_sec)
                self._last_refill = now

                # 2. Check global backoff window
                if now < self._backoff_until:
                    wait_sec = self._backoff_until - now
                else:
                    # 3. Check global minimum inter-request interval
                    since_last = now - self._last_dispatch if self._last_dispatch > 0 else self.min_interval_sec
                    interval_wait = max(0.0, self.min_interval_sec - since_last)
                    token_wait = max(0.0, (1.0 - self._tokens) / self.refill_per_sec) if self._tokens < 1.0 else 0.0
                    wait_sec = max(interval_wait, token_wait)
                    if wait_sec <= 0.0:
                        self._tokens = max(0.0, self._tokens - 1.0)
                        self._last_dispatch = now
                        self.total_acquired += 1
                        return now
            # Sleep outside lock so other threads can inspect/register backoffs cleanly
            time.sleep(min(wait_sec, 0.5))

    def record_success(self) -> None:
        with self._lock:
            self._consecutive_errors = 0

    def record_throttle_or_error(self, retry_after_sec: float | None = None) -> float:
        """Engage a global backoff across all workers. Returns applied backoff duration."""
        with self._lock:
            self._consecutive_errors += 1
            computed = min(self.max_backoff_sec, self.backoff_base_sec * (2 ** (self._consecutive_errors - 1)))
            dur = max(computed, float(retry_after_sec)) if retry_after_sec else computed
            self._backoff_until = max(self._backoff_until, time.monotonic() + dur)
            self.total_backoffs += 1
            return dur


def is_protected_row(row: dict) -> bool:
    """Return True if the page has ANY recorded GA4 or GSC activity."""
    ga4 = int(row.get("ga4_views") or 0)
    gc = int(row.get("gsc_clicks") or 0)
    gi = int(row.get("gsc_impressions") or 0)
    return (ga4 > 0) or (gc > 0) or (gi > 0)


def enforce_protection(row: dict, proposed_classification: str) -> tuple[str, str]:
    """
    Guarantee that protected pages can NEVER be assigned to 404/410候補.
    Returns (safe_classification, protection_status).
    """
    if is_protected_row(row):
        if proposed_classification == "404/410候補":
            return "改善する", "保護対象(アクセス実績あり・404禁止ガード発動)"
        return proposed_classification, "保護対象(アクセス実績あり・削除/無断変更禁止)"
    return proposed_classification, "通常対象(個別承認必須)"


def strip_tags(s: str) -> str:
    s = re.sub(r"<script[^>]*>[\s\S]*?</script>", " ", s, flags=re.I)
    s = re.sub(r"<style[^>]*>[\s\S]*?</style>", " ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def fetch_one(url: str, limiter: GlobalRateLimiter, timeout: float = 12.0) -> dict:
    """Fetch a single URL through the shared GlobalRateLimiter."""
    limiter.acquire()
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "NekoPokeAuditBot/2.0 (read-only; global-rate-limited)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = int(resp.getcode() or 0)
            raw = resp.read(250_000).decode("utf-8", errors="replace")
            limiter.record_success()
            title_m = re.search(r"<title[^>]*>([\s\S]*?)</title>", raw, re.I)
            h1_m = re.search(r"<h1[^>]*>([\s\S]*?)</h1>", raw, re.I)
            canon_m = re.search(r'<link[^>]+rel=["\x27]canonical["\x27][^>]+href=["\x27]([^"\x27]+)["\x27]', raw, re.I)
            noindex = bool(re.search(r'<meta[^>]+name=["\x27]robots["\x27][^>]+noindex', raw, re.I))
            body = strip_tags(raw)[:300]
            return {
                "verification_status": "実測済み",
                "http_status": str(status),
                "actual_title": html.unescape(title_m.group(1)).strip() if title_m else "",
                "actual_h1": strip_tags(h1_m.group(1)) if h1_m else "",
                "canonical": canon_m.group(1).strip() if canon_m else "",
                "has_noindex": "YES" if noindex else "NO",
                "body_excerpt": body,
                "error": "",
            }
    except urllib.error.HTTPError as e:
        if e.code == 429 or e.code >= 500:
            ra = e.headers.get("Retry-After") if e.headers else None
            ra_f = float(ra) if (ra and ra.isdigit()) else None
            limiter.record_throttle_or_error(ra_f)
            return {
                "verification_status": "取得失敗",
                "http_status": str(e.code),
                "actual_title": "未確認",
                "actual_h1": "未確認",
                "canonical": "未確認",
                "has_noindex": "未確認",
                "body_excerpt": "",
                "error": f"HTTPError {e.code} (global backoff triggered)",
            }
        # 404/410 etc. is a real observed HTTP status
        return {
            "verification_status": "実測済み",
            "http_status": str(e.code),
            "actual_title": "",
            "actual_h1": "",
            "canonical": "",
            "has_noindex": "NO",
            "body_excerpt": "",
            "error": f"HTTPError {e.code}",
        }
    except Exception as e:
        limiter.record_throttle_or_error()
        return {
            "verification_status": "取得失敗",
            "http_status": "未確認",
            "actual_title": "未確認",
            "actual_h1": "未確認",
            "canonical": "未確認",
            "has_noindex": "未確認",
            "body_excerpt": "",
            "error": str(e)[:120],
        }


def run_batch(
    input_csv: str,
    output_csv: str,
    limit: int = 300,
    workers: int = 3,
    min_interval_sec: float = 0.5,
    dry_run: bool = False,
):
    with open(input_csv, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))

    # Select only unverified rows (never overwrite already verified rows)
    targets = [i for i, r in enumerate(rows) if r.get("verification_status") == "未確認"][:limit]
    if dry_run:
        return {
            "total_rows": len(rows),
            "unverified_total": sum(1 for r in rows if r.get("verification_status") == "未確認"),
            "selected_batch": len(targets),
            "protected_in_all": sum(1 for r in rows if is_protected_row(r)),
            "dry_run": True,
        }

    limiter = GlobalRateLimiter(min_interval_sec=min_interval_sec, burst_capacity=1.0)
    updated = 0
    failed = 0

    with ThreadPoolExecutor(max_workers=max(1, workers)) as ex:
        fut_map = {ex.submit(fetch_one, rows[idx]["url"], limiter): idx for idx in targets}
        for fut in as_completed(fut_map):
            idx = fut_map[fut]
            res = fut.result()
            rows[idx]["verification_status"] = res["verification_status"]
            rows[idx]["http_status"] = res["http_status"]
            rows[idx]["actual_title"] = res["actual_title"]
            rows[idx]["actual_h1"] = res["actual_h1"]
            if res["verification_status"] == "実測済み":
                updated += 1
            else:
                failed += 1

    # Enforce protection invariant on all rows before saving
    for r in rows:
        safe_cls, prot = enforce_protection(r, r.get("classification", ""))
        if "classification" in r:
            r["classification"] = safe_cls
        if "protection_status" in r:
            r["protection_status"] = prot

    out_p = Path(output_csv)
    out_p.parent.mkdir(parents=True, exist_ok=True)
    with open(out_p, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    return {
        "total_rows": len(rows),
        "batch_verified": updated,
        "batch_failed": failed,
        "remaining_unverified": sum(1 for r in rows if r.get("verification_status") == "未確認"),
        "global_requests": limiter.total_acquired,
        "global_backoffs": limiter.total_backoffs,
    }


def main():
    ap = argparse.ArgumentParser(description="Legacy 8,982-page verifier v2 with GlobalRateLimiter")
    ap.add_argument("--input", default="/workspace/nekopoke-exec-0004/NEKOPOKE_LEGACY_PAGE_VERIFIED.csv")
    ap.add_argument("--output", required=True)
    ap.add_argument("--limit", type=int, default=300, help="Max unverified URLs to check in this batch")
    ap.add_argument("--workers", type=int, default=3, help="Concurrent worker threads (all gated by GlobalRateLimiter)")
    ap.add_argument("--min-interval", type=float, default=0.5, help="Global minimum seconds between ANY two requests")
    ap.add_argument("--dry-run", action="store_true", help="Inspect counts without making HTTP requests")
    args = ap.parse_args()

    summary = run_batch(
        input_csv=args.input,
        output_csv=args.output,
        limit=args.limit,
        workers=args.workers,
        min_interval_sec=args.min_interval,
        dry_run=args.dry_run,
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
