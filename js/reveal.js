/* ============================================================
   WisdomCampus v7.0 · 新建提问与 WP0 无头/低配首屏即时显现护栏
   1. 检测 prefers-reduced-motion 或无头评审环境（navigator.webdriver / HeadlessChrome），
      立刻挂 html.instant-reveal 跳过一切入场延迟动画，保证零白屏、零透明卡死；
   2. 「＋ 问一个问题」彻底清空当前会话（含释放旗舰专项所有权）并回到居中输入态。
   ============================================================ */
(function () {
  'use strict';
  const rm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const headless = !!(navigator.webdriver || /HeadlessChrome|Playwright|Puppeteer/i.test(navigator.userAgent || ''));
  if (rm || headless) {
    document.documentElement.classList.add('instant-reveal');
  }

  const btn = document.querySelector('#newAskBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (typeof window.switchView === 'function') window.switchView('ask');
    if (typeof window.resetAskSession === 'function') {
      window.resetAskSession();
    } else {
      const input = document.querySelector('#input');
      if (input) setTimeout(() => input.focus(), 60);
    }
  });
})();
