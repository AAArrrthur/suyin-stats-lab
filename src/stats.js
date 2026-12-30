/**
 * 溯因推演台 - 纯确定性统计计算内核
 * 零外部依赖、零网络请求、零大模型调用。所有计算在用户浏览器本地完成。
 * 所有分布函数与检验公式均经 SciPy 1.18 数值对拍验证（见 tests/）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SuyinStats = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EPS = 3e-14;
  const FPMIN = 1e-300;

  // Lanczos 近似 log Gamma(z)
  const LG_C = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
  ];
  function logGamma(z) {
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
    z -= 1;
    let x = LG_C[0];
    for (let i = 1; i < 9; i++) x += LG_C[i] / (z + i);
    const t = z + 7.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }

  function betacf(a, b, x) {
    const qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - (qab * x) / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 500; m++) {
      const m2 = 2 * m;
      let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      h *= d * c;
      aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }

  function betainc(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const lnFront = logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log1p(-x);
    const front = Math.exp(lnFront);
    if (x < (a + 1) / (a + b + 2)) return (front * betacf(a, b, x)) / a;
    return 1 - (front * betacf(b, a, 1 - x)) / b;
  }

  function gammaincc(a, x) {
    if (x < 0 || a <= 0) return NaN;
    if (x === 0) return 1;
    if (x < a + 1) {
      let ap = a, sum = 1 / a, del = sum;
      for (let n = 1; n <= 1000; n++) {
        ap += 1;
        del *= x / ap;
        sum += del;
        if (Math.abs(del) < Math.abs(sum) * EPS) break;
      }
      const p = sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
      return Math.max(0, Math.min(1, 1 - p));
    }
    let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
    for (let i = 1; i <= 1000; i++) {
      const an = -i * (i - a);
      b += 2;
      d = an * d + b;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = b + an / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return Math.max(0, Math.min(1, h * Math.exp(-x + a * Math.log(x) - logGamma(a))));
  }

  function gammainc(a, x) { return 1 - gammaincc(a, x); }

  function normCdf(x) {
    if (x > 38) return 1;
    if (x < -38) return 0;
    // 对负半轴直接算下尾，避免 1-p 抵消精度损失
    if (x >= 0) return 1 - 0.5 * gammaincc(0.5, (x * x) / 2);
    return 0.5 * gammaincc(0.5, (x * x) / 2);
  }

  function normInv(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const pLow = 0.02425, pHigh = 1 - pLow;
    let x;
    if (p < pLow) {
      const q = Math.sqrt(-2 * Math.log(p));
      x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else if (p <= pHigh) {
      const q = p - 0.5, r = q * q;
      x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    } else {
      const q = Math.sqrt(-2 * Math.log1p(-p));
      x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    for (let k = 0; k < 2; k++) {
      const err = normCdf(x) - p;
      const pdf = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
      const u = err / pdf;
      x = x - u / (1 + (x * u) / 2);
    }
    return x;
  }

  function invertCdf(cdfFn, p, lo, hi) {
    let a = lo, b = hi;
    for (let i = 0; i < 100; i++) {
      const mid = 0.5 * (a + b);
      if (cdfFn(mid) < p) a = mid; else b = mid;
    }
    return 0.5 * (a + b);
  }

  function tCdf(t, df) {
    if (t === 0) return 0.5;
    const x = df / (df + t * t);
    const tail = 0.5 * betainc(df / 2, 0.5, x);
    return t > 0 ? 1 - tail : tail;
  }
  function tInv(p, df) {
    if (p <= 0 || p >= 1) return p <= 0 ? -Infinity : Infinity;
    if (df > 1e6) return normInv(p);
    return invertCdf((t) => tCdf(t, df), p, -1e5, 1e5);
  }
  function chi2Cdf(x, k) { return x <= 0 ? 0 : gammainc(k / 2, x / 2); }
  function chi2Inv(p, k) { return invertCdf((x) => chi2Cdf(x, k), p, 0, Math.max(1000, k * 50)); }
  function fCdf(x, d1, d2) { return x <= 0 ? 0 : betainc(d1 / 2, d2 / 2, (d1 * x) / (d1 * x + d2)); }
  function fInv(p, d1, d2) { return invertCdf((x) => fCdf(x, d1, d2), p, 0, 1e7); }

  // 基础统计量
  function cleanNums(arr) { return (arr || []).filter((v) => typeof v === 'number' && Number.isFinite(v)).map(Number); }
  function mean(arr) { if (!arr.length) return NaN; let s = 0; for (const v of arr) s += v; return s / arr.length; }
  function variance(arr) {
    const n = arr.length;
    if (n < 2) return NaN;
    const m = mean(arr);
    let ss = 0; for (const v of arr) ss += (v - m) * (v - m);
    return ss / (n - 1);
  }
  function sd(arr) { const v = variance(arr); return v >= 0 ? Math.sqrt(v) : 0; }
  function quantile(arr, q) {
    const s = [...arr].sort((a, b) => a - b);
    if (!s.length) return NaN;
    const h = (s.length - 1) * q, lo = Math.floor(h), hi = Math.ceil(h);
    return s[lo] + (s[hi] - s[lo]) * (h - lo);
  }
  function median(arr) { return quantile(arr, 0.5); }
  function describe(arr) {
    const x = cleanNums(arr), n = x.length, s = sd(x);
    return { n, mean: mean(x), sd: s, se: n ? s / Math.sqrt(n) : NaN, median: median(x), q1: quantile(x, 0.25), q3: quantile(x, 0.75), min: n ? Math.min(...x) : NaN, max: n ? Math.max(...x) : NaN };
  }

  function rankWithTies(arr) {
    const indexed = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
    const ranks = new Array(arr.length), tieSizes = [];
    let k = 0;
    while (k < indexed.length) {
      let j = k;
      while (j + 1 < indexed.length && indexed[j + 1].v === indexed[k].v) j++;
      const r = (k + j + 2) / 2;
      for (let m = k; m <= j; m++) ranks[indexed[m].i] = r;
      if (j > k) tieSizes.push(j - k + 1);
      k = j + 1;
    }
    return { ranks, tieSizes };
  }

  function oneSampleT(arr, mu0 = 0) {
    const x = cleanNums(arr), n = x.length;
    if (n < 2) throw new Error('样本量不足（至少需 2 个有效数值）');
    const m = mean(x), s = sd(x), se = s / Math.sqrt(n), df = n - 1;
    const t = se === 0 ? 0 : (m - mu0) / se;
    const p = Math.min(1, 2 * tCdf(-Math.abs(t), df));
    const tcrit = tInv(0.975, df);
    return {
      method: '单样本 t 检验', n, mean: m, sd: s, se, mu0,
      statistic: t, statName: 't', df, pValue: p,
      ciLow: m - tcrit * se, ciHigh: m + tcrit * se,
      effectName: "Cohen's d", effectSize: s === 0 ? 0 : (m - mu0) / s
    };
  }

  function independentT(a, b, equalVar = false) {
    const x = cleanNums(a), y = cleanNums(b);
    const n1 = x.length, n2 = y.length;
    if (n1 < 2 || n2 < 2) throw new Error('两组样本量均需至少 2 个');
    const m1 = mean(x), m2 = mean(y), s1 = sd(x), s2 = sd(y), diff = m1 - m2;
    let se, df;
    const sp2 = ((n1 - 1) * s1 * s1 + (n2 - 1) * s2 * s2) / (n1 + n2 - 2);
    if (equalVar) {
      se = Math.sqrt(sp2 * (1 / n1 + 1 / n2));
      df = n1 + n2 - 2;
    } else {
      const v1 = (s1 * s1) / n1, v2 = (s2 * s2) / n2;
      se = Math.sqrt(v1 + v2);
      df = se === 0 ? n1 + n2 - 2 : ((v1 + v2) * (v1 + v2)) / ((v1 * v1) / (n1 - 1) + (v2 * v2) / (n2 - 1));
    }
    const t = se === 0 ? 0 : diff / se;
    const p = Math.min(1, 2 * tCdf(-Math.abs(t), df));
    const tcrit = tInv(0.975, df);
    const sp = Math.sqrt(sp2);
    return {
      method: equalVar ? '独立样本 t 检验' : 'Welch t 检验（异方差校正）',
      n1, n2, mean1: m1, sd1: s1, mean2: m2, sd2: s2, diff,
      statistic: t, statName: 't', df, pValue: p,
      ciLow: diff - tcrit * se, ciHigh: diff + tcrit * se,
      effectName: "Cohen's d", effectSize: sp === 0 ? 0 : diff / sp
    };
  }

  function pairedT(a, b) {
    const n0 = Math.min((a || []).length, (b || []).length), diffs = [], va = [], vb = [];
    for (let i = 0; i < n0; i++) {
      if (Number.isFinite(a[i]) && Number.isFinite(b[i])) { diffs.push(a[i] - b[i]); va.push(a[i]); vb.push(b[i]); }
    }
    const r = oneSampleT(diffs, 0);
    return {
      ...r, method: '配对样本 t 检验', n: diffs.length,
      mean1: mean(va), sd1: sd(va), mean2: mean(vb), sd2: sd(vb), diff: r.mean
    };
  }

  function mannWhitney(a, b) {
    const x = cleanNums(a), y = cleanNums(b), n1 = x.length, n2 = y.length, N = n1 + n2;
    if (n1 < 1 || n2 < 1) throw new Error('两组均需至少 1 个有效观测');
    const { ranks, tieSizes } = rankWithTies([...x, ...y]);
    let sumR1 = 0; for (let i = 0; i < n1; i++) sumR1 += ranks[i];
    const U1 = sumR1 - (n1 * (n1 + 1)) / 2, muU = (n1 * n2) / 2;
    let tieTerm = 0; for (const t of tieSizes) tieTerm += (t * t * t - t);
    const varU = (n1 * n2 / 12) * ((N + 1) - tieTerm / (N * (N - 1)));
    const sdU = Math.sqrt(varU);
    const cc = U1 === muU ? 0 : (U1 > muU ? 0.5 : -0.5);
    const z = sdU === 0 ? 0 : (U1 - muU - cc) / sdU;
    return {
      method: 'Mann-Whitney U 检验（Wilcoxon 秩和检验，正态近似）',
      n1, n2, median1: median(x), q1_1: quantile(x, 0.25), q3_1: quantile(x, 0.75),
      median2: median(y), q1_2: quantile(y, 0.25), q3_2: quantile(y, 0.75),
      U: U1, zStatistic: z, statistic: U1, statName: 'U', pValue: Math.min(1, 2 * normCdf(-Math.abs(z))),
      effectName: 'r（z/√N）', effectSize: sdU ? Math.abs(z) / Math.sqrt(N) : 0
    };
  }

  function wilcoxonSignedRank(a, b) {
    const n0 = Math.min((a || []).length, (b || []).length), diffs = [];
    for (let i = 0; i < n0; i++) if (Number.isFinite(a[i]) && Number.isFinite(b[i]) && a[i] !== b[i]) diffs.push(a[i] - b[i]);
    const n = diffs.length;
    if (n < 1) return { method: 'Wilcoxon 符号秩检验（正态近似）', n: n0, effectiveN: 0, Wplus: 0, zStatistic: 0, statistic: 0, statName: 'W', pValue: 1 };
    const { ranks, tieSizes } = rankWithTies(diffs.map(Math.abs));
    let wplus = 0; for (let i = 0; i < n; i++) if (diffs[i] > 0) wplus += ranks[i];
    const mu = (n * (n + 1)) / 4;
    let tieTerm = 0; for (const t of tieSizes) tieTerm += (t * t * t - t);
    const v = (n * (n + 1) * (2 * n + 1)) / 24 - tieTerm / 48;
    const sdW = Math.sqrt(Math.max(v, 0));
    const cc = wplus === mu ? 0 : (wplus > mu ? 0.5 : -0.5);
    const z = sdW === 0 ? 0 : (wplus - mu - cc) / sdW;
    return { method: 'Wilcoxon 符号秩检验（正态近似）', n: n0, effectiveN: n, Wplus: wplus, zStatistic: z, statistic: wplus, statName: 'W', pValue: Math.min(1, 2 * normCdf(-Math.abs(z))) };
  }

  function oneWayAnova(groups) {
    const gs = groups.map(cleanNums).filter((g) => g.length > 0);
    const k = gs.length, all = gs.flat(), N = all.length;
    if (k < 2 || N <= k) throw new Error('方差分析组数不足或自由度非正');
    const gm = mean(all);
    let ssb = 0, ssw = 0;
    for (const g of gs) {
      const m = mean(g);
      ssb += g.length * (m - gm) * (m - gm);
      for (const v of g) ssw += (v - m) * (v - m);
    }
    const df1 = k - 1, df2 = N - k, msw = ssw / df2, F = msw === 0 ? 0 : (ssb / df1) / msw;
    return { method: '单因素方差分析（One-way ANOVA）', k, N, ssb, ssw, statistic: F, statName: 'F', df1, df2, pValue: Math.min(1, 1 - fCdf(F, df1, df2)), effectName: 'η²', effectSize: (ssb + ssw) ? ssb / (ssb + ssw) : 0 };
  }

  function leveneTest(groups) {
    const gs = groups.map(cleanNums).filter((g) => g.length >= 2);
    if (gs.length < 2) throw new Error('方差齐性检验至少需两组且每组≥2个样本');
    const absDev = gs.map((g) => { const c = median(g); return g.map((v) => Math.abs(v - c)); });
    const res = oneWayAnova(absDev);
    return { method: 'Levene 方差齐性检验（Brown-Forsythe 中位数中心）', statistic: res.statistic, statName: 'F', df1: res.df1, df2: res.df2, pValue: res.pValue };
  }

  function welchAnova(groups) {
    const gs = groups.map(cleanNums).filter((g) => g.length >= 2);
    const k = gs.length;
    if (k < 2) throw new Error('至少需两组有效数据');
    const means = gs.map(mean), vs = gs.map(variance), ns = gs.map((g) => g.length);
    const ws = ns.map((n, i) => n / vs[i]), W = ws.reduce((a, b) => a + b, 0);
    const mw = ws.reduce((s, w, i) => s + w * means[i], 0) / W;
    let num = 0, dsum = 0;
    for (let i = 0; i < k; i++) { num += ws[i] * (means[i] - mw) * (means[i] - mw); dsum += Math.pow(1 - ws[i] / W, 2) / (ns[i] - 1); }
    num /= (k - 1);
    const den = 1 + (2 * (k - 2) / (k * k - 1)) * dsum, F = num / den, df1 = k - 1, df2 = (k * k - 1) / (3 * dsum);
    return { method: 'Welch 单因素方差分析（异方差校正）', k, statistic: F, statName: 'F', df1, df2, pValue: Math.min(1, Math.max(0, 1 - fCdf(F, df1, df2))) };
  }

  function kruskalWallis(groups) {
    const gs = groups.map(cleanNums).filter((g) => g.length > 0);
    const k = gs.length, all = gs.flat(), N = all.length;
    if (k < 2) throw new Error('至少需两组');
    const { ranks, tieSizes } = rankWithTies(all);
    let sumTerm = 0, offset = 0;
    for (const g of gs) { let rSum = 0; for (let i = 0; i < g.length; i++) rSum += ranks[offset++]; sumTerm += (rSum * rSum) / g.length; }
    const h0 = (12 / (N * (N + 1))) * sumTerm - 3 * (N + 1);
    let tieTerm = 0; for (const t of tieSizes) tieTerm += (t * t * t - t);
    const H = h0 / (1 - tieTerm / (N * N * N - N) || 1), df = k - 1;
    return { method: 'Kruskal-Wallis H 检验（K 独立样本秩和检验）', k, N, statistic: H, statName: 'χ²', df, pValue: Math.min(1, Math.max(0, 1 - chi2Cdf(H, df))) };
  }

  function chiSquare(table) {
    const r = table.length, c = table[0].length;
    const rowSums = table.map((row) => row.reduce((a, b) => a + b, 0));
    const colSums = Array.from({ length: c }, (_, j) => table.reduce((s, row) => s + row[j], 0));
    const N = rowSums.reduce((a, b) => a + b, 0);
    let chi2 = 0, minExp = Infinity, below5 = 0, total = 0;
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) {
      const e = (rowSums[i] * colSums[j]) / N;
      if (e > 0) { chi2 += Math.pow(table[i][j] - e, 2) / e; if (e < minExp) minExp = e; if (e < 5) below5++; }
      total++;
    }
    const df = (r - 1) * (c - 1);
    return {
      method: 'Pearson 卡方独立性检验', N, statistic: chi2, statName: 'χ²', df,
      pValue: df > 0 ? Math.min(1, Math.max(0, 1 - chi2Cdf(chi2, df))) : NaN,
      minExpected: minExp, cellsBelow5: below5, totalCells: total,
      effectName: "Cramér's V", effectSize: (N > 0 && Math.min(r - 1, c - 1) > 0) ? Math.sqrt(chi2 / (N * Math.min(r - 1, c - 1))) : NaN
    };
  }

  function fisherExact2x2(table) {
    const a = table[0][0], b = table[0][1], c = table[1][0], d = table[1][1];
    const r1 = a + b, r2 = c + d, col1 = a + c, N = r1 + r2;
    const lc = (n, k) => (k < 0 || k > n) ? -Infinity : logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
    const lp = (x) => lc(r1, x) + lc(r2, col1 - x) - lc(N, col1);
    const lo = Math.max(0, col1 - r2), hi = Math.min(r1, col1), lpObs = lp(a);
    let sumP = 0;
    for (let x = lo; x <= hi; x++) { const v = lp(x); if (v <= lpObs + 1e-9) sumP += Math.exp(v); }
    const or = (b === 0 || c === 0) ? Infinity : (a * d) / (b * c);
    return { method: 'Fisher 精确概率检验（双侧）', N, a, b, c, d, statistic: or, statName: 'OR', pValue: Math.min(1, sumP), oddsRatio: or };
  }

  function pearson(x, y) {
    const xs = [], ys = [], n = Math.min(x.length, y.length);
    for (let i = 0; i < n; i++) if (Number.isFinite(x[i]) && Number.isFinite(y[i])) { xs.push(x[i]); ys.push(y[i]); }
    const m = xs.length, mx = mean(xs), my = mean(ys);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < m; i++) { const dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    const r = (sxx * syy) === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
    const rc = Math.max(-0.999999999999, Math.min(0.999999999999, r));
    const t = m > 2 ? (rc === 1 ? Infinity : rc * Math.sqrt((m - 2) / (1 - rc * rc))) : NaN;
    const p = m > 2 ? Math.min(1, 2 * tCdf(-Math.abs(t), m - 2)) : NaN;
    const z = 0.5 * Math.log((1 + rc) / (1 - rc)), sez = m > 3 ? 1 / Math.sqrt(m - 3) : NaN;
    return { method: 'Pearson 线性相关分析', n: m, r, statistic: t, statName: 't', df: m - 2, pValue: p, ciLow: Math.tanh(z - 1.959964 * sez), ciHigh: Math.tanh(z + 1.959964 * sez), effectName: 'r', effectSize: r };
  }

  function spearman(x, y) {
    const n = Math.min(x.length, y.length), xs = [], ys = [];
    for (let i = 0; i < n; i++) if (Number.isFinite(x[i]) && Number.isFinite(y[i])) { xs.push(x[i]); ys.push(y[i]); }
    const rx = rankWithTies(xs).ranks, ry = rankWithTies(ys).ranks, res = pearson(rx, ry);
    return { ...res, method: 'Spearman 等级相关分析', rho: res.r };
  }

  // 正态性综合评估：Anderson-Darling + 偏度峰度 + Q-Q 图数据点
  function normalityCheck(arr) {
    const x = cleanNums(arr).sort((a, b) => a - b), n = x.length;
    if (n < 3) return { n, note: '有效样本少于 3 个，无法评估分布形态' };
    const m = mean(x), s = sd(x);
    if (s === 0) return { n, adStat: 0, adP: 1, skewness: 0, kurtosis: 0, normalPass: true, note: '数据完全无变异（所有值相等）' };
    let skewSum = 0, kurtSum = 0, adSum = 0;
    for (let i = 0; i < n; i++) {
      const z = (x[i] - m) / s;
      skewSum += z * z * z;
      kurtSum += z * z * z * z;
      const f1 = Math.min(1 - 1e-15, Math.max(1e-15, normCdf(z)));
      const z2 = (x[n - 1 - i] - m) / s;
      const f2 = Math.min(1 - 1e-15, Math.max(1e-15, normCdf(z2)));
      adSum += (2 * (i + 1) - 1) * (Math.log(f1) + Math.log(1 - f2));
    }
    const skewness = skewSum / n;
    const kurtosis = kurtSum / n - 3;
    const a2 = -n - adSum / n;
    const a2star = a2 * (1 + 0.75 / n + 2.25 / (n * n));
    let p;
    if (a2star >= 0.6) p = Math.exp(1.2937 - 5.709 * a2star + 0.0186 * a2star * a2star);
    else if (a2star >= 0.34) p = Math.exp(0.9177 - 4.279 * a2star - 1.38 * a2star * a2star);
    else if (a2star >= 0.2) p = 1 - Math.exp(-8.318 + 42.796 * a2star - 59.938 * a2star * a2star);
    else p = 1 - Math.exp(-13.436 + 101.14 * a2star - 223.73 * a2star * a2star);
    p = Math.min(0.9999, Math.max(0.00001, p));
    const qq = x.map((v, i) => ({ theoretical: normInv((i + 0.5) / n), sample: v }));
    return {
      method: 'Anderson-Darling 正态性检验（附偏度与 Q-Q 图）', n,
      statistic: a2star, statName: 'A²*', pValue: p, normalPass: p >= 0.05,
      skewness, kurtosis, qqPoints: qq,
      note: n < 8 ? '样本量极小（n<8），正态性检验功效很低，请结合 Q-Q 图与领域常识判断' :
        (p >= 0.05 ? '未拒绝正态分布假设（p ≥ 0.05）' : '拒绝正态分布假设（p < 0.05），提示分布偏态或尾部过重')
    };
  }

  return {
    logGamma, betainc, gammainc, gammaincc, normCdf, normInv,
    tCdf, tInv, chi2Cdf, chi2Inv, fCdf, fInv,
    mean, variance, sd, median, quantile, describe, cleanNums, rankWithTies,
    oneSampleT, independentT, pairedT, mannWhitney, wilcoxonSignedRank,
    leveneTest, oneWayAnova, welchAnova, kruskalWallis,
    chiSquare, fisherExact2x2, pearson, spearman, normalityCheck
  };
});
