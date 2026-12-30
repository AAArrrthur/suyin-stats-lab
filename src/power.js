/**
 * 溯因推演台 - 样本量与检验功效计算模块
 * 非中心 t 分布：对卡方分母变量求期望的精确恒等式（自适应 Simpson 积分）
 * 非中心 F 分布：泊松加权的正则化不完全 Beta 级数（精确混合表示）
 * 全部本地浏览器计算，零 API 成本。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./stats.js'));
  } else {
    root.SuyinPower = factory(root.SuyinStats);
  }
})(typeof self !== 'undefined' ? self : this, function (S) {
  'use strict';

  function simpson(f, a, b, fa, fm, fb, whole, eps, depth) {
    const c = 0.5 * (a + b), lc = 0.5 * (a + c), rc = 0.5 * (c + b);
    const flc = f(lc), frc = f(rc);
    const left = ((c - a) / 6) * (fa + 4 * flc + fm);
    const right = ((b - c) / 6) * (fm + 4 * frc + fb);
    if (depth <= 0 || Math.abs(left + right - whole) <= 15 * eps) {
      return left + right + (left + right - whole) / 15;
    }
    return simpson(f, a, c, fa, flc, fm, left, eps / 2, depth - 1) +
      simpson(f, c, b, fm, frc, fb, right, eps / 2, depth - 1);
  }

  function adaptiveSimpson(f, a, b, tol) {
    const fa = f(a), fb = f(b), m = 0.5 * (a + b), fm = f(m);
    const whole = ((b - a) / 6) * (fa + 4 * fm + fb);
    return simpson(f, a, b, fa, fm, fb, whole, tol, 18);
  }

  function noncentralTCdf(t, df, nc) {
    const shape = df / 2;
    const lgShape = S.logGamma(shape);
    // 令 V ~ χ²(df)，对 y = V/2 ~ Gamma(shape, 1) 求期望：E[Φ(t*sqrt(2y/df) - nc)]
    const f = (y) => {
      if (y <= 0) return 0;
      const logDens = (shape - 1) * Math.log(y) - y - lgShape;
      return Math.exp(logDens) * S.normCdf(t * Math.sqrt((2 * y) / df) - nc);
    };
    const mu = shape, sigma = Math.sqrt(2 * shape);
    const lo = Math.max(1e-12, mu - 12 * sigma), hi = mu + 15 * sigma;
    return Math.min(1, Math.max(0, adaptiveSimpson(f, lo, hi, 1e-11)));
  }

  function noncentralFCdf(x, df1, df2, lambda) {
    if (x <= 0) return 0;
    if (lambda <= 1e-12) return S.fCdf(x, df1, df2);
    const xb = (df1 * x) / (df1 * x + df2);
    const halfLam = lambda / 2;
    const startJ = Math.max(0, Math.floor(halfLam - 14 * Math.sqrt(halfLam + 1)));
    const endJ = Math.ceil(halfLam + 16 * Math.sqrt(halfLam + 1)) + 10;
    let sumW = 0, sumWX = 0;
    for (let j = startJ; j <= endJ; j++) {
      const w = Math.exp(-halfLam + j * Math.log(halfLam) - S.logGamma(j + 1));
      sumW += w;
      sumWX += w * S.betainc(j + df1 / 2, df2 / 2, xb);
    }
    return Math.min(1, Math.max(0, sumWX / sumW));
  }

  function twoSampleTPower(n1, n2, effectD, alpha = 0.05, twoSided = true) {
    if (n1 < 2 || n2 < 2) return 0;
    const df = n1 + n2 - 2, nc = effectD * Math.sqrt((n1 * n2) / (n1 + n2));
    const crit = twoSided ? S.tInv(1 - alpha / 2, df) : S.tInv(1 - alpha, df);
    return twoSided ? (1 - noncentralTCdf(crit, df, nc) + noncentralTCdf(-crit, df, nc)) : (1 - noncentralTCdf(crit, df, nc));
  }

  function oneSampleTPower(n, effectD, alpha = 0.05, twoSided = true) {
    if (n < 2) return 0;
    const df = n - 1, nc = effectD * Math.sqrt(n);
    const crit = twoSided ? S.tInv(1 - alpha / 2, df) : S.tInv(1 - alpha, df);
    return twoSided ? (1 - noncentralTCdf(crit, df, nc) + noncentralTCdf(-crit, df, nc)) : (1 - noncentralTCdf(crit, df, nc));
  }

  function twoProportionPower(n1, n2, p1, p2, alpha = 0.05, twoSided = true) {
    if (n1 < 1 || n2 < 1 || p1 <= 0 || p1 >= 1 || p2 <= 0 || p2 >= 1) return 0;
    const pBar = (p1 + p2) / 2;
    const seH0 = Math.sqrt(pBar * (1 - pBar) * (1 / n1 + 1 / n2));
    const seAlt = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2) || 1e-12;
    const diff = Math.abs(p2 - p1);
    const zCrit = twoSided ? S.normInv(1 - alpha / 2) : S.normInv(1 - alpha);
    const upper = S.normCdf((zCrit * seH0 - diff) / seAlt);
    const lower = twoSided ? S.normCdf((-zCrit * seH0 - diff) / seAlt) : 0;
    return Math.min(1, Math.max(0, upper + lower));
  }

  function anovaPower(nPerGroup, k, fEffect, alpha = 0.05) {
    const N = nPerGroup * k, df1 = k - 1, df2 = N - k;
    if (df2 < 1) return 0;
    const fCrit = S.fInv(1 - alpha, df1, df2);
    return 1 - noncentralFCdf(fCrit, df1, df2, fEffect * fEffect * N);
  }

  function findMinSample(calcPowerFn, targetPower, minN = 3, maxN = 100000) {
    let n = minN;
    while (n < maxN && calcPowerFn(n) < targetPower) n = n <= 20 ? n + 1 : Math.ceil(n * 1.1);
    if (n > minN && n <= maxN) {
      let hi = n, lo = Math.max(minN, Math.floor(n / 1.1) - 1);
      while (lo + 1 < hi) { const mid = Math.floor((lo + hi) / 2); if (calcPowerFn(mid) >= targetPower) hi = mid; else lo = mid; }
      n = hi;
    }
    const p = calcPowerFn(n);
    return { n, power: p, reachable: p >= targetPower - 1e-9 };
  }

  // Cohen's f 与效应量转换辅助
  function cohensF2FromEta(etaSq) { return etaSq / (1 - etaSq); }

  return {
    noncentralTCdf, noncentralFCdf,
    twoSampleTPower, oneSampleTPower, twoProportionPower, anovaPower,
    findMinSample, cohensF2FromEta
  };
});
