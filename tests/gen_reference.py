"""生成 SciPy 标准参考数值，供 Node 端与 src/stats.js、src/power.js 逐一对拍。"""
import json
import warnings
import numpy as np
from scipy import stats

warnings.filterwarnings('ignore')
rng = np.random.default_rng(20261230)
out = {}

a = rng.normal(10.5, 2.2, 28)
b = rng.normal(12.3, 3.5, 35)
pa = rng.normal(8, 1.5, 24)
pb = pa + rng.normal(0.8, 1.2, 24)
skew = rng.exponential(2.0, 30)

out['oneSampleT'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.ttest_1samp(a, 10.0))
out['studentT'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.ttest_ind(a, b, equal_var=True))
out['welchT'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.ttest_ind(a, b, equal_var=False))
out['pairedT'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.ttest_rel(pa, pb))
out['mannWhitney'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.mannwhitneyu(a, skew, alternative='two-sided', method='asymptotic', use_continuity=True))
out['wilcoxon'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.wilcoxon(pa, pb, zero_method='wilcox', correction=True, method='approx'))
g1, g2, g3 = rng.normal(5, 1, 18).tolist(), rng.normal(5.8, 2.5, 22).tolist(), rng.normal(6.5, 1.3, 20).tolist()
out['anova'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.f_oneway(g1, g2, g3))
out['welchAnova'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.f_oneway(g1, g2, g3, equal_var=False))
out['levene'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.levene(g1, g2, g3, center='median'))
out['kw'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.kruskal(g1, g2, g3))

tbl = np.array([[18, 32], [11, 39]])
out['chi2'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue), 'dof': int(r.dof)})(stats.chi2_contingency(tbl, correction=False))
out['fisher'] = (lambda r: {'p': float(r.pvalue)})(stats.fisher_exact([[2, 9], [7, 4]], alternative='two-sided'))
xr = rng.normal(0, 1, 40)
yr = 0.6 * xr + rng.normal(0, 1, 40)
out['pearson'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.pearsonr(xr, yr))
out['spearman'] = (lambda r: {'stat': float(r.statistic), 'p': float(r.pvalue)})(stats.spearmanr(xr, yr))

ad = stats.anderson(a, dist='norm')
out['anderson'] = {'stat_raw': float(ad.statistic), 'critical': ad.critical_values.tolist()}

out['normInv'] = {str(p): float(stats.norm.ppf(p)) for p in [1e-6, 0.001, 0.025, 0.5, 0.975, 0.999, 0.99999]}
out['tInv'] = {f'{p}_{v}': float(stats.t.ppf(p, v)) for p, v in [(0.025, 9), (0.975, 9), (0.975, 34.2), (0.99, 2.5), (0.95, 120)]}

def nct_pow2(n1, n2, d, alpha=0.05):
    df = n1 + n2 - 2
    nc = d * np.sqrt(n1 * n2 / (n1 + n2))
    crit = stats.t.ppf(1 - alpha / 2, df)
    return float(stats.nct.sf(crit, df, nc) + stats.nct.cdf(-crit, df, nc))

def min_n_nct(d, target, alpha=0.05):
    for n in range(2, 5000):
        if nct_pow2(n, n, d, alpha) >= target:
            return n
    return -1

def n1t_pow(n, d, alpha=0.05):
    df = n - 1
    nc = d * np.sqrt(n)
    crit = stats.t.ppf(1 - alpha / 2, df)
    return float(stats.nct.sf(crit, df, nc) + stats.nct.cdf(-crit, df, nc))

for n in range(3, 2000):
    if n1t_pow(n, 0.4, 0.05) >= 0.85:
        min_n1 = n
        break

# 两比例样本量（标准 Cohen's h 公式连续解与整数解）
p1, p2 = 0.4, 0.6
h = 2 * np.arcsin(np.sqrt(p2)) - 2 * np.arcsin(np.sqrt(p1))
nprop_cont = 2 * (stats.norm.ppf(0.975) + stats.norm.ppf(0.8)) ** 2 / (h * h)

out['power'] = {
    'nct_cdf': float(stats.nct.cdf(2.1, 24, 1.8)),
    'nct_cdf_neg': float(stats.nct.cdf(-1.4, 15, 0.6)),
    'ncf_cdf': float(stats.ncf.cdf(2.8, 3, 36, 4.2)),
    'twosample_power': nct_pow2(32, 32, 0.5),
    'twosample_n_min_int': min_n_nct(0.5, 0.8),
    'onesample_n_min_int': min_n1,
    'prop_n_cont': float(nprop_cont)
}

with open('tests/reference.json', 'w', encoding='utf-8') as f:
    json.dump({
        'data': {'a': a.tolist(), 'b': b.tolist(), 'pa': pa.tolist(), 'pb': pb.tolist(), 'skew': skew.tolist(),
                 'g': [g1, g2, g3], 'xr': xr.tolist(), 'yr': yr.tolist()},
        'expected': out
    }, f, ensure_ascii=False, indent=2)
print('Generated reference.json OK; min_n2=', out['power']['twosample_n_min_int'], 'min_n1=', min_n1, 'nprop_cont=', nprop_cont)
