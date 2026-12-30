// 静态站点自检：检查所有 HTML 内联 JS 语法与本地相对链接是否死链（纯 Node，无需浏览器）
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const htmls = ['index.html', ...fs.readdirSync(path.join(root, 'pages')).filter((f) => f.endsWith('.html')).map((f) => 'pages/' + f)];
let errors = 0;
for (const h of htmls) {
  const full = path.join(root, h);
  const s = fs.readFileSync(full, 'utf8');
  const scripts = [...s.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)];
  scripts.forEach((m, i) => {
    try { new Function(m[1]); } catch (e) { errors++; console.error('JS SYNTAX ERROR in', h, 'script#' + i, ':', e.message); }
  });
  const refs = [...s.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('http') && !u.startsWith('#') && !u.startsWith('data:'));
  for (const r of refs) {
    const p = path.resolve(path.dirname(full), r.split('#')[0]);
    if (!fs.existsSync(p)) { errors++; console.error('BROKEN LOCAL LINK in', h, '->', r); }
  }
}
for (const f of ['stats.js', 'power.js', 'engine.js', 'dataio.js', 'app.js']) {
  try { new Function(fs.readFileSync(path.join(root, 'src', f), 'utf8')); } catch (e) { errors++; console.error('SRC SYNTAX ERR', f, e.message); }
}
console.log(`Checked ${htmls.length} HTML pages and 5 src scripts: errors=${errors}`);
process.exit(errors ? 1 : 0);
