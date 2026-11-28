/* 猫ポケ工場: 税金アプリ共通の「控除額・壁」データ（金額は円）
 * 出典（2026-11-28確認）: 国税庁 タックスアンサー No.1199(基礎控除)・1410(給与所得控除)・2260(税率)・1195(配偶者特別控除)・1175/1180(扶養・勤労学生)・1900(副業20万円)、
 *   総務省・仙台市(令和9年度個人住民税の改正)、厚生労働省・日本年金機構(社会保険の適用拡大)。詳細は TAX_SOURCES.md（猫ポケ工場側の作業メモ）。
 * 年ごとの違い:
 *   2026 = 令和8年分（2026年中の収入 / 令和9年度住民税）。基礎控除104万円・給与所得控除の最低74万円
 *   2025 = 令和7年分（2025年中の収入 / 令和8年度住民税）。基礎控除95万円・給与所得控除の最低65万円
 *   2024 = 令和6年分以前（基礎控除48万円・給与所得控除の最低55万円）
 * 住民税の基礎控除は所得税と別で、最高43万円のまま（令和9年度も変更なし）。
 */
(function (g) {
  'use strict';
  var LIMITS = {
    2026: { dep: 620000, depRev: 1360000, taxFreeRev: 1780000, spouseSpecialMax: 1330000, spouseSpecialRev: 2070000,
            specialRelFrom: 620000, specialRelTo: 1230000, specialRelRev: 1970000, student: 890000, studentRev: 1630000, label: '令和8年分' },
    2025: { dep: 580000, depRev: 1230000, taxFreeRev: 1600000, spouseSpecialMax: 1330000, spouseSpecialRev: 2015999,
            specialRelFrom: 580000, specialRelTo: 1230000, specialRelRev: 1880000, student: 850000, studentRev: 1500000, label: '令和7年分' },
    2024: { dep: 480000, depRev: 1030000, taxFreeRev: 1030000, spouseSpecialMax: 1330000, spouseSpecialRev: 2010000,
            specialRelFrom: 0, specialRelTo: 0, specialRelRev: 0, student: 750000, studentRev: 1300000, label: '令和6年分以前' }
  };
  function ry(y) { return y >= 2026 ? 2026 : (y === 2025 ? 2025 : 2024); }

  // 給与所得控除額（所得税。住民税も同じ金額）
  function salaryDeduction(rev, y) {
    y = ry(y || 2026);
    var min = y === 2026 ? 740000 : (y === 2025 ? 650000 : 550000);
    if (y === 2026 && rev <= 2200000) return Math.min(rev, 740000);
    if (y === 2025 && rev <= 1900000) return Math.min(rev, 650000);
    if (y === 2024) {
      if (rev <= 1625000) return Math.min(rev, 550000);
      if (rev <= 1800000) return rev * 0.4 - 100000;
    }
    if (rev <= 3600000) return rev * 0.3 + 80000;
    if (rev <= 6600000) return rev * 0.2 + 440000;
    if (rev <= 8500000) return rev * 0.1 + 1100000;
    return 1950000;
  }
  // 給与所得の金額（収入 - 給与所得控除。令和8年分の219万円台の特例も反映）
  function salaryIncome(rev, y) {
    y = ry(y || 2026);
    if (y === 2026 && rev >= 2191000 && rev < 2200000) {
      return rev < 2193000 ? 1451000 : (rev < 2196000 ? 1453000 : 1456000);
    }
    return Math.max(0, rev - salaryDeduction(rev, y));
  }
  // 所得税の基礎控除（合計所得金額から）
  function basicDeduction(total, y) {
    y = y || 2026;
    var T;
    if (y <= 2019) return 380000;            // 令和元年分以前は一律38万円
    if (y >= 2028) T = [[1320000, 990000], [23500000, 620000], [24000000, 480000], [24500000, 320000], [25000000, 160000]]; // 令和10年分以後
    else y = ry(y);
    if (!T) T = y === 2026
      ? [[4890000, 1040000], [6550000, 670000], [23500000, 620000], [24000000, 480000], [24500000, 320000], [25000000, 160000]]
      : y === 2025
      ? [[1320000, 950000], [3360000, 880000], [4890000, 680000], [6550000, 630000], [23500000, 580000], [24000000, 480000], [24500000, 320000], [25000000, 160000]]
      : [[24000000, 480000], [24500000, 320000], [25000000, 160000]];
    for (var i = 0; i < T.length; i++) if (total <= T[i][0]) return T[i][1];
    return 0;
  }
  // 住民税の基礎控除（令和9年度も最高43万円のまま）
  function resBasicDeduction(total) {
    if (total <= 24000000) return 430000;
    if (total <= 24500000) return 290000;
    if (total <= 25000000) return 150000;
    return 0;
  }
  // 所得税の速算表（課税所得は1,000円未満切り捨て）。復興特別所得税2.1%は含まない
  function incomeTax(taxable) {
    taxable = Math.floor(Math.max(0, taxable) / 1000) * 1000;
    var t = [[1950000, 0.05, 0], [3300000, 0.10, 97500], [6950000, 0.20, 427500], [9000000, 0.23, 636000],
             [18000000, 0.33, 1536000], [40000000, 0.40, 2796000], [Infinity, 0.45, 4796000]];
    for (var i = 0; i < t.length; i++) if (taxable < t[i][0]) return { rate: t[i][1], tax: Math.floor(taxable * t[i][1] - t[i][2]) };
  }
  // 配偶者特別控除（配偶者の合計所得 → 控除額。納税者本人の合計所得900万円以下の場合）
  function spouseSpecial(spouseIncome, y) {
    y = ry(y || 2026);
    var s = y === 2026 ? 620000 : 580000; // 配偶者控除と特別控除の境目
    if (spouseIncome <= s) return 380000;
    if (spouseIncome <= 950000) return 380000;
    var steps = [[1000000, 360000], [1050000, 310000], [1100000, 260000], [1150000, 210000], [1200000, 160000], [1250000, 110000], [1300000, 60000], [1330000, 30000]];
    for (var i = 0; i < steps.length; i++) if (spouseIncome <= steps[i][0]) return steps[i][1];
    return 0;
  }
  // 特定親族特別控除（19〜22歳の親族の合計所得 → 控除額）令和7年分以降
  function specialRelative(inc, y) {
    y = ry(y || 2026);
    if (y < 2025) return 0;
    var from = y === 2026 ? 620000 : 580000;
    if (inc <= from) return 630000; // 特定扶養親族（扶養控除）63万円
    var steps = [[850000, 630000], [900000, 610000], [950000, 510000], [1000000, 410000], [1050000, 310000], [1100000, 210000], [1150000, 110000], [1200000, 60000], [1230000, 30000]];
    for (var i = 0; i < steps.length; i++) if (inc <= steps[i][0]) return steps[i][1];
    return 0;
  }
  g.NekoTax = {
    limits: function (y) { return LIMITS[ry(y || 2026)]; },
    salaryDeduction: salaryDeduction, salaryIncome: salaryIncome,
    basicDeduction: basicDeduction, resBasicDeduction: resBasicDeduction,
    incomeTax: incomeTax, spouseSpecial: spouseSpecial, specialRelative: specialRelative
  };
})(typeof window !== 'undefined' ? window : globalThis);
