/**
 * 溯因推演台 - 本地数据解析与三线表/报告导出模块
 * 不连接任何服务器，CSV 解析、三线表排版与文档下载全在用户电脑本地完成。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SuyinData = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 支持引号与逗号的 CSV 解析器
  function parseCSV(text) {
    const rows = [];
    let row = [], field = '', inQuotes = false;
    const s = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inQuotes) {
        if (ch === '"') {
          if (s[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
        } else field += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',' || ch === '\t' || ch === '，') { row.push(field.trim()); field = ''; }
        else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && s[i + 1] === '\n') i++;
          row.push(field.trim());
          if (row.some((c) => c !== '')) rows.push(row);
          row = []; field = '';
        } else field += ch;
      }
    }
    row.push(field.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    if (!rows.length) return { headers: [], columns: {}, rowCount: 0 };
    const headers = rows[0].map((h, idx) => h || `列${idx + 1}`);
    const columns = {};
    headers.forEach((h) => { columns[h] = []; });
    for (let r = 1; r < rows.length; r++) {
      headers.forEach((h, idx) => {
        const raw = rows[r][idx] ?? '';
        const num = raw === '' ? NaN : Number(raw);
        columns[h].push(Number.isFinite(num) ? num : NaN);
      });
    }
    return { headers, columns, rowCount: rows.length - 1 };
  }

  function escapeXml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmt(v, digits = 3) {
    if (v === undefined || v === null || !Number.isFinite(v)) return '—';
    if (v !== 0 && Math.abs(v) < Math.pow(10, -digits - 1)) return v.toExponential(2);
    return Number(v).toFixed(digits);
  }
  function fmtP(p) {
    if (!Number.isFinite(p)) return '—';
    return p < 0.001 ? '< 0.001' : p.toFixed(3);
  }

  // 生成标准三线表 HTML（顶线 1.5pt、栏目线 0.75pt、底线 1.5pt，无竖线）
  function buildThreeLineTable(title, headers, rows, footnote = '') {
    const th = headers.map((h) => `<th style="border-bottom:0.75pt solid #000;padding:6px 10px;text-align:center;font-weight:600;">${escapeXml(h)}</th>`).join('');
    const trs = rows.map((r) => '<tr>' + r.map((c) => `<td style="padding:6px 10px;text-align:center;">${escapeXml(c)}</td>`).join('') + '</tr>').join('');
    return `<div class="three-line-wrap" style="overflow-x:auto;">
      <div style="text-align:center;font-weight:700;margin:8px 0 4px 0;">${escapeXml(title)}</div>
      <table class="three-line-table" style="width:100%;border-collapse:collapse;border-top:1.5pt solid #000;border-bottom:1.5pt solid #000;font-size:14px;">
        <thead><tr>${th}</tr></thead>
        <tbody>${trs}</tbody>
      </table>
      ${footnote ? `<div style="font-size:12px;color:#555;margin-top:4px;">注：${escapeXml(footnote)}</div>` : ''}
    </div>`;
  }

  // 导出为 Microsoft Word / WPS 可直接打开的 .doc 文件（含三线表边框与中文编码声明）
  function downloadWordDoc(filename, title, bodyHtml) {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${escapeXml(title)}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>
@page { size: A4; margin: 2.5cm 2.2cm; }
body { font-family: "SimSun", "宋体", serif; font-size: 12pt; line-height: 1.6; color: #000; }
h1, h2 { font-family: "SimHei", "黑体", sans-serif; }
table { border-collapse: collapse; width: 100%; }
p { text-align: justify; text-indent: 2em; }
</style></head><body><h2>${escapeXml(title)}</h2>${bodyHtml}</body></html>`;
    downloadBlob(filename, '\ufeff' + html, 'application/msword;charset=utf-8');
  }

  function downloadBlob(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
  }

  // 内置演示数据集（确定生成，方便用户一键体验不同分支）
  function seededNormal(n, m, s, seed) {
    let state = seed;
    const rand = () => { state = (state * 1664525 + 1013904223) >>> 0; return (state + 0.5) / 4294967296; };
    const arr = [];
    for (let i = 0; i < n; i++) {
      const u1 = Math.max(1e-12, rand()), u2 = rand();
      arr.push(Number((m + s * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)).toFixed(2)));
    }
    return arr;
  }

  function getSampleDatasets() {
    const g1 = seededNormal(24, 62.5, 5.2, 101);
    const g2 = seededNormal(26, 66.8, 5.6, 202);
    const w1 = seededNormal(22, 42.0, 3.0, 303);
    const w2 = seededNormal(30, 46.5, 9.5, 404);
    const pre = seededNormal(25, 138, 9, 505);
    const post = pre.map((v, i) => Number((v - 7.2 + Math.sin(i * 1.7) * 3.8).toFixed(2)));
    const skewA = seededNormal(28, 10, 2, 606).map((v) => Math.max(1, Number(Math.exp((v - 10) / 2.5).toFixed(2))));
    const skewB = seededNormal(30, 10, 2, 707).map((v) => Math.max(1, Number(Math.exp((v - 10) / 2.5 + 0.35).toFixed(2))));
    const a1 = seededNormal(20, 21, 3, 808), a2 = seededNormal(22, 24, 3.5, 909), a3 = seededNormal(21, 26, 3, 111);
    const toCSV2 = (g1n, c1, g2n, c2) => {
      const lines = [`${g1n},${g2n}`, ...Array.from({ length: Math.max(c1.length, c2.length) }, (_, i) => `${c1[i] ?? ''},${c2[i] ?? ''}`)];
      return lines.join('\n');
    };
    return [
      { id: 'two_equal', label: '示例1：两组独立、正态、方差齐（适合独立 t 检验）', mode: 'two_indep', csv: toCSV2('对照组', g1, '干预组', g2) },
      { id: 'two_unequal', label: '示例2：两组独立、方差不齐（Welch 校正 + 稳健性对照）', mode: 'two_indep', csv: toCSV2('常规方案', w1, '新方案', w2) },
      { id: 'paired_bp', label: '示例3：同一批患者前后测血压（配对设计）', mode: 'paired', csv: toCSV2('治疗前', pre, '治疗后', post) },
      { id: 'two_skew', label: '示例4：两组偏态非正态指标（秩和检验分支）', mode: 'two_indep', csv: toCSV2('A组', skewA, 'B组', skewB) }
    ];
  }

  return { parseCSV, fmt, fmtP, buildThreeLineTable, downloadWordDoc, downloadBlob, getSampleDatasets };
});
