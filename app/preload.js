// 只做两件事：让顶栏右侧的窗口按钮颜色跟随浅色/深色；让设计稿顶栏可以拖动窗口。
'use strict';

const { ipcRenderer } = require('electron');

function reportTheme() {
  const theme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  ipcRenderer.send('hex-archive:theme', theme);
}

window.addEventListener('DOMContentLoaded', () => {
  reportTheme();
  new MutationObserver(reportTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const style = document.createElement('style');
  style.textContent = '.app-shell .titlebar{-webkit-app-region:drag}.app-shell .titlebar a,.app-shell .titlebar button{-webkit-app-region:no-drag}';
  document.head.appendChild(style);
});
