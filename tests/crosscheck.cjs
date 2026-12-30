const fs = require('node:fs');
const path = require('node:path');
const S = require('../src/stats.js');
const P = require('../src/power.js');

const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'reference.json'), 'utf-8'));
const d = ref.data, e = ref.expected;
let fails = 0, maxErr = 0;

function check(name, actual, expected, tol = 1e-7) {
  const err = Math.abs(actual - expected);
  if (Number.isFinite(err)) maxErr = Math.max(maxErr, err);
  const ok = Number.isFinite(err) && err <= tol;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(26)} js=${actual.toPrecision(12)}  ref=${expected.toPrecision(12)}  err=${err.toExponential(2)}`);
  if (!ok) fails++;
}

check('oneSampleT.stat', S.oneSampleT(d.a, 10).statistic, e.oneSampleT.stat);
check('oneSampleT.p', S.oneSampleT(d.a, 10).pValue, e.oneSampleT.p);
check('studentT.stat', S.independentT(d.a, d.b, true).statistic, e.studentT.stat);
check('studentT.p', S.independentT(d.a, d.b, true).pValue, e.studentT.p);
check('welchT.stat', S.independentT(d.a, d.b, false).statistic, e.welchT.stat);
check('welchT.p', S.independentT(d.a, d.b, false).pValue, e.welchT.p);
check('pairedT.stat', S.pairedT(d.pa, d.pb).statistic, e.pairedT.stat);
check('pairedT.p', S.pairedT(d.pa, d.pb).pValue, e.pairedT.p);
check('mannWhitney.stat', S.mannWhitney(d.a, d.skew).statistic, e.mannWhitney.stat, 1e-5);
check('mannWhitney.p', S.mannWhitney(d.a, d.skew).pValue, e.mannWhitney.p, 1e-5);
check('wilcoxon.stat', S.wilcoxonSignedRank(d.pa, d.pb).statistic, e.wilcoxon.stat, 1e-4);
check('wilcoxon.p', S.wilcoxonSignedRank(d.pa, d.pb).pValue, e.wilcoxon.p, 1e-4);
check('anova.F', S.oneWayAnova(d.g).statistic, e.anova.stat, 1e-9);
check('anova.p', S.oneWayAnova(d.g).pValue, e.anova.p, 1e-9);
check('welchAnova.F', S.welchAnova(d.g).statistic, e.welchAnova.stat, 1e-7);
check('welchAnova.p', S.welchAnova(d.g).pValue, e.welchAnova.p, 1e-7);
check('levene.F', S.leveneTest(d.g).statistic, e.levene.stat, 1e-9);
check('levene.p', S.leveneTest(d.g).pValue, e.levene.p, 1e-9);
check('kw.H', S.kruskalWallis(d.g).statistic, e.kw.stat, 1e-9);
check('kw.p', S.kruskalWallis(d.g).pValue, e.kw.p, 1e-9);
check('chi2.stat', S.chiSquare([[18, 32], [11, 39]]).statistic, e.chi2.stat, 1e-9);
check('chi2.p', S.chiSquare([[18, 32], [11, 39]]).pValue, e.chi2.p, 1e-9);
check('fisher.p', S.fisherExact2x2([[2, 9], [7, 4]]).pValue, e.fisher.p, 1e-9);
check('pearson.r', S.pearson(d.xr, d.yr).r, e.pearson.stat, 1e-12);
check('pearson.p', S.pearson(d.xr, d.yr).pValue, e.pearson.p, 1e-9);
check('spearman.rho', S.spearman(d.xr, d.yr).rho, e.spearman.stat, 1e-12);
check('spearman.p', S.spearman(d.xr, d.yr).pValue, e.spearman.p, 1e-9);

for (const [k, v] of Object.entries(e.normInv)) check(`normInv(${k})`, S.normInv(Number(k)), v, 1e-11);
for (const [k, v] of Object.entries(e.tInv)) {
  const [p, df] = k.split('_').map(Number);
  check(`tInv(${p},${df})`, S.tInv(p, df), v, 1e-9);
}

check('nct.cdf', P.noncentralTCdf(2.1, 24, 1.8), e.power.nct_cdf, 1e-9);
check('nct.cdf.neg', P.noncentralTCdf(-1.4, 15, 0.6), e.power.nct_cdf_neg, 1e-9);
check('ncf.cdf', P.noncentralFCdf(2.8, 3, 36, 4.2), e.power.ncf_cdf, 1e-9);
check('twosample.power', P.twoSampleTPower(32, 32, 0.5), e.power.twosample_power, 1e-8);

const n2s = P.findMinSample((n) => P.twoSampleTPower(n, n, 0.5, 0.05, true), 0.8, 4).n;
check('twosample.min_n_int', n2s, e.power.twosample_n_min_int, 0);
const n1s = P.findMinSample((n) => P.oneSampleTPower(n, 0.4, 0.05, true), 0.85, 3).n;
check('onesample.min_n_int', n1s, e.power.onesample_n_min_int, 0);

const h = 2 * Math.asin(Math.sqrt(0.6)) - 2 * Math.asin(Math.sqrt(0.4));
const nPropFormula = 2 * Math.pow(S.normInv(0.975) + S.normInv(0.8), 2) / (h * h);
check('twoProp.formula_n', nPropFormula, e.power.prop_n_cont, 1e-9);

const a2Raw = S.normalityCheck(d.a).statistic / (1 + 0.75 / d.a.length + 2.25 / Math.pow(d.a.length, 2));
check('anderson.raw_A2', a2Raw, e.anderson.stat_raw, 1e-12);

console.log(`\nSUMMARY: fails=${fails}, maxErr=${maxErr.toExponential(3)}`);
process.exit(fails ? 1 : 0);
