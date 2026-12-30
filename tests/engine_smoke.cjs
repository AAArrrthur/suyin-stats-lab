// 逻辑推演引擎 + 数据模块 冒烟测试（Node 直接运行，无需浏览器）
const assert = require('assert');
const S = require('../src/stats.js');
const E = require('../src/engine.js');
const D = require('../src/dataio.js');

const cases = [
  { name: '两组独立-正态齐', a: { goal: 'diff', varType: 'continuous', design: 'two_indep', normality: 'normal', equalVar: 'equal' }, expect: 'ind_t' },
  { name: '两组独立-正态不齐', a: { goal: 'diff', varType: 'continuous', design: 'two_indep', normality: 'normal', equalVar: 'unequal' }, expect: 'welch_t' },
  { name: '两组独立-偏态', a: { goal: 'diff', varType: 'continuous', design: 'two_indep', normality: 'non_normal', equalVar: 'unequal' }, expect: 'mw' },
  { name: '配对-正态', a: { goal: 'diff', varType: 'continuous', design: 'two_paired', normality: 'normal' }, expect: 'paired_t' },
  { name: '配对-非正态', a: { goal: 'diff', varType: 'continuous', design: 'two_paired', normality: 'non_normal' }, expect: 'wilcoxon' },
  { name: '多组独立-齐', a: { goal: 'diff', varType: 'continuous', design: 'multi_indep', normality: 'normal', equalVar: 'equal' }, expect: 'anova' },
  { name: '多组独立-不齐', a: { goal: 'diff', varType: 'continuous', design: 'multi_indep', normality: 'normal', equalVar: 'unequal' }, expect: 'welch_anova' },
  { name: '多组独立-非正态', a: { goal: 'diff', varType: 'continuous', design: 'multi_indep', normality: 'non_normal' }, expect: 'kw' },
  { name: '单样本', a: { goal: 'diff', varType: 'continuous', design: 'one', normality: 'normal' }, expect: 'one_t' },
  { name: '比例-期望足够', a: { goal: 'freq', design: 'two_indep', expected: 'ok' }, expect: 'chi2' },
  { name: '比例-期望偏小', a: { goal: 'freq', design: 'two_indep', expected: 'small' }, expect: 'fisher' },
  { name: '线性相关', a: { goal: 'rel', relType: 'both_normal_linear' }, expect: 'pearson' },
  { name: '等级相关', a: { goal: 'rel', relType: 'nonlinear_or_ordinal' }, expect: 'spearman' }
];

let fails = 0;
for (const c of cases) {
  const rec = E.recommend(c.a);
  assert.strictEqual(rec.methodId, c.expect, `${c.name}: 期望 ${c.expect}, 实得 ${rec.methodId}`);
  assert.ok(Array.isArray(rec.steps) && rec.steps.length >= 1, `${c.name}: 缺少推理链`);
  assert.ok(Array.isArray(rec.excluded) && rec.excluded.length >= 1, `${c.name}: 缺少排除理由`);
  const para = E.buildMethodsParagraph({ methodId: rec.methodId, pValue: 0.0234, statText: 't(48) = 2.35', mu0: 0 });
  assert.ok(para.includes('统计学方法') && para.includes('0.023'), '方法段落模板异常');
  console.log(`PASS ${c.name} -> ${rec.methodId}（排除误选项 ${rec.excluded.length} 个）`);
}

// 验证样本数据都能被真实计算内核消化
const datasets = D.getSampleDatasets();
for (const ds of datasets) {
  const parsed = D.parseCSV(ds.csv);
  assert.ok(parsed.rowCount >= 20 && parsed.headers.length === 2, `示例 ${ds.id} 解析异常`);
  const a = D.parseCSV(ds.csv).columns[parsed.headers[0]].filter(Number.isFinite);
  const b = D.parseCSV(ds.csv).columns[parsed.headers[1]].filter(Number.isFinite);
  if (ds.mode === 'paired') S.pairedT(a, b); else if (ds.id === 'two_unequal') S.independentT(a, b, false); else S.independentT(a, b, true);
  S.normalityCheck(a);
}
const t3 = D.buildThreeLineTable('测试表', ['A', 'B'], [['<script>', '1.2']], '注');
assert.ok(!t3.includes('<script>') && t3.includes('&lt;script&gt;'), '三线表必须转义 HTML 防注入');
console.log('SUMMARY: engine & dataio smoke tests all PASSED (fails=0)');
