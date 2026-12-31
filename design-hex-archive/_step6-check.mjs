import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createBrowser } from 'file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/dsh-design-studio/lib/browser.js';

const root = path.resolve('D:/Code/Projects/hextech-aram-assistant/design-hex-archive');
const previews = path.join(root, 'previews');
const shell = fs.readFileSync(path.join(root, 'components/app-shell.html'), 'utf8');
const source = fs.readFileSync(path.join(root, 'data-network.html'), 'utf8');
const verifyFile = '_verify-step6-data-network.html';
fs.writeFileSync(path.join(root, verifyFile), source.replace(
  /<c-app-shell active="([^"]+)">([\s\S]*?)<\/c-app-shell>/,
  (_, active, inner) => shell.replace('{{active}}', active).replace('<slot></slot>', inner)
));
const url = pathToFileURL(path.join(root, verifyFile)).href;
const browser = createBrowser();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, pass, detail) {
  results.push({ name, pass: Boolean(pass), detail: detail ?? null });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' ' + JSON.stringify(detail)}`);
}
async function waitReady(page) {
  for (let i = 0; i < 80; i++) {
    if (await page.eval(`document.readyState === 'complete' && document.querySelectorAll('#dataPage .select-wrap.is-enhanced').length === 4 && document.querySelectorAll('#augRows .aug-row').length > 0`)) {
      await page.eval('document.fonts.ready.then(function () { return true; })');
      return;
    }
    await sleep(100);
  }
  throw new Error('page did not initialise');
}
async function tab(page, id) {
  await page.eval(`document.getElementById(${JSON.stringify(id)}).click()`);
  await sleep(170);
}
async function openMenu(page, id) {
  await page.eval(`document.getElementById(${JSON.stringify(id)}).click()`);
  await sleep(220);
}
async function closeMenu(page, id) {
  await page.eval(`(() => { const t = document.getElementById(${JSON.stringify(id)}); if (t.closest('.select-wrap').classList.contains('is-open')) t.click(); })()`);
  await sleep(70);
}
async function shot(page, name) {
  fs.writeFileSync(path.join(previews, name), await page.shot({ format: 'png' }));
  console.log('SHOT', name);
}
async function setTheme(page, theme) {
  await page.eval(`(() => {
    const saved = JSON.parse(localStorage.getItem('hexArchive.appearance.v2') || '{}');
    saved.theme = ${JSON.stringify(theme)};
    saved.accent = saved.accent || '#3B6FE8';
    saved.wallpaper = saved.wallpaper || '';
    saved.opacity = saved.opacity == null ? 70 : saved.opacity;
    saved.material = saved.material || 'normal';
    localStorage.setItem('hexArchive.appearance.v2', JSON.stringify(saved));
    setTimeout(function () { location.reload(); }, 0);
  })()`);
  await sleep(900);
  await waitReady(page);
  await sleep(200);
}
async function captureStates(page, theme) {
  await tab(page, 'tab-heroes');
  await shot(page, `final-${theme}-hero-closed.png`);
  await openMenu(page, 'heroRole-trigger'); await shot(page, `final-${theme}-hero-role-open.png`); await closeMenu(page, 'heroRole-trigger');
  await openMenu(page, 'heroSort-trigger'); await shot(page, `final-${theme}-hero-sort-open.png`); await closeMenu(page, 'heroSort-trigger');
  await tab(page, 'tab-augments');
  await shot(page, `final-${theme}-aug-closed.png`);
  await openMenu(page, 'augLevel-trigger'); await shot(page, `final-${theme}-aug-level-open.png`); await closeMenu(page, 'augLevel-trigger');
  await openMenu(page, 'augSort-trigger'); await shot(page, `final-${theme}-aug-sort-open.png`); await closeMenu(page, 'augSort-trigger');
}

const inspect = `(() => {
  const round = function (n) { return Math.round(n * 100) / 100; };
  const rr = function (el) { return el.getBoundingClientRect(); };
  const rng = document.createRange();
  function textRects(el) { rng.selectNodeContents(el); return Array.from(rng.getClientRects()).filter(function (x) { return x.width > 0.3; }); }
  const panel = document.querySelector('#panel-augments');
  const head = panel.querySelector('.table-head.aug-grid');
  const rows = Array.from(panel.querySelectorAll('#augRows .aug-row'));
  const first = rows[0];
  const tracks = getComputedStyle(first).gridTemplateColumns.trim().split(/\\s+/).map(parseFloat);
  const headerTracks = getComputedStyle(head).gridTemplateColumns.trim().split(/\\s+/).map(parseFloat);
  const values = rows.map(function (row) {
    const pick = row.querySelector('.num-cell.r.col-pick');
    const textRight = Math.max.apply(null, textRects(pick).map(function (x) { return x.right; }));
    const arrow = rr(row.querySelector('.row-arrow'));
    return { valueRight: round(textRight), arrowLeft: round(arrow.left), gap: round(arrow.left - textRight) };
  });
  const headPick = Math.max.apply(null, textRects(head.querySelector('span:nth-child(6)')).map(function (x) { return x.right; }));
  const icons = rows.map(function (r) { return rr(r.querySelector('.aug-cell .aug-tile')); });
  const names = rows.map(function (r) { return r.querySelector('.aug-cell .aug-name'); });
  const clipped = names.filter(function (el) { return el.scrollWidth > el.clientWidth + 1; }).map(function (el) { return el.textContent.trim().slice(0, 30); });
  return {
    tracks: tracks.map(round), headerTracks: headerTracks.map(round), gap: round(parseFloat(getComputedStyle(first).columnGap)),
    rowRightPadding: round(parseFloat(getComputedStyle(first).paddingRight)),
    headRightPadding: round(parseFloat(getComputedStyle(head).paddingRight)),
    rowWidth: round(rr(first).width),
    lastColRight: round(values[0].valueRight),
    arrowLeft: values[0].arrowLeft,
    arrowGap: { min: round(Math.min.apply(null, values.map(function (x) { return x.gap; }))), max: round(Math.max.apply(null, values.map(function (x) { return x.gap; }))) },
    arrowWidth: round(rr(first.querySelector('.row-arrow')).width),
    iconLefts: Array.from(new Set(icons.map(function (x) { return round(x.left); }))),
    iconWidths: Array.from(new Set(icons.map(function (x) { return round(x.width); }))),
    nameLefts: Array.from(new Set(names.map(function (el) { return round(rr(el).left); }))),
    headerPickRight: round(headPick),
    clipped: clipped, rows: rows.length,
    rowHeights: Array.from(new Set(rows.map(function (r) { return round(rr(r).height); }))),
    scrollWidth: document.documentElement.scrollWidth, viewport: innerWidth
  };
})()`;

try {
  await browser.withPage({ url, w: 1280, h: 800 }, async (page) => {
    await sleep(350);
    await waitReady(page);
    await sleep(180);
    await captureStates(page, 'light');
    await tab(page, 'tab-augments');
    const m = await page.eval(inspect);
    console.log('AUG ARROW INSPECT', JSON.stringify(m, null, 2));
    const expected = [62.37, 311.87, 103.96, 155.93, 155.93, 155.93];
    check('augment columns keep the dedicated weights after reserving the arrow gutter', m.tracks.every(function (v, i) { return Math.abs(v - expected[i]) < 0.5; }), m.tracks);
    check('header and data rows share the arrow gutter and tracks', m.rowRightPadding === 48 && m.headRightPadding === 48 && m.gap === 8 && m.headerTracks.every(function (v, i) { return Math.abs(v - m.tracks[i]) < 0.05; }), { row: m.rowRightPadding, head: m.headRightPadding, gap: m.gap });
    check('登场率 text right edge aligns with its header', Math.abs(m.lastColRight - m.headerPickRight) <= 0.05, { value: m.lastColRight, header: m.headerPickRight });
    check('登场率 keeps a clear 25px gap from the row arrow', m.arrowGap.min >= 24 && m.arrowGap.max <= 26, m.arrowGap);
    check('arrow remains 15px and is separate from data', m.arrowWidth === 15, m.arrowWidth);
    check('augment icons stay 28px on one anchor', m.iconWidths.join() === '28' && m.iconWidths.length === 1 && m.iconLefts.length === 1, { widths: m.iconWidths, lefts: m.iconLefts });
    check('augment names stay on one left anchor', m.nameLefts.length === 1, m.nameLefts);
    check('names remain clipped-free and rows at 52px', m.clipped.length === 0 && m.rowHeights.join() === '52' && m.rows === 240, { clipped: m.clipped, heights: m.rowHeights, rows: m.rows });
    check('no horizontal overflow', m.scrollWidth <= m.viewport + 1, { scroll: m.scrollWidth, viewport: m.viewport });

    await openMenu(page, 'augLevel-trigger');
    await page.eval(`document.querySelector('#augLevel-menu [data-value="gold"]').click()`);
    await sleep(160);
    const gold = await page.eval(`(() => {
      const rows = Array.from(document.querySelectorAll('#augRows .aug-row'));
      const expected = HEX_DATA.augments.filter(a => a.level === 'gold').length;
      const row = rows[0]; const rg = document.createRange(); rg.selectNodeContents(row.querySelector('.num-cell.r.col-pick'));
      const right = Math.max(...[...rg.getClientRects()].filter(x => x.width > .3).map(x => x.right));
      const arrow = row.querySelector('.row-arrow').getBoundingClientRect();
      return { rows: rows.length, expected, allGold: rows.every(r => r.querySelector('.quality').textContent === '黄金'), arrowGap: Math.round((arrow.left - right) * 100) / 100, tracks: getComputedStyle(row).gridTemplateColumns.split(' ').map(parseFloat) };
    })()`);
    check('quality filter remains functional after gutter change', gold.rows === gold.expected && gold.allGold, gold);
    check('filtered rows keep the same 25px arrow spacing', Math.abs(gold.arrowGap - m.arrowGap.min) <= 0.05, gold.arrowGap);

    await setTheme(page, 'dark');
    await captureStates(page, 'dark');
    await tab(page, 'tab-augments');
    const dark = await page.eval(inspect);
    check('dark theme keeps the same arrow gap and widths', dark.tracks.every(function (v, i) { return Math.abs(v - expected[i]) < 0.5; }) && dark.arrowGap.min >= 24 && dark.arrowGap.max <= 26 && dark.clipped.length === 0, { tracks: dark.tracks, gap: dark.arrowGap, clipped: dark.clipped });
    const darkState = await page.eval(`({theme:document.documentElement.dataset.theme,bg:getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim(),surface:getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim()})`);
    check('dark theme tokens are intact', darkState.theme === 'dark' && darkState.bg === '#111214' && darkState.surface === '#1B1D21', darkState);
  });
} finally {
  await browser.destroy();
  try { fs.unlinkSync(path.join(root, verifyFile)); } catch (e) { /* noop */ }
}
const failed = results.filter((r) => !r.pass);
console.log(`\nRESULT ${results.length - failed.length}/${results.length} passed`);
if (failed.length) { console.log('FAILED', JSON.stringify(failed, null, 2)); process.exitCode = 1; }
