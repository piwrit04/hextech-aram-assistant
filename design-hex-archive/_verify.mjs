import fs from 'node:fs';
import { createBrowser } from 'file:///C:/Users/Administrator/.dsh/profiles/desktop/node_modules/dsh-design-studio/lib/browser.js';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve('D:/Code/Projects/hextech-aram-assistant/design-hex-archive');
const shell=fs.readFileSync(path.join(root,'components/app-shell.html'),'utf8');
for(const name of ['data-network','hero-detail','augment-detail','appearance']){
  let html=fs.readFileSync(path.join(root,name+'.html'),'utf8');
  html=html.replace(/<c-app-shell active="([^"]+)">([\s\S]*?)<\/c-app-shell>/, (_,active,inner)=>shell.replace('{{active}}',active).replace('<slot></slot>',inner));
  fs.writeFileSync(path.join(root,'_verify-'+name+'.html'),html);
}
const browser = createBrowser();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const inspectIcons = `[...document.querySelectorAll('svg.icon')].map(s=>{const b=s.querySelector('use').getBBox();return {href:s.querySelector('use').getAttribute('href'),w:s.getBoundingClientRect().width,h:s.getBoundingClientRect().height,bboxW:b.width,bboxH:b.height};})`;
try {
  await browser.withPage({url:pathToFileURL(path.join(root,'_verify-appearance.html')).href,w:1280,h:800}, async (page) => {
    await sleep(500);
    const appearance = await page.eval(`({
      icons: ${inspectIcons},
      checked: [...document.querySelectorAll('[role=radio][aria-checked=true]')].map(x=>x.innerText.trim()),
      sprite: !!document.getElementById('local-icon-sprite'),
      darkText: getComputedStyle(document.documentElement).getPropertyValue('--color-bg')
    })`);
    console.log('APPEARANCE light', JSON.stringify(appearance,null,2));
    await page.eval(`document.querySelector('[data-theme-choice="dark"]').click()`);
    await sleep(300);
    const dark = await page.eval(`({theme:document.documentElement.dataset.theme,checked:[...document.querySelectorAll('[role=radio][aria-checked=true]')].map(x=>x.innerText.trim()),stored:JSON.parse(localStorage.getItem('hexArchive.appearance.v2')).theme,iconColor:getComputedStyle(document.querySelector('[data-theme-choice="dark"]')).color})`);
    console.log('APPEARANCE dark', JSON.stringify(dark,null,2));
    await page.eval(`document.querySelector('[data-accent-choice="#E5488A"]').click()`);
    await page.eval(`document.querySelector('[data-material-choice="frosted"]').click()`);
    await sleep(250);
    const custom=await page.eval(`({theme:document.documentElement.dataset.theme,accent:getComputedStyle(document.documentElement).getPropertyValue('--accent-ui'),material:document.querySelector('.app-shell').dataset.material,checked:[...document.querySelectorAll('[role=radio][aria-checked=true]')].map(x=>x.innerText.trim())})`);
    console.log('APPEARANCE custom', JSON.stringify(custom,null,2));
    await page.eval(`document.querySelector('#resetSettings').click()`);
    await sleep(200);
  });
  await browser.withPage({url:pathToFileURL(path.join(root,'_verify-hero-detail.html')).href,w:1280,h:800}, async (page) => {
    await sleep(700);
    const initial = await page.eval(`({title:document.title,heading:document.querySelector('#heroHeader h1')?.textContent,stats:document.querySelector('#heroHeader .hero-stats')?.innerText,tab:document.querySelector('.detail-tab[aria-selected=true]')?.innerText,pairRows:document.querySelectorAll('#heroPairs .pair-row').length,count:document.getElementById('heroPairCount')?.innerText,firstPair:document.querySelector('#heroPairs .pair-row')?.innerText,options:[...document.querySelectorAll('#heroPairQuality option')].map(x=>x.textContent),buildHidden:document.getElementById('heroBuildCard').hidden})`);
    console.log('HERO initial', JSON.stringify(initial,null,2));
    await page.eval(`(() => {const s=document.getElementById('heroPairQuality');s.value='silver';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(200);
    const filtered=await page.eval(`({count:document.getElementById('heroPairCount').innerText,rows:document.querySelectorAll('#heroPairs .pair-row').length,first:document.querySelector('#heroPairs .pair-row')?.innerText,restRows:document.querySelectorAll('#heroPairs .pair-row').length})`);
    console.log('HERO silver', JSON.stringify(filtered,null,2));
    await page.eval(`document.getElementById('heroBuildTab').click()`);
    await sleep(250);
    const build=await page.eval(`({hidden:document.getElementById('heroBuildCard').hidden,selected:document.querySelector('.detail-tab[aria-selected=true]')?.innerText,sections:[...document.querySelectorAll('#heroBuildCard h2,#heroBuildCard h3')].map(x=>x.textContent),coreRows:[...document.querySelectorAll('#heroBuildCard section .build-block .equipment-row')].slice(0,3).map(x=>x.innerText),skill:[...document.querySelectorAll('.skill-plan')].slice(0,1).map(x=>x.innerText),spells:[...document.querySelectorAll('#heroBuildCard section:last-child .equipment-row')].slice(0,3).map(x=>x.innerText),emptyTexts:[...document.querySelectorAll('#heroBuildCard .data-empty')].map(x=>x.innerText)})`);
    console.log('HERO build', JSON.stringify(build,null,2));
    const shot=await page.shot({format:'png'});fs.writeFileSync(path.join(root,'_verify-hero-build.png'),shot);
    await page.eval(`document.getElementById('heroAugTab').click()`);
    await sleep(200);
    const shot2=await page.shot({format:'jpeg'});fs.writeFileSync(path.join(root,'_verify-hero-light.jpg'),shot2);
  });
  await browser.withPage({url:pathToFileURL(path.join(root,'_verify-augment-detail.html')).href,w:1280,h:800}, async (page) => {
    await sleep(500);
    const aug=await page.eval(`({title:document.title,pairs:document.querySelectorAll('#augLeftCard .pair-row').length,first:document.querySelector('#augLeftCard .pair-row')?.innerText,last:document.querySelector('#augLeftCard .pair-row:last-child')?.innerText,empty:document.querySelector('#augLeftCard .data-empty')?.innerText,sample:!!document.querySelector('.sample-row'),header:document.querySelector('#augHeader')?.innerText})`);
    console.log('AUG 2087', JSON.stringify(aug,null,2));
    await page.eval(`location.hash='#aug=1134'`);
    await sleep(500);
    const other=await page.eval(`({title:document.title,pairs:document.querySelectorAll('#augLeftCard .pair-row').length,first:document.querySelector('#augLeftCard .pair-row')?.innerText})`);
    console.log('AUG 1134', JSON.stringify(other,null,2));
  });
} finally { await browser.destroy(); }

