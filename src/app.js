/* 溯因推演台 - 前端交互控制（纯本地 DOM，无任何网络请求） */
(function () {
  'use strict';
  const S = window.SuyinStats;
  const P = window.SuyinPower;
  const E = window.SuyinEngine;
  const D = window.SuyinData;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fmtP = (p) => (Number.isFinite(p) ? (p < 0.001 ? '< 0.001' : p.toFixed(3)) : '—');
  const pClass = (p) => (!Number.isFinite(p) ? '' : p < 0.05 ? 'badge-bad' : 'badge-ok');
  const statDesc = (r) => {
    if (!r || !Number.isFinite(r.statistic)) return '—';
    const dfPart = Number.isFinite(r.df) ? `(${D.fmt(r.df, 2).replace(/\.00$/, '')})` : (r.df1 ? `(${r.df1}, ${D.fmt(r.df2, 1).replace(/\.0$/, '')})` : '');
    return `${r.statName || '统计量'}${dfPart} = ${D.fmt(r.statistic, 3)}`;
  };

  /* ---------------- 1. 逻辑推演器 ---------------- */
  const answers = {};
  function renderWizard() {
    const qs = E.getVisibleQuestions(answers);
    const box = $('wizard-questions');
    box.innerHTML = qs.map((q) => {
      const opts = q.options.map((o) => `<button class="opt-btn ${answers[q.key] === o.value ? 'selected' : ''}" data-key="${q.key}" data-val="${o.value}">
        <span class="opt-label">${esc(o.label)}</span><span class="opt-desc">${esc(o.desc)}</span></button>`).join('');
      return `<div class="q-card"><div class="q-title">${esc(q.title)}</div><div class="q-hint">${esc(q.hint)}</div><div class="opt-grid">${opts}</div></div>`;
    }).join('');
    box.querySelectorAll('.opt-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.key;
        answers[k] = btn.dataset.val;
        renderWizard();
      });
    });
    const answered = qs.filter((q) => answers[q.key]).length;
    const out = $('wizard-output');
    if (answered < qs.length) {
      out.innerHTML = `<div class="result-placeholder"><p style="font-size:32px;margin:0 0 8px;">🧭</p><p><strong>已回答 ${answered} / ${qs.length} 个问题</strong></p><p>答完全部可见问题后，这里会实时生成：<br>推荐检验方法 · 分步推理链 · 易误选排除理由 · 审稿人风险预检</p></div>`;
      return;
    }
    renderRecommendation(E.recommend(answers), out);
  }

  function renderRecommendation(rec, container) {
    const reasonsHtml = (rec.steps || []).map((s) => `<li><span class="trace-rule">${esc(s.rule)}</span>${esc(s.conclusion)}</li>`).join('');
    const exclHtml = (rec.excluded || []).map((e) => `<li><strong>${esc(e.method)}</strong>：${esc(e.why)}</li>`).join('');
    const reviewHtml = (rec.reviewerChecks || []).map((r) => `<li>${esc(r)}</li>`).join('');
    const refsHtml = (rec.refs || E.GUIDELINES).map((r) => `<li><a href="${r.url}" target="_blank" rel="noopener">${esc(r.name)}</a></li>`).join('');
    container.innerHTML = `
      <div class="method-banner">
        <div class="tag">规则引擎推荐结果（0 大模型）</div>
        <div class="name">${esc(rec.methodName)}</div>
        <div class="sum">${esc(rec.summary || '')}</div>
      </div>
      <h4>推理链（为什么这么选）</h4>
      <ol class="trace-list">${reasonsHtml}</ol>
      ${exclHtml ? `<div class="box box-red"><div class="box-title">🚫 最容易误选的方法与排除理由（论文答辩/审稿高频扣分点）</div><ul>${exclHtml}</ul></div>` : ''}
      ${reviewHtml ? `<div class="box box-amber"><div class="box-title">🛡️ 审稿人风险预检（怎么提前交代最稳妥）</div><ul>${reviewHtml}</ul></div>` : ''}
      ${rec.effectAdvice ? `<div class="box box-green"><div class="box-title">📐 建议报告的效应量与指标</div><div>${esc(rec.effectAdvice)}</div></div>` : ''}
      <details><summary style="cursor:pointer;font-size:13px;font-weight:600;color:#0f4c81;">查看方法学规范参考出处（公开报告规范）</summary><ul style="font-size:12.5px;margin-top:8px;">${refsHtml}</ul></details>
    `;
  }

  $('wizard-reset').addEventListener('click', () => {
    Object.keys(answers).forEach((k) => delete answers[k]);
    renderWizard();
  });
  renderWizard();

  /* ---------------- 2. 数据体检与分析 ---------------- */
  // Tabs
  document.querySelectorAll('#analyze-tabs .tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#analyze-tabs .tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      ['continuous', 'categorical', 'correlation'].forEach((k) => {
        $('panel-' + k).classList.toggle('hidden', k !== tab.dataset.tab);
      });
    });
  });

  const samples = D.getSampleDatasets();
  const sampleBox = $('sample-buttons');
  sampleBox.innerHTML = samples.map((s) => `<button class="chip" data-sid="${s.id}">${esc(s.label.split('：')[0])}</button>`).join('');
  sampleBox.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const s = samples.find((x) => x.id === chip.dataset.sid);
      $('cont-mode').value = s.mode;
      $('cont-csv').value = s.csv;
      parseContCSV();
      runContAnalysis();
    });
  });

  // 预填默认示例方便直接体验
  $('cont-csv').value = samples[0].csv;

  let currentParsed = null;
  function parseContCSV() {
    try {
      const parsed = D.parseCSV($('cont-csv').value);
      currentParsed = parsed;
      const numCols = parsed.headers.filter((h) => parsed.columns[h].filter(Number.isFinite).length >= 1);
      $('cont-parse-info').textContent = `已识别 ${parsed.rowCount} 行，${numCols.length} 个含数值列`;
      renderColSelectors(numCols);
      return true;
    } catch (err) {
      $('cont-parse-info').textContent = '解析失败：' + err.message;
      return false;
    }
  }

  function renderColSelectors(numCols) {
    const mode = $('cont-mode').value;
    const box = $('col-selectors');
    const opts = (sel) => numCols.map((h) => `<option value="${esc(h)}" ${h === sel ? 'selected' : ''}>${esc(h)}</option>`).join('');
    const h = numCols;
    if (mode === 'one_sample') {
      box.innerHTML = `<div class="row gap-12 wrap"><div><label class="label" style="margin-top:0;">检验列</label><select id="cs-col" class="input">${opts(h[0])}</select></div><div><label class="label" style="margin-top:0;">参考均值 μ₀</label><input id="cs-mu" class="input" type="number" step="any" value="${h[0] ? D.fmt(S.mean(currentParsed.columns[h[0]]), 1) : 0}"></div></div>`;
    } else if (mode === 'two_indep' || mode === 'paired') {
      box.innerHTML = `<div class="row gap-12 wrap"><div><label class="label" style="margin-top:0;">第 1 组（A 列）</label><select id="cs-a" class="input">${opts(h[0])}</select></div><div><label class="label" style="margin-top:0;">第 2 组（B 列）</label><select id="cs-b" class="input">${opts(h[1] || h[0])}</select></div></div>`;
    } else {
      box.innerHTML = `<label class="label" style="margin-top:0;">参与比较的列（按住 Ctrl/Cmd 多选）</label><select id="cs-multi" class="input" multiple size="${Math.min(5, Math.max(2, h.length))}">${h.map((name, i) => `<option value="${esc(name)}" ${i < 3 || h.length <= 3 ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>`;
    }
  }

  $('cont-mode').addEventListener('change', () => { if (currentParsed) renderColSelectors(currentParsed.headers); });
  $('cont-parse').addEventListener('click', parseContCSV);
  $('cont-csv').addEventListener('change', parseContCSV);
  $('cont-file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => { $('cont-csv').value = String(reader.result); parseContCSV(); };
    reader.readAsText(f, 'utf-8');
  });
  parseContCSV();

  // 计算任意方法辅助
  function runByMethod(methodKey, ctx) {
    const { groups, mode, mu0 } = ctx;
    const g1 = groups[0], g2 = groups[1];
    switch (methodKey) {
      case 'one_t': return S.oneSampleT(g1, mu0);
      case 'ind_t': return S.independentT(g1, g2, true);
      case 'welch_t': return S.independentT(g1, g2, false);
      case 'paired_t': return S.pairedT(g1, g2);
      case 'mw': return S.mannWhitney(g1, g2);
      case 'wilcoxon': return S.wilcoxonSignedRank(g1, g2);
      case 'anova': return S.oneWayAnova(groups);
      case 'welch_anova': return S.welchAnova(groups);
      case 'kw': return S.kruskalWallis(groups);
      default: return S.independentT(g1, g2, false);
    }
  }

  function qqSvg(points, label) {
    if (!points || !points.length) return '';
    const w = 220, h = 190, pad = 32;
    const xs = points.map((p) => p.theoretical), ys = points.map((p) => p.sample);
    const x0 = Math.min(...xs) - 0.2, x1 = Math.max(...xs) + 0.2, y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sx = (x) => pad + ((x - x0) / (x1 - x0 || 1)) * (w - 2 * pad);
    const sy = (y) => h - pad - ((y - y0) / (y1 - y0 || 1)) * (h - 2 * pad);
    const m = S.mean(ys), s = S.sd(ys);
    const lx1 = x0, lx2 = x1, ly1 = m + s * lx1, ly2 = m + s * lx2;
    const dots = points.map((p) => `<circle cx="${sx(p.theoretical).toFixed(1)}" cy="${sy(p.sample).toFixed(1)}" r="2.2" fill="#0f4c81" opacity="0.75"/>`).join('');
    return `<div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:6px;text-align:center;"><div style="font-size:12px;font-weight:600;">${esc(label)}</div><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><line x1="${sx(lx1)}" y1="${sy(ly1)}" x2="${sx(lx2)}" y2="${sy(ly2)}" stroke="#ef4444" stroke-dasharray="4 3" stroke-width="1.3"/>${dots}<text x="${w / 2}" y="${h - 5}" font-size="10" fill="#64748b" text-anchor="middle">理论正态分位数</text></svg></div>`;
  }

  let lastAnalysis = null; // 保存最近一次分析结果供导出

  function runContAnalysis() {
    if (!parseContCSV()) return;
    const mode = $('cont-mode').value;
    const parsed = currentParsed;
    try {
      let groups = [], labels = [], mu0 = 0, dropped = 0;
      if (mode === 'one_sample') {
        const col = $('cs-col').value;
        groups = [S.cleanNums(parsed.columns[col])];
        labels = [col]; mu0 = Number($('cs-mu').value) || 0;
      } else if (mode === 'two_indep') {
        labels = [$('cs-a').value, $('cs-b').value];
        if (labels[0] === labels[1]) throw new Error('两组独立检验请选两列不同的数据（若是你粘贴成一列，请先整理成两列）');
        groups = labels.map((l) => S.cleanNums(parsed.columns[l]));
      } else if (mode === 'paired') {
        labels = [$('cs-a').value, $('cs-b').value];
        if (labels[0] === labels[1]) throw new Error('配对检验需选择两个不同测量列（如前测、后测）');
        const a = parsed.columns[labels[0]], b = parsed.columns[labels[1]];
        const aa = [], bb = [];
        const len = Math.min(a.length, b.length);
        for (let i = 0; i < len; i++) {
          if (Number.isFinite(a[i]) && Number.isFinite(b[i])) { aa.push(a[i]); bb.push(b[i]); } else dropped++;
        }
        if (aa.length < 3) throw new Error('有效配对行数不足 3 对');
        groups = [aa, bb]; dropped = Math.max(a.length, b.length) - aa.length;
      } else {
        const sel = Array.from($('cs-multi').selectedOptions).map((o) => o.value);
        if (sel.length < 3) throw new Error('多组独立比较请至少勾选 3 列（少于 3 组请切换“两组独立”）');
        labels = sel; groups = labels.map((l) => S.cleanNums(parsed.columns[l]));
      }

      // 前提体检
      const normTarget = mode === 'paired' ? [groups[0].map((v, i) => v - groups[1][i])] : groups;
      const normLabels = mode === 'paired' ? ['配对差值 d = A − B'] : labels;
      const norms = normTarget.map((g) => S.normalityCheck(g));
      const allNormOk = norms.every((n) => n.normalPass !== false);
      let levene = null;
      if (mode === 'two_indep' || mode === 'multi_indep') levene = S.leveneTest(groups);
      const equalOk = !levene || levene.pValue >= 0.05;

      // 推荐路径
      const engineRec = E.recommend({
        goal: 'diff', varType: 'continuous',
        design: mode === 'one_sample' ? 'one' : mode === 'two_indep' ? 'two_indep' : mode === 'paired' ? 'two_paired' : 'multi_indep',
        normality: allNormOk ? 'normal' : 'non_normal',
        equalVar: !levene ? 'equal' : equalOk ? 'equal' : 'unequal'
      });
      const primaryKey = engineRec.methodId;
      const conventionalKey = mode === 'one_sample' ? 'one_t' : mode === 'paired' ? 'paired_t' : mode === 'two_indep' ? 'ind_t' : 'anova';

      const primaryRes = runByMethod(primaryKey, { groups, mode, mu0 });
      const convRes = primaryKey !== conventionalKey ? runByMethod(conventionalKey, { groups, mode, mu0 }) : null;

      // 描述统计三线表（参数 vs 非参数格式）
      const nonparam = ['mw', 'wilcoxon', 'kw'].includes(primaryKey);
      const descRows = groups.map((g, i) => {
        const d = S.describe(g);
        const descStr = nonparam
          ? `${D.fmt(d.median, 2)} (${D.fmt(d.q1, 2)}, ${D.fmt(d.q3, 2)})`
          : `${D.fmt(d.mean, 2)} ± ${D.fmt(d.sd, 2)}`;
        return [labels[i], String(d.n), descStr, `${D.fmt(d.min, 1)} ~ ${D.fmt(d.max, 1)}`];
      });

      const effectTxt = Number.isFinite(primaryRes.effectSize) ? `${primaryRes.effectName || '效应量'} = ${D.fmt(primaryRes.effectSize, 3)}` : '';
      const ciTxt = Number.isFinite(primaryRes.ciLow) ? `95%CI [${D.fmt(primaryRes.ciLow, 3)}, ${D.fmt(primaryRes.ciHigh, 3)}]` : '';
      const title1 = '表 1 各组描述统计与主要检验结果';
      // 重新构造干净的三线表行：各组描述 + 统计量行
      const tableRows = [...descRows, ['检验统计量与 P 值', String(primaryRes.n || primaryRes.N || primaryRes.effectiveN || ''), `${statDesc(primaryRes)}`, `P = ${fmtP(primaryRes.pValue)}；${effectTxt} ${ciTxt}`]];
      const cleanThreeHtml = D.buildThreeLineTable(title1, ['组别 / 项目', 'n', nonparam ? 'M（P₂₅，P₇₅）或统计量' : '均数 ± 标准差或统计量', '备注'], tableRows, `方法：${primaryRes.method}。`);

      // 常规 vs 稳健对照表
      let compareHtml = '';
      if (convRes) {
        compareHtml = `<div class="box ${convRes.pValue < 0.05 !== primaryRes.pValue < 0.05 ? 'box-amber' : 'box-green'}">
          <div class="box-title">⚖️ 常规惯例 vs 稳健推荐 · 双口径对照（专为应对导师/审稿人设计）</div>
          <table class="data-table"><thead><tr><th>口径</th><th>方法</th><th>统计量</th><th>P 值</th><th>差异显著（α=0.05）</th></tr></thead><tbody>
          <tr><td>常规习惯做法</td><td>${esc(convRes.method)}</td><td>${statDesc(convRes)}</td><td class="${pClass(convRes.pValue)}">${fmtP(convRes.pValue)}</td><td>${convRes.pValue < 0.05 ? '是' : '否'}</td></tr>
          <tr><td><strong>按前提体检推荐</strong></td><td><strong>${esc(primaryRes.method)}</strong></td><td><strong>${statDesc(primaryRes)}</strong></td><td class="${pClass(primaryRes.pValue)}"><strong>${fmtP(primaryRes.pValue)}</strong></td><td><strong>${primaryRes.pValue < 0.05 ? '是' : '否'}</strong></td></tr>
          </tbody></table>
          <p class="muted-sm" style="margin-bottom:0;">${convRes.pValue < 0.05 !== primaryRes.pValue < 0.05
            ? '⚠️ 注意：两种口径的显著性结论不一致！务必以“稳健推荐”口径为主，并在论文中如实交代前提检验结果（例如“因 Levene 检验提示方差不齐，故采用 Welch t 检验”），不要挑好看的结果报。'
            : '✓ 好消息：两种口径下结论方向一致。若导师倾向常规方法，主报常规口径并把稳健方法作为敏感性分析交代即可。'}</p>
        </div>`;
      }

      // 多组显著时给 Bonferroni 两两参考
      let pairwiseHtml = '';
      if ((mode === 'multi_indep') && primaryRes.pValue < 0.05) {
        const rows = [];
        const m = (groups.length * (groups.length - 1)) / 2;
        for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
          const tRes = levene && levene.pValue < 0.05 ? S.independentT(groups[i], groups[j], false) : S.independentT(groups[i], groups[j], true);
          const pAdj = Math.min(1, tRes.pValue * m);
          rows.push([`${labels[i]} vs ${labels[j]}`, D.fmt(tRes.diff, 3), fmtP(pAdj), pAdj < 0.05 ? '差异有统计学意义' : '差异无统计学意义']);
        }
        pairwiseHtml = `<h4>组间两两比较参考（Bonferroni 校正，比较次数 m = ${m}）</h4><div class="table-wrap"><table class="data-table"><thead><tr><th>比较</th><th>均值差（前者−后者）</th><th>校正后 P</th><th>结论</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</tbody></table></div><p class="muted-sm">注：Bonferroni 为严格保守校正；若采用 Tukey HSD / Games-Howell 可用 SciPy <code>stats.tukey_hsd</code> 交叉复核。</p>`;
      }

      // 方法段落
      const para = E.buildMethodsParagraph({
        methodId: primaryKey, methodName: primaryRes.method,
        pValue: primaryRes.pValue, statText: statDesc(primaryRes),
        mu0, extra: ` 本次主要比较效应量为 ${effectTxt || '见上表'}${ciTxt ? '，' + ciTxt : ''}。`
      });

      // 前提卡片
      const normHtml = norms.map((n, i) => `<tr><td>${esc(normLabels[i])}</td><td>${n.n}</td><td>${n.statistic !== undefined ? D.fmt(n.statistic, 3) : '—'}</td><td class="${n.pValue !== undefined ? pClass(n.pValue) : ''}">${fmtP(n.pValue)}</td><td>${n.pValue === undefined ? n.note : n.normalPass ? '<span class="badge-ok">未拒绝正态（可继续参数法）</span>' : '<span class="badge-bad">偏离正态（建议非参数/稳健法）</span>'}</td></tr>`).join('');
      const qqHtml = norms.map((n, i) => qqSvg(n.qqPoints, normLabels[i])).join('');

      const recTrace = (engineRec.steps || []).map((s) => `<li><strong>${esc(s.rule)}</strong>：${esc(s.conclusion)}</li>`).join('');
      const exclHtml = (engineRec.excluded || []).map((e) => `<li><strong>${esc(e.method)}</strong>：${esc(e.why)}</li>`).join('');
      const reviewHtml = (engineRec.reviewerChecks || []).map((r) => `<li>${esc(r)}</li>`).join('');

      $('cont-results').innerHTML = `
        <div class="card">
          <div class="row wrap gap-8" style="justify-content:space-between;">
            <h3 style="margin:0;">分析结果与审稿人风险预检</h3>
            <div class="row gap-8">
              <button id="btn-copy-table" class="btn btn-sm btn-ghost">复制三线表（粘进 Word）</button>
              <button id="btn-word" class="btn btn-sm btn-primary">导出 Word 三线表与报告 (.doc)</button>
            </div>
          </div>
          <div class="box ${allNormOk && equalOk ? 'box-green' : 'box-amber'}" style="margin-top:12px;">
            <div class="box-title">前提体检结论：正态性 ${allNormOk ? '通过/未拒绝' : '存在偏离'}${levene ? ` · 方差齐性 ${equalOk ? '基本齐（Levene P=' + fmtP(levene.pValue) + '）' : '不齐（Levene P=' + fmtP(levene.pValue) + '）'}` : ''}</div>
            ${dropped ? `<div class="muted-sm">已自动剔除含缺失/非数值的配对行 ${dropped} 行。</div>` : ''}
          </div>
          <h4>前提检验明细</h4>
          <div class="table-wrap"><table class="data-table"><thead><tr><th>对象</th><th>n</th><th>Anderson-Darling A²*</th><th>近似 P</th><th>判读</th></tr></thead><tbody>${normHtml}${levene ? `<tr><td>Levene 方差齐性</td><td>—</td><td>F = ${D.fmt(levene.statistic, 3)}</td><td class="${pClass(levene.pValue)}">${fmtP(levene.pValue)}</td><td>${equalOk ? '方差齐' : '方差不齐'}</td></tr>` : ''}</tbody></table></div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:10px;">${qqHtml}</div>
          <h4>论文三线表预览</h4>
          <div id="three-table-holder">${cleanThreeHtml}</div>
          ${compareHtml}
          ${pairwiseHtml}
          <h4>逻辑推演与避坑提示</h4>
          <div class="box box-blue"><div class="box-title">方法推理链</div><ul>${recTrace}</ul>${exclHtml ? `<div class="box-title" style="margin-top:8px;color:#991b1b;">为什么不选常见替代方法</div><ul>${exclHtml}</ul>` : ''}</div>
          ${reviewHtml ? `<div class="box box-amber"><div class="box-title">审稿风险预检</div><ul>${reviewHtml}</ul></div>` : ''}
          <h4>可直接放进论文的「统计学方法」段落模板</h4>
          <pre class="method-para" id="method-para-text">${esc(para)}</pre>
          <button id="btn-copy-para" class="btn btn-sm btn-ghost">复制这段文字</button>
        </div>
      `;

      const bodyForWord = $('three-table-holder').innerHTML + `<h3>常规与稳健口径对照</h3>${compareHtml.replace(/<button[^>]*>.*?\u003c/button>/g, '')}` + `<h3>统计方法描述模板</h3><p>${esc(para)}</p>`;
      lastAnalysis = { bodyHtml: bodyForWord, title: '溯因推演台_三线表与统计方法报告' };

      $('btn-copy-table').addEventListener('click', async () => {
        const html = $('three-table-holder').innerHTML;
        try {
          if (navigator.clipboard && window.ClipboardItem) {
            await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([$('three-table-holder').innerText], { type: 'text/plain' }) })]);
            alert('已复制三线表！直接到 Word/WPS 里按 Ctrl+V 粘贴即可保留三线表格式。');
          } else throw new Error('fallback');
        } catch (_) {
          const range = document.createRange();
          range.selectNodeContents($('three-table-holder'));
          const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
          document.execCommand('copy'); sel.removeAllRanges();
          alert('已选中并复制表格内容，请到 Word/WPS 中粘贴。');
        }
      });
      $('btn-word').addEventListener('click', () => {
        D.downloadWordDoc(`${lastAnalysis.title}.doc`, lastAnalysis.title, lastAnalysis.bodyHtml);
      });
      $('btn-copy-para').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText($('method-para-text').textContent); alert('已复制「统计学方法」段落模板。'); }
        catch (_) { alert('浏览器未授权自动复制，请手动选中上方文本复制。'); }
      });
    } catch (err) {
      $('cont-results').innerHTML = `<div class="card"><div class="box box-red"><div class="box-title">无法完成计算</div>${esc(err.message)}</div></div>`;
    }
  }
  $('cont-run').addEventListener('click', runContAnalysis);

  /* ---------------- 2B. 卡方与 Fisher ---------------- */
  document.querySelectorAll('[data-cat-demo]').forEach((b) => {
    b.addEventListener('click', () => {
      $('cat-text').value = b.dataset.catDemo === 'small'
        ? '发生,未发生\n暴露组,2,28\n对照组,9,21'
        : '有效,无效\n试验组,38,12\n对照组,24,26';
    });
  });

  $('cat-run').addEventListener('click', () => {
    try {
      const lines = $('cat-text').value.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const colHeaders = lines[0].split(/[,，\s]+/).slice(1);
      const rowLabels = [], table = [];
      for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split(/[,，\s]+/).filter(Boolean);
        rowLabels.push(parts[0]);
        table.push(parts.slice(1).map(Number));
      }
      if (table.length < 2 || table[0].length < 2) throw new Error('至少需要 2×2 的列联表');
      const cs = S.chiSquare(table);
      let fisher = null;
      if (table.length === 2 && table[0].length === 2) fisher = S.fisherExact2x2(table);
      const is2x2Small = fisher && (cs.minExpected < 5 || table.flat().reduce((a, b) => a + b, 0) < 40);
      const useFisher = Boolean(is2x2Small);
      const mainP = useFisher ? fisher.pValue : cs.pValue;
      const total = table.flat().reduce((a, b) => a + b, 0);
      const rowsHtml = table.map((r, i) => {
        const rt = r.reduce((a, b) => a + b, 0);
        return `<tr><td>${esc(rowLabels[i])}</td><td>${r.map((v, j) => `${v}（${D.fmt(100 * v / rt, 1)}%）`).join(' / ')}</td><td>${rt}</td><td>—</td></tr>`;
      }).join('');
      const three = D.buildThreeLineTable('表 各组结局构成比较 n（%）', ['组别', colHeaders.map((c) => esc(c)).join(' / '), '合计', '统计量与 P'], rowsHtml ? table.map((r, i) => {
        const rt = r.reduce((a, b) => a + b, 0);
        return [rowLabels[i], r.map((v) => `${v}`).join(' / '), rt, i === 0 ? `${useFisher ? 'Fisher 精确检验' : 'χ² = ' + D.fmt(cs.statistic, 3)}，P = ${fmtP(mainP)}` : ''];
      }) : [], `Cramér's V = ${D.fmt(cs.effectSize, 3)}，最小期望频数 E_min = ${D.fmt(cs.minExpected, 2)}`);
      $('cat-results').innerHTML = `<div class="card"><h3>检验结果与期望频数判读</h3>
        <div class="box ${useFisher ? 'box-amber' : 'box-green'}"><div class="box-title">推荐口径：${useFisher ? 'Fisher 精确概率检验（期望频数偏小）' : 'Pearson 卡方独立性检验'}</div>
        <p style="margin:0;">${useFisher ? `存在期望频数 E < 5 的格子（最小 E = ${D.fmt(cs.minExpected, 3)}，${cs.cellsBelow5}/${cs.totalCells} 格 <5），普通卡方近似有偏差，应报告双侧 Fisher 精确 P = <strong>${fmtP(fisher.pValue)}</strong>（OR = ${D.fmt(fisher.oddsRatio, 3)}）。` : `所有格子期望频数满足近似条件（最小 E = ${D.fmt(cs.minExpected, 2)}），Pearson χ² = ${D.fmt(cs.statistic, 3)}（df = ${cs.df}），P = <strong class="${pClass(cs.pValue)}">${fmtP(cs.pValue)}</strong>。`}</p></div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>组别</th><th>各类别频数</th><th>组内合计</th><th>备注</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
        <p class="muted-sm">2×2 表未校正卡方 P = ${fmtP(cs.pValue)}${fisher ? `；Fisher 精确双侧 P = ${fmtP(fisher.pValue)}` : ''}。当方法间结论冲突时，优先按期望频数规则选主报告方法，切勿只挑 P&lt;0.05 的那个写。</p>
        <h4>三线表预览</h4>${three}
        <h4>方法段落模板</h4><pre class="method-para">${esc(E.buildMethodsParagraph({ methodId: useFisher ? 'fisher' : 'chi2', pValue: mainP, statText: `χ²(${cs.df}) = ${D.fmt(cs.statistic, 3)}` }))}</pre>
      </div>`;
    } catch (err) {
      $('cat-results').innerHTML = `<div class="card"><div class="box box-red">输入格式有误：${esc(err.message)}</div></div>`;
    }
  });

  /* ---------------- 2C. 相关分析 ---------------- */
  $('corr-demo').addEventListener('click', () => {
    const xs = [], ys = [];
    for (let i = 0; i < 30; i++) { const x = 2 + (i * 1.7) % 13 + Math.sin(i * 3.1) * 1.5; xs.push(Number(x.toFixed(2))); ys.push(Number((5 + 1.8 * x + Math.cos(i * 2.3) * 7).toFixed(2))); }
    $('corr-text').value = '学习时长,测验得分\n' + xs.map((x, i) => `${x},${ys[i]}`).join('\n');
  });
  $('corr-demo').click();
  $('corr-run').addEventListener('click', () => {
    try {
      const p = D.parseCSV($('corr-text').value);
      const h = p.headers.slice(0, 2);
      const pe = S.pearson(p.columns[h[0]], p.columns[h[1]]);
      const sp = S.spearman(p.columns[h[0]], p.columns[h[1]]);
      const three = D.buildThreeLineTable('表 两变量相关分析结果', ['分析方法', '样本量 n', '相关系数', 't / P 值'], [
        ['Pearson 线性相关 r', pe.n, D.fmt(pe.r, 4) + `（95%CI ${D.fmt(pe.ciLow, 3)}~${D.fmt(pe.ciHigh, 3)}）`, `t = ${D.fmt(pe.statistic, 3)}，P ${fmtP(pe.pValue)}`],
        ['Spearman 等级相关 ρ', sp.n, D.fmt(sp.rho, 4), `t = ${D.fmt(sp.statistic, 3)}，P ${fmtP(sp.pValue)}`]
      ], '');
      $('corr-results').innerHTML = `<div class="card"><h3>相关分析结果</h3><div class="box box-blue">Pearson r = <strong>${D.fmt(pe.r, 4)}</strong>（P ${fmtP(pe.pValue)}）；Spearman ρ = <strong>${D.fmt(sp.rho, 4)}</strong>（P ${fmtP(sp.pValue)}）。r² = ${D.fmt(pe.r * pe.r, 3)}，即两变量线性共同变异解释约 ${D.fmt(100 * pe.r * pe.r, 1)}%。</div>${three}<p class="muted-sm">注：相关显著不等于因果关系；如关系非线性或存在强离群点，以散点图和 Spearman 结果交叉验证。</p></div>`;
    } catch (err) { $('corr-results').innerHTML = `<div class="card">解析失败：${esc(err.message)}</div>`; }
  });

  /* ---------------- 3. 样本量与功效 ---------------- */
  function renderPowerInputs() {
    const mode = $('power-mode').value;
    const box = $('power-dynamic');
    if (mode === 'two_t') {
      box.innerHTML = `<div class="grid-3 mt-12"><div><label class="label">效应量 Cohen's d（或下方自动算）</label><input id="pw-d" class="input" type="number" step="0.05" value="0.5"></div><div><label class="label">均值差 Δ（可选）</label><input id="pw-m1" class="input" type="number" step="0.1" placeholder="如 5.0"></div><div><label class="label">合并标准差 S（可选）</label><input id="pw-s" class="input" type="number" step="0.1" placeholder="如 10.0"></div></div>
      <button id="pw-auto-d" class="btn btn-sm btn-ghost mt-12">用 Δ / 合并标准差 自动填 d</button>`;
      $('pw-auto-d').addEventListener('click', () => {
        const m = Number($('pw-m1').value), s = Number($('pw-s').value);
        if (s > 0) $('pw-d').value = Math.abs(m / s).toFixed(4); else alert('请填入非零的合并标准差 S');
      });
    } else if (mode === 'one_t') {
      box.innerHTML = `<div class="mt-12"><label class="label">效应量 Cohen's d（= 平均差值 / 差值的标准差）</label><input id="pw-d" class="input" type="number" step="0.05" value="0.4"></div>`;
    } else if (mode === 'two_p') {
      box.innerHTML = `<div class="grid-2 mt-12"><div><label class="label">对照组预期率 p₁</label><input id="pw-p1" class="input" type="number" step="0.05" value="0.4"></div><div><label class="label">试验组预期率 p₂</label><input id="pw-p2" class="input" type="number" step="0.05" value="0.6"></div></div>`;
    } else {
      box.innerHTML = `<div class="grid-2 mt-12"><div><label class="label">组数 k（≥2）</label><input id="pw-k" class="input" type="number" step="1" value="3" min="2"></div><div><label class="label">效应量 Cohen's f（小 0.1 中 0.25 大 0.4）</label><input id="pw-f" class="input" type="number" step="0.01" value="0.25"></div></div>`;
    }
  }
  $('power-mode').addEventListener('change', () => { renderPowerInputs(); runPower(); });
  renderPowerInputs();

  function runPower() {
    const mode = $('power-mode').value;
    const alpha = Number($('power-alpha').value) || 0.05;
    const target = Math.min(0.999, Math.max(0.05, Number($('power-target').value) || 0.8));
    const dropout = Math.min(0.9, Math.max(0, (Number($('power-dropout').value) || 0) / 100));
    const twoSided = $('power-sided').value !== '1';
    let html = '';
    if (mode === 'two_t') {
      const d = Math.abs(Number($('pw-d').value));
      const r = P.findMinSample((n) => P.twoSampleTPower(n, n, d, alpha, twoSided), target, 3, 100000);
      const nAdj = Math.ceil(r.n / (1 - dropout));
      const powerAtAdj = P.twoSampleTPower(nAdj, nAdj, d, alpha, twoSided);
      html = `<div class="card"><h3>样本量估算结果</h3><div class="method-banner"><div class="tag">两独立样本 t 检验 · Cohen's d = ${d}</div><div class="name">每组最少需要 ${r.n} 例（共 ${2 * r.n} 例）</div><div class="sum">考虑 ${(dropout * 100).toFixed(0)}% 脱落率后，建议每组招募 ${nAdj} 例（总计 ${2 * nAdj} 例）</div></div>
        <div class="box box-blue">按基础每组 n=${r.n} 计算，实际精确检验功效 = <strong>${(r.power * 100).toFixed(2)}%</strong>；若按放大后每组 n=${nAdj} 招募且无人脱落，功效 = <strong>${(powerAtAdj * 100).toFixed(2)}%</strong>。</div>
        <h4>这是什么原理？（大白话）</h4><p class="muted">效应量 d = 两组真实均值差 ÷ 标准差。样本量 n 越大，两组均值差估得越准，就越不容易把“真有差别”漏掉（把功效维持在 ${(target * 100).toFixed(0)}%）。脱落率放大用的是 n<sub>招募</sub> = ⌈n<sub>基础</sub> ÷ (1 − 脱落率)⌉，而不是直接乘（1+脱落率），保证扣掉脱落后剩下的有效样本依然够数。</p></div>`;
    } else if (mode === 'one_t') {
      const d = Math.abs(Number($('pw-d').value));
      const r = P.findMinSample((n) => P.oneSampleTPower(n, d, alpha, twoSided), target, 3, 100000);
      const nAdj = Math.ceil(r.n / (1 - dropout));
      html = `<div class="card"><h3>样本量估算结果</h3><div class="method-banner"><div class="tag">单样本 / 配对 t 检验 · Cohen's d = ${d}</div><div class="name">最少需要 ${r.n} 个有效样本（配对即 ${r.n} 对）</div><div class="sum">考虑 ${(dropout * 100).toFixed(0)}% 脱落/剔除后，建议招募 ${nAdj} 例（对）</div></div>
        <div class="box box-blue">n=${r.n} 时精确非中心 t 分布功效 = <strong>${(r.power * 100).toFixed(2)}%</strong>。注意：配对设计的 d 是“差值的均值 ÷ 差值的标准差”，不是原始前后两组的标准差！</div></div>`;
    } else if (mode === 'two_p') {
      const p1 = Number($('pw-p1').value), p2 = Number($('pw-p2').value);
      if (!(p1 > 0 && p1 < 1 && p2 > 0 && p2 < 1)) { $('power-results').innerHTML = '<div class="card box box-red">p₁ 与 p₂ 必须在 0 和 1 之间</div>'; return; }
      const h = 2 * Math.asin(Math.sqrt(p2)) - 2 * Math.asin(Math.sqrt(p1));
      const za = S.normInv(1 - alpha / (twoSided ? 2 : 1)), zb = S.normInv(target);
      const nCont = (2 * Math.pow(za + zb, 2)) / (h * h);
      const nBase = Math.ceil(nCont);
      const nAdj = Math.ceil(nBase / (1 - dropout));
      const powerAtBase = P.twoProportionPower(nBase, nBase, p1, p2, alpha, twoSided);
      html = `<div class="card"><h3>样本量估算结果</h3><div class="method-banner"><div class="tag">两独立率比较 · p₁=${p1} vs p₂=${p2}</div><div class="name">每组约需 ${nBase} 例（共 ${2 * nBase} 例）</div><div class="sum">考虑 ${(dropout * 100).toFixed(0)}% 脱落后，每组建议招募 ${nAdj} 例</div></div>
        <div class="box box-blue">Cohen's h = 2arcsin(√p₂) − 2arcsin(√p₁) = ${D.fmt(h, 4)}，连续公式解 n = ${D.fmt(nCont, 2)} 向上取整为 ${nBase}；在非合并正态近似下 n=${nBase} 的功效约为 ${(powerAtBase * 100).toFixed(2)}%。注：极接近 0 或 1 的率或极小样本建议用精确二项检验复核。</div></div>`;
    } else {
      const k = Math.max(2, Math.round(Number($('pw-k').value) || 3));
      const f = Number($('pw-f').value);
      const r = P.findMinSample((n) => P.anovaPower(n, k, f, alpha), target, 3, 50000);
      const nAdj = Math.ceil(r.n / (1 - dropout));
      html = `<div class="card"><h3>样本量估算结果</h3><div class="method-banner"><div class="tag">单因素方差分析 · k=${k} 组 · Cohen's f = ${f}</div><div class="name">每组最少需要 ${r.n} 例（总计 ${k * r.n} 例）</div><div class="sum">考虑 ${(dropout * 100).toFixed(0)}% 脱落后，每组建议招募 ${nAdj} 例（总计 ${k * nAdj} 例）</div></div>
        <div class="box box-blue">采用非中心 F 分布精确功效计算，λ = f²·N（N 为总样本量）。n<sub>每组</sub>=${r.n} 时精确功效 = <strong>${(r.power * 100).toFixed(2)}%</strong>。</div></div>`;
    }
    $('power-results').innerHTML = html;
  }
  $('power-run').addEventListener('click', runPower);
  runPower();
})();
