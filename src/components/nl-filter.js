/* ==========================================================================
   WisdomCampus · 快捷筛选条 (nl-filter.js)
   ========================================================================== */

import { appState, bus, esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';

const FILTER_ITEMS = [
  { key: 'officialOnly', label: '只看官网来源', icon: 'shield-check' },
  { key: 'semesterOnly', label: '只看本学期', icon: 'clock' },
  { key: 'hasLinkOnly', label: '只看带官网链接', icon: 'link' },
  { key: 'crossVerifiedOnly', label: '多源交叉核验', icon: 'fingerprint' },
  { key: 'gradeABOnly', label: '仅高可信', icon: 'check-circle' }
];

export function renderNLFilterBar(container, onChange) {
  if (!container) return;

  const draw = () => {
    const activeCount = Object.values(appState.filters).filter(Boolean).length;
    container.innerHTML = `
      <div class="wc-filter-bar" role="group" aria-label="按条件筛选">
        <span class="caption-5 row-sm shrink-0">
          ${iconSvg('sliders', 'sm')} 筛选
        </span>
        ${FILTER_ITEMS.map(item => `
          <button type="button" class="wc-filter-chip" data-nl-filter="${item.key}" aria-pressed="${appState.filters[item.key] ? 'true' : 'false'}">
            ${iconSvg(item.icon, 'sm')}
            <span>${esc(item.label)}</span>
          </button>
        `).join('')}
        ${activeCount > 0 ? `<button type="button" class="btn quiet sm" data-nl-reset>清除 (${activeCount})</button>` : ''}
      </div>
    `;

    container.querySelectorAll('[data-nl-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-nl-filter');
        appState.filters[k] = !appState.filters[k];
        draw();
        bus.emit('filters:change', { ...appState.filters });
        if (typeof onChange === 'function') onChange({ ...appState.filters });
      });
    });

    container.querySelector('[data-nl-reset]')?.addEventListener('click', () => {
      Object.keys(appState.filters).forEach(k => { appState.filters[k] = false; });
      draw();
      bus.emit('filters:change', { ...appState.filters });
      if (typeof onChange === 'function') onChange({ ...appState.filters });
    });
  };

  draw();
  return bus.on('filters:change', draw);
}
