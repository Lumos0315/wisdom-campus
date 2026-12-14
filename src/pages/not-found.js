/* ==========================================================================
   WisdomCampus · 404 状态页 (not-found.js)
   ========================================================================== */

import { fmtCount, getMetrics } from '../data/metrics.js';
import { bus } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';

export function renderNotFoundPage(host) {
  const m = getMetrics();
  const countText = m.totalAnswers ? ` ${fmtCount(m.totalAnswers)} 条` : '';
  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad">
      <div class="wc-container" style="max-width:560px;">
        <div class="wc-empty">
          <div class="wc-empty-art">${iconSvg('compass', 'lg')}</div>
          <span class="caption-5 mono">404</span>
          <h1 class="heading-2">这个页面不存在</h1>
          <p class="body-3 muted">
            链接可能已更新。你可以回到首页查${countText}高校公开规定，或直接去比比各校差异。
          </p>
          <div class="row-wrap mt-sm">
            <button type="button" class="btn primary" id="nfHomeBtn">${iconSvg('search', 'sm')} 回到首页查政策</button>
            <button type="button" class="btn ghost" id="nfMapBtn">${iconSvg('map', 'sm')} 打开比学校地图</button>
          </div>
        </div>
      </div>
    </div>
  `;

  host.querySelector('#nfHomeBtn').addEventListener('click', () => bus.emit('navigate', { view: 'ask' }));
  host.querySelector('#nfMapBtn').addEventListener('click', () => bus.emit('navigate', { view: 'discover', tab: 'map' }));
}
