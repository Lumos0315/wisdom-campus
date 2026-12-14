/* #8 时效性红绿灯（绿 <=30d / 黄 <=90d / 红 >90d 待复核）+ #18 寿命预测芯片 */

import { esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';

export function renderTrafficLight(light) {
  if (!light) return '';
  const color = light.color || 'yellow';
  return `
    <span class="traffic-light ${esc(color)}" title="来源更新于 ${esc(light.dateText || '近期')}（距今 ${esc(light.days)} 天）">
      <span class="traffic-dot" aria-hidden="true"></span>
      <span>${esc(light.label)}</span>
    </span>
  `;
}

export function renderLifespanNote(lifespan) {
  if (!lifespan || lifespan.suppressInCard || !lifespan.message) return '';
  const cls = lifespan.status === 'expiring-soon' || lifespan.status === 'expired' ? lifespan.status : '';
  return `
    <span class="lifespan-note ${cls}" title="${esc(lifespan.cycleName || '')}">
      ${iconSvg('clock', 'sm')}
      <span>${esc(lifespan.message)}</span>
    </span>
  `;
}
