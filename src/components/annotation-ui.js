/* ==========================================================================
   WisdomCampus · 「批注本」6 大核心视觉组件库 (annotation-ui.js)
   1. Citation (角标 ¹ ² + 符合 modern-web-guidance: hovercard 的原文悬停预览卡)
   2. Highlight (荧光笔高亮 + 自然句读智能摘要，彻底杜绝半括号截断)
   3. Seal (朱砂核验印章：圆形印章 / 边栏横印)
   4. MarginNote (书页边注：时效小圆点 + 域名 + 核验日期 + 直达官网)
   5. EmptyState (纸页空状态，与 feedback.js 协同)
   6. Skeleton (文章式 / 三校对比 / 列表式版式骨架)
   ========================================================================== */

import { esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';

const SUP_NUMS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

export function toSupNum(n) {
  return String(n).split('').map(ch => SUP_NUMS[Number(ch)] || ch).join('');
}

export function extractDomain(url = '') {
  try {
    return new URL(String(url || '').trim()).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/* 二级单位/分馆子域名 → 明确来源单位名（避免把分馆细则当全校通则） */
const UNIT_PREFIX_MAP = [
  ['music.lib.', '音乐图书馆'],
  ['lib.', '图书馆'],
  ['jwc.', '教务处'],
  ['xsc.', '学生处'],
  ['bwb.', '保卫处'],
  ['gs.', '研究生院'],
  ['yz.', '招生网'],
  ['zs.', '招生办'],
  ['fresh.', '迎新网'],
  ['hq.', '后勤管理处'],
  ['lc.', '语言教学中心'],
  ['tw.', '团委'],
  ['jy.', '就业指导中心'],
  ['cxcy.', '创新创业学院']
];

export function describeSourceUnit(url, school = '') {
  const host = extractDomain(url);
  if (!host) return '';
  const hit = UNIT_PREFIX_MAP.find(([p]) => host.startsWith(p));
  if (hit) return school ? `${school}${hit[1]}` : hit[1];
  const parts = host.split('.');
  if (host.endsWith('.edu.cn') && parts.length >= 4 && parts[0] !== 'www') {
    return school ? `${school}二级单位（${host}）` : host;
  }
  if (host.endsWith('.edu.cn')) return school ? `${school}官网` : host;
  return host;
}

/* 官网链接展示文案：首页兜底 + 经验/参考级来源不再伪装成「官网原文」 */
export function describeSourceLink(row) {
  if (!row?.source_url) return null;
  const bare = Boolean(row.sourceIsBareHomepage);
  const grade = String(row.effectiveGrade || row.grade || '').toUpperCase();
  const lowTrust = grade === 'C' || grade === 'D';
  if (bare && lowTrust) {
    return {
      href: row.source_url,
      label: '暂无直达条款页 · 前往官网首页自查',
      short: '官网首页自查',
      title: '本条为经验/参考内容，仅提供学校官网首页入口，未定位到具体条款页'
    };
  }
  if (bare) {
    return {
      href: row.source_url,
      label: '官网首页（未定位条款）',
      short: '官网首页',
      title: '该记录只给到学校官网首页，未定位到具体条款页，请在校内检索具体规定'
    };
  }
  return { href: row.source_url, label: '官网原文', short: '官网原文', title: '打开官网原文' };
}

/* 自然句读截断：避免切在括号、引号或单词中间（如旧版「（紫金港东1B-」） */
export function smartExcerpt(text = '', maxLen = 140) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean || clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  // 优先在句号/分号/问号/叹号处收尾
  const strongBreak = Math.max(slice.lastIndexOf('。'), slice.lastIndexOf('；'), slice.lastIndexOf('！'), slice.lastIndexOf('？'));
  let out = strongBreak >= Math.floor(maxLen * 0.55) ? slice.slice(0, strongBreak + 1) : '';
  if (!out) {
    const softBreak = Math.max(slice.lastIndexOf('，'), slice.lastIndexOf('、'), slice.lastIndexOf(' '));
    out = softBreak >= Math.floor(maxLen * 0.6) ? slice.slice(0, softBreak) : slice;
  }
  // 若末尾出现未闭合的左括号/左引号，退回到该符号前
  out = out.replace(/[（(\[「『“《][^）)\]」』”》]*$/, '').replace(/[，、：:；;—-]+$/, '').trim();
  if (!out) out = slice;
  return /[。！？]$/.test(out) ? out : `${out}…`;
}

/* 荧光笔高亮关键词 */
export function renderHighlightText(text = '', opts = {}) {
  const excerpt = opts.maxLen ? smartExcerpt(text, opts.maxLen) : String(text || '');
  const safe = esc(excerpt);
  const cls = `wc-hl${opts.diff ? ' is-diff' : ''}${opts.sweep ? ' is-sweeping' : ''}`;
  const re = opts.pattern || /(\d+(?:\.\d+)?\s*(?:元|%|分|天|周|小时|个工作日|学年|学分|年|月\d+日)|(?:笔试|口试)\s*\d+月\d+日|cet-bm\.neea\.edu\.cn|[a-z0-9.-]+\.edu\.cn|教务系统|本科教学管理信息服务平台|本科生院|教务处|零门槛|不设笔试|免试|医院证明)/g;
  return safe.replace(re, `<mark class="${cls}">$1</mark>`);
}

/* [3] 朱砂印章组件 */
export function renderSeal({ text = '已核验', sub = '官网原文', round = false, stampAnim = false } = {}) {
  if (round) {
    return `
      <span class="wc-seal-round ${stampAnim ? 'is-stamping' : ''}" aria-label="${esc(text)} · ${esc(sub)}">
        <b>${esc(text)}</b>
        <span>${esc(sub)}</span>
      </span>
    `;
  }
  return `
    <span class="wc-seal">
      ${iconSvg('check-circle', 'sm')}
      <span>${esc(text)}${sub ? ` · ${esc(sub)}` : ''}</span>
    </span>
  `;
}

/* [1] 引文角标 + 悬停原文预览卡（符合 modern-web-guidance: hovercard） */
export function renderCitationMarker({
  index = 1,
  cardId,
  school = '',
  title = '',
  domain = '',
  date = '',
  snippet = '',
  sourceUrl = '',
  rowId = '',
  popAnim = false
} = {}) {
  const id = cardId || `cite-${index}-${Math.random().toString(36).slice(2, 7)}`;
  const dom = domain || extractDomain(sourceUrl) || '学校公开渠道';
  return `
    <span class="wc-cite-wrap">
      <button
        type="button"
        class="wc-cite ${popAnim ? 'is-pop' : ''}"
        interestfor="${esc(id)}"
        aria-describedby="${esc(id)}"
        data-cite-target="${esc(id)}"
        data-cite-index="${esc(index)}"
        data-cite-row="${esc(rowId)}"
        title="查看出处 ${esc(index)}：${esc(school)} ${esc(dom)}"
      >${esc(index)}</button>
      <div id="${esc(id)}" popover="hint" role="tooltip" class="wc-cite-card">
        <div class="row-between">
          <span class="caption-3 text-primary"><strong>${esc(school || '官网原文')}</strong></span>
          <span class="caption-5 mono">${esc(date || '近期核验')}</span>
        </div>
        ${title ? `<div class="caption-4 mt-xs">${esc(title)}</div>` : ''}
        <p class="body-6 mt-sm">${renderHighlightText(snippet, { maxLen: 120 })}</p>
        <div class="row-between mt-sm pt-sm border-t">
          <span class="caption-5 mono truncate">${esc(dom)}</span>
          <span class="caption-5 text-accent">点击角标看全文</span>
        </div>
      </div>
    </span>
  `;
}

/* 渐进增强：为未原生支持 interestfor 的浏览器挂载平滑悬停/聚焦原文预览，且绝不抢夺焦点 */
export function wireCitationHovercards(root, { onActivate } = {}) {
  if (!root) return;
  const supportsInterest = typeof HTMLButtonElement !== 'undefined' && ('interestForElement' in HTMLButtonElement.prototype);
  const supportsAnchor = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('position-area: block-end');

  let activeCard = null;
  let hideTimer = null;

  const hideCurrent = () => {
    if (!activeCard) return;
    try {
      if (typeof activeCard.hidePopover === 'function' && activeCard.matches(':popover-open')) {
        activeCard.hidePopover();
      }
    } catch {}
    activeCard.classList.remove('wc-cite-popover-float');
    activeCard.style.removeProperty('top');
    activeCard.style.removeProperty('left');
    activeCard = null;
  };

  const positionFallback = (btn, card) => {
    if (supportsAnchor) return;
    const rect = btn.getBoundingClientRect();
    const cardW = Math.min(350, window.innerWidth - 24);
    let left = rect.left;
    if (left + cardW > window.innerWidth - 12) left = window.innerWidth - cardW - 12;
    if (left < 12) left = 12;
    let top = rect.bottom + 8;
    const estH = card.offsetHeight || 168;
    if (top + estH > window.innerHeight - 12 && rect.top - estH - 8 > 12) {
      top = rect.top - estH - 8;
    }
    card.style.position = 'fixed';
    card.style.margin = '0';
    card.style.inset = 'auto';
    card.style.top = `${Math.round(top)}px`;
    card.style.left = `${Math.round(left)}px`;
  };

  root.querySelectorAll('.wc-cite[data-cite-target]').forEach(btn => {
    const targetId = btn.getAttribute('data-cite-target');
    const card = targetId ? root.querySelector(`#${CSS.escape(targetId)}`) || document.getElementById(targetId) : null;

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      hideCurrent();
      if (typeof onActivate === 'function') {
        onActivate({
          index: Number(btn.getAttribute('data-cite-index')),
          rowId: btn.getAttribute('data-cite-row') || '',
          button: btn
        });
      }
    });

    if (!card || supportsInterest) return;

    const show = () => {
      clearTimeout(hideTimer);
      if (activeCard && activeCard !== card) hideCurrent();
      try {
        if (typeof card.showPopover === 'function') {
          if (!card.matches(':popover-open')) card.showPopover();
          positionFallback(btn, card);
          activeCard = card;
        }
      } catch {}
    };
    const scheduleHide = () => {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        if (activeCard === card) hideCurrent();
      }, 150);
    };

    btn.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') show();
    });
    btn.addEventListener('pointerleave', scheduleHide);
    btn.addEventListener('focus', show);
    btn.addEventListener('blur', scheduleHide);
    card.addEventListener('pointerenter', () => clearTimeout(hideTimer));
    card.addEventListener('pointerleave', scheduleHide);
  });
}

/* [4] 页边批注 MarginNote */
export function renderMarginNote({ index = 1, row, active = false } = {}) {
  if (!row) return '';
  const dom = extractDomain(row.source_url) || row.source_type || '学校公开渠道';
  const unit = describeSourceUnit(row.source_url, row.school) || dom;
  const link = describeSourceLink(row);
  const lightColor = row.trafficLight?.color || 'green';
  const lightLabel = row.trafficLight?.label || (row.source_date ? `${row.source_date} 核验` : '近期核验');
  const snippet = smartExcerpt(row.answer, 110);

  return `
    <article class="wc-margin-note ${active ? 'is-active' : ''}" data-margin-idx="${esc(index)}" data-margin-row="${esc(row.id)}">
      <div class="wc-margin-head">
        <div class="row-sm min-w-0">
          <span class="wc-margin-idx">${esc(index)}</span>
          <strong class="truncate text-primary">${esc(row.school || '学校规定')}</strong>
        </div>
        <span class="fresh-dot ${esc(lightColor)}">${esc(lightLabel)}</span>
      </div>

      <p class="caption-3">${renderHighlightText(snippet)}</p>

      <div class="row-between pt-sm border-t">
        <span class="caption-5 mono truncate" title="${esc(dom)}">${esc(unit)}${row.source_date ? ` · ${esc(row.source_date)}` : ''}</span>
        <div class="row-sm shrink-0">
          <button type="button" class="btn link caption-4" data-open-inspector="${esc(row.id)}">展开全文</button>
          ${link ? `
            <a class="btn link caption-4" href="${esc(link.href)}" target="_blank" rel="noopener noreferrer" title="${esc(link.title)}">
              ${esc(link.short)} ${iconSvg('arrow-up-right', 'sm')}
            </a>
          ` : ''}
        </div>
      </div>
    </article>
  `;
}

/* [6] 贴合真实版式的骨架屏 */
export function renderAnnotatedSkeleton(variant = 'list', count = 3) {
  if (variant === 'compare') {
    return `
      <div class="compare-trio-grid" aria-busy="true" aria-label="正在加载三校对照">
        ${Array.from({ length: 3 }).map(() => `
          <div class="compare-trio-col">
            <div class="row-between">
              <div class="skeleton" style="height:20px;width:44%;"></div>
              <div class="skeleton" style="height:18px;width:24%;"></div>
            </div>
            <div class="skeleton" style="height:16px;width:68%;"></div>
            <div class="skeleton" style="height:72px;width:100%;"></div>
            <div class="skeleton" style="height:14px;width:54%;margin-top:auto;"></div>
          </div>
        `).join('')}
      </div>
    `;
  }
  if (variant === 'article') {
    return `
      <div class="article-result-grid" aria-busy="true" aria-label="正在整理查询结果">
        <div class="stack-md">
          <div class="skeleton" style="height:16px;width:36%;"></div>
          <div class="skeleton" style="height:30px;width:78%;"></div>
          <div class="skeleton" style="height:64px;width:100%;"></div>
          <div class="skeleton" style="height:44px;width:92%;"></div>
          <div class="skeleton" style="height:44px;width:86%;"></div>
        </div>
        <div class="stack-sm">
          <div class="skeleton" style="height:124px;width:100%;"></div>
          <div class="skeleton" style="height:124px;width:100%;"></div>
        </div>
      </div>
    `;
  }
  return `
    <div class="handbook-grid" aria-busy="true" aria-label="正在加载列表">
      ${Array.from({ length: count }).map(() => `
        <div class="ev-card">
          <div class="row-sm">
            <div class="skeleton" style="width:72px;height:18px;"></div>
            <div class="skeleton" style="width:64px;height:18px;"></div>
          </div>
          <div class="skeleton" style="width:74%;height:22px;"></div>
          <div class="skeleton" style="width:100%;height:52px;"></div>
          <div class="skeleton" style="width:48%;height:14px;"></div>
        </div>
      `).join('')}
    </div>
  `;
}
