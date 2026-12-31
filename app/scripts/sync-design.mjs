// 从设计稿目录（design-hex-archive）复制页面到 app/renderer。
// 设计稿里的页面用 <c-app-shell> 引用公共外壳 components/app-shell.html，
// DSH 预览时会把它展开；这里按同样的方式展开，让桌面程序显示的页面和 DSH 里看到的一致。
// 只读取设计稿目录，不修改它。
// 不删除 renderer 目录：项目文件夹的权限禁止删除其中的子文件，直接覆盖写入即可。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const designDir = path.resolve(process.argv[2] || path.join(appDir, '..', 'design-hex-archive'));
const outDir = path.join(appDir, 'renderer');

const pages = ['data-network.html', 'hero-detail.html', 'augment-detail.html', 'appearance.html', 'guides.html', 'guide-detail.html'];
const files = ['app.css', 'tokens.css', 'app.js', 'details.js', 'data.js', 'icons.js', 'icons.svg'];

if (!fs.existsSync(path.join(designDir, 'data-network.html'))) {
  console.error('找不到设计稿目录：' + designDir);
  process.exit(1);
}

function expandShell(html, shellSource, pageName) {
  const styleMatch = shellSource.match(/<style>[\s\S]*?<\/style>/);
  const shellStyle = styleMatch ? styleMatch[0] : '';
  const shellBody = styleMatch ? shellSource.slice(0, styleMatch.index) : shellSource;
  const re = /<c-app-shell([^>]*)>([\s\S]*?)<\/c-app-shell>/;
  const m = html.match(re);
  if (!m) throw new Error(pageName + ' 里没有找到 <c-app-shell>');
  const attrs = {};
  for (const a of m[1].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
  let expanded = shellBody.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, key) => attrs[key] ?? '');
  expanded = expanded.replace('<slot></slot>', m[2].trim());
  let out = html.replace(re, expanded.trim());
  out = out.replace('</body>', shellStyle + '\n\n</body>');
  return out;
}

fs.mkdirSync(outDir, { recursive: true });

const shellSource = fs.readFileSync(path.join(designDir, 'components', 'app-shell.html'), 'utf8');
for (const page of pages) {
  const src = path.join(designDir, page);
  if (!fs.existsSync(src)) {
    console.error('设计稿里没有这个页面：' + page);
    process.exit(1);
  }
  const html = fs.readFileSync(src, 'utf8');
  fs.writeFileSync(path.join(outDir, page), expandShell(html, shellSource, page));
}
for (const f of files) fs.copyFileSync(path.join(designDir, f), path.join(outDir, f));
fs.cpSync(path.join(designDir, 'assets'), path.join(outDir, 'assets'), { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'components'), { recursive: true });
fs.writeFileSync(path.join(outDir, 'components', 'app-shell.html'), shellSource);

const manifest = {
  source: designDir,
  syncedAt: new Date().toISOString(),
  pages,
  files: files.concat(['assets/', 'components/app-shell.html']),
};
fs.writeFileSync(path.join(outDir, 'sync-info.json'), JSON.stringify(manifest, null, 2));
console.log('已从 ' + designDir + ' 复制并展开页面到 ' + outDir);
console.log('已同步页面：' + pages.join('、'));